// What the tree remembers past a tab: rows of delegated and bot chats Orca closed by itself, and which
// chats the user closed. Its own database, so builds without the tree never read or migrate it.
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import {
  committedTransaction,
  indexedDbConnection,
  settledRequest
} from '@/app-shell/storage/indexeddb-connection'
import { useAppStore } from '@/store'
import { threadContent, type RememberedThread } from './remembered-thread'

export const REMEMBERED_THREADS_MAX = 1000
const STORE = 'entries'
const DAY_MS = 24 * 60 * 60_000

type Entry = { key: string } & (
  | { kind: 'row'; row: RememberedThread }
  /** `key` is the tab's content (a chat, a group room or a terminal tab), or one terminal pane. */
  | { kind: 'close'; at: number }
  /** When this profile first listed unread threads. */
  | { kind: 'unread-since'; at: number }
)

export type ThreadTreeMemory = {
  loaded: boolean
  rows: ReadonlyMap<string, RememberedThread>
  closes: ReadonlyMap<string, number>
  unreadSince: number
}

let connect: (() => Promise<IDBDatabase>) | undefined
function database() {
  connect ??= indexedDbConnection(indexedDB, 'orca-thread-tree', 1, (db) => {
    db.createObjectStore(STORE, { keyPath: ['profile', 'kind', 'key'] }).createIndex(
      'profile',
      'profile'
    )
  })
  return connect()
}

const persists = () => !isWebClientLocation() && typeof indexedDB !== 'undefined'

async function readEntries(profile: string): Promise<Entry[]> {
  const db = await database()
  return settledRequest(db.transaction(STORE).objectStore(STORE).index('profile').getAll(profile))
}

async function writeEntries(profile: string, put: Entry[], removed: Pick<Entry, 'kind' | 'key'>[]) {
  const db = await database()
  const tx = db.transaction(STORE, 'readwrite')
  const store = tx.objectStore(STORE)
  for (const { kind, key } of removed) {
    store.delete([profile, kind, key])
  }
  for (const entry of put) {
    store.put({ ...entry, profile })
  }
  await committedTransaction(tx)
}

export type ThreadTreeMemoryStore = ReturnType<typeof createThreadTreeMemory>

export function createThreadTreeMemory(profile: string) {
  let state: ThreadTreeMemory = {
    loaded: false,
    rows: new Map(),
    closes: new Map(),
    unreadSince: 0
  }
  const listeners = new Set<() => void>()
  let tail = Promise.resolve()
  let started: Promise<void> | undefined

  function publish(next: Partial<ThreadTreeMemory>) {
    state = { ...state, ...next }
    listeners.forEach((listener) => listener())
  }
  function save(put: Entry[], removed: Pick<Entry, 'kind' | 'key'>[] = []) {
    if (persists() && (put.length > 0 || removed.length > 0)) {
      tail = tail
        .then(() => writeEntries(profile, put, removed))
        .catch((error) => console.warn('Could not save the thread tree', error))
    }
    return tail
  }
  async function read() {
    let readable = true
    const entries = await readEntries(profile).catch((error): Entry[] => {
      readable = false
      console.warn('Could not load the thread tree', error)
      return []
    })
    const saved = entries.flatMap((entry) => (entry.kind === 'row' ? [entry.row] : []))
    const kept = saved.toSorted((a, b) => b.at - a.at).slice(0, REMEMBERED_THREADS_MAX)
    const closes = entries.flatMap((entry) =>
      entry.kind === 'close' ? [[entry.key, entry.at] as const] : []
    )
    const since = entries.find((entry) => entry.kind === 'unread-since')?.at
    const unreadSince = since ?? Date.now()
    // Anything noted while loading is newer than what was saved.
    publish({
      loaded: true,
      rows: new Map([...kept.map((row) => [row.key, row] as const), ...state.rows]),
      closes: new Map([...closes, ...state.closes]),
      unreadSince
    })
    const rows = new Set(kept)
    const contents = new Set(kept.flatMap((row) => [threadContent(row), row.paneKey]))
    const stale = Date.now() - DAY_MS
    void save(
      since === undefined && readable ? [{ kind: 'unread-since', key: '', at: unreadSince }] : [],
      [
        ...saved.filter((row) => !rows.has(row)).map(({ key }) => ({ kind: 'row' as const, key })),
        // Most closed tabs are no row of the tree.
        ...closes
          .filter(([key, at]) => at < stale && !contents.has(key))
          .map(([key]) => ({ kind: 'close' as const, key }))
      ]
    )
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    load() {
      started ??= persists() ? read() : Promise.resolve(publish({ loaded: true }))
      return started
    },
    remember(rows: readonly RememberedThread[]) {
      if (rows.length > 0) {
        publish({ rows: new Map([...state.rows, ...rows.map((row) => [row.key, row] as const)]) })
        void save(rows.map((row) => ({ kind: 'row' as const, key: row.key, row })))
      }
    },
    close(content: string, at = Date.now()) {
      publish({ closes: new Map(state.closes).set(content, at) })
      void save([{ kind: 'close', key: content, at }])
    },
    reopen(contents: readonly string[]) {
      const known = contents.filter((content) => state.closes.has(content))
      if (known.length > 0) {
        const closes = new Map(state.closes)
        known.forEach((content) => closes.delete(content))
        publish({ closes })
        void save(
          [],
          known.map((key) => ({ kind: 'close' as const, key }))
        )
      }
    },
    /** Settles once every change so far is on disk. */
    flushed: () => tail
  }
}

const stores = new Map<string, ThreadTreeMemoryStore>()

export function threadTreeMemory(profile: string | null): ThreadTreeMemoryStore {
  const key = profile ?? ''
  const store = stores.get(key) ?? createThreadTreeMemory(key)
  stores.set(key, store)
  return store
}

/** The user closed this tab, so its chat may leave the tree for Done; Orca's own closes never call this. */
export function noteUserClosedTab(content: string): void {
  const { activeOrcaProfileId, settings } = useAppStore.getState()
  if (settings?.showThreadsSection === true) {
    threadTreeMemory(activeOrcaProfileId).close(content)
  }
}
