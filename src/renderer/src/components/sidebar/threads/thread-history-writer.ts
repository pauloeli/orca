import { readHistory, saveChanges, type SavedThread } from './thread-record'

export function restoreCompletion(latest: SavedThread, record: SavedThread): SavedThread {
  return {
    ...latest,
    completionAt: record.completionAt,
    done: record.done,
    archived: record.archived,
    reopenedAt: record.reopenedAt
  }
}

export function rollbackReplacement(
  rows: ReadonlyMap<string, SavedThread | null>,
  record: SavedThread,
  marker: SavedThread | null
): SavedThread | undefined {
  if ((rows.get(record.key) ?? null) === marker) {
    return record
  }
  // A title or identity change can carry the uncommitted stop onto another snapshot.
  const stop = marker?.pendingClose
  if (stop && !record.pendingClose) {
    for (const row of rows.values()) {
      if (row?.pendingClose === stop) {
        return { ...row, pendingClose: undefined }
      }
    }
  }
  return undefined
}

const writers = new Map<string, ReturnType<typeof createHistoryWriter>>()

export function writerForProfile(profile: string) {
  const writer = writers.get(profile) ?? createHistoryWriter(profile)
  writers.set(profile, writer)
  return writer
}

function createHistoryWriter(profile: string) {
  const pending = new Map<string, SavedThread | null>()
  const choices = new Map<string, SavedThread>()
  let tail = Promise.resolve()
  let queued: Promise<void> | undefined
  async function commit() {
    queued = undefined
    if (!pending.size) {
      return
    }
    const batch = new Map(pending)
    const rows: SavedThread[] = []
    const removed: string[] = []
    for (const [key, row] of batch) {
      if (row) {
        rows.push(row)
      } else {
        removed.push(key)
      }
    }
    const settle = (keys: Iterable<string>) => {
      for (const key of keys) {
        if (pending.get(key) === batch.get(key)) {
          pending.delete(key)
        }
      }
    }
    try {
      await saveChanges(profile, rows, removed)
      settle(batch.keys())
    } catch (error) {
      if (rows.length < 2) {
        throw error
      }
      // One row the database refuses must not take back the others. Removals wait: a row may be moving keys.
      const alone = await Promise.allSettled(rows.map((row) => saveChanges(profile, [row], [])))
      settle(rows.filter((_, index) => alone[index].status === 'fulfilled').map((row) => row.key))
      throw error
    }
  }
  function flush() {
    if (!pending.size || queued) {
      return queued ?? tail
    }
    queued = tail.then(commit)
    tail = queued.catch((error) => console.warn('Could not save thread history', error))
    return queued
  }
  return {
    flush,
    async load() {
      await tail
      const rows = new Map((await readHistory(profile)).map((row) => [row.key, row]))
      for (const [key, row] of pending) {
        if (row) {
          rows.set(key, row)
        } else {
          rows.delete(key)
        }
      }
      return rows
    },
    write(rows: SavedThread[], removed: string[]) {
      for (const key of removed) {
        pending.set(key, null)
      }
      for (const row of rows) {
        pending.set(row.key, row)
      }
      return flush()
    },
    async replace(record: SavedThread, marker: SavedThread | null) {
      pending.set(record.key, marker)
      try {
        await flush()
      } catch (error) {
        if (!pending.has(record.key)) {
          return
        }
        const restored = rollbackReplacement(pending, record, marker)
        if (restored) {
          pending.set(restored.key, restored)
        }
        throw error
      }
    },
    async choose(row: SavedThread, record: SavedThread) {
      choices.set(row.key, row)
      pending.set(row.key, row)
      try {
        await flush()
      } catch (error) {
        // Saved on its own after the batch it was in failed.
        if (!pending.has(row.key)) {
          return
        }
        const latest = pending.get(row.key)
        if (choices.get(row.key) !== row || (latest && latest.turn !== row.turn)) {
          return
        }
        if (latest) {
          pending.set(row.key, restoreCompletion(latest, record))
        }
        throw error
      } finally {
        if (choices.get(row.key) === row) {
          choices.delete(row.key)
        }
      }
    }
  }
}
