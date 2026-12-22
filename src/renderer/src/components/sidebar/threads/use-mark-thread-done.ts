// Marking a thread done takes every chat below it along; closing a tab or reopening a thread never does.
import { useLayoutEffect, useRef } from 'react'
import { toast } from 'sonner'
import { useConfirmationDialog } from '@/components/dismiss/confirmation/confirmation-dialog-context'
import { useTranslate } from '@/i18n/use-translate'
import { closeThreadTab, prepareThreadTabClose, type ThreadTabClose } from './close-thread-tab'
import { isAdditionalRow } from './remembered-thread'
import type { useThreadHistory } from './thread-history'
import { threadRowKey, type SidebarThread } from './thread-record'
import type { useThreadTree } from './use-thread-tree'

type History = ReturnType<typeof useThreadHistory>
type Tree = ReturnType<typeof useThreadTree>

/** A pane still starting has no conversation to mark, and one being saved or stopped must settle first. */
export function canChangeDone(thread: SidebarThread, history: History): boolean {
  if (isAdditionalRow(thread)) {
    return true
  }
  const record = history.records.get(thread.paneKey)
  return (
    thread.paneKey !== `launch-${thread.tab.id}` &&
    (!record || (history.canEdit(record.key) && !record.pendingClose))
  )
}

export function useMarkThreadDone(history: History, tree: Tree) {
  const t = useTranslate()
  const confirm = useConfirmationDialog()
  const latest = useRef({ history, tree })
  useLayoutEffect(() => {
    latest.current = { history, tree }
  }, [history, tree])
  // One at a time: a second click finds what the first already moved.
  const waiting = useRef(new Set<string>())
  const tail = useRef(Promise.resolve())

  const save = async (thread: SidebarThread) => {
    const now = latest.current
    if (thread.unread) {
      now.tree.setRead(thread, true)
    }
    if (isAdditionalRow(thread)) {
      now.tree.markDone(thread, true)
      return
    }
    if (!now.history.records.get(thread.paneKey)) {
      throw new Error('The thread is no longer listed')
    }
    await now.history.setDone(thread.paneKey, true)
  }
  /** The row as it is now: its tab may have closed while the user decided. */
  const findListed = (thread: SidebarThread, recordKey: string | undefined): SidebarThread => {
    const { records } = latest.current.history
    const isListed = isAdditionalRow(thread) || records.get(thread.paneKey)
    return isListed ? thread : { ...thread, paneKey: `history:${recordKey}` }
  }
  const failed = () => toast.error(t('threads.doneError', 'Could not save the thread status.'))

  /** Closes what each needs, asking once for all; null when the user keeps them. */
  const prepareAll = async (top: SidebarThread, threads: readonly SidebarThread[]) => {
    const agreed = new Set<SidebarThread>()
    for (;;) {
      const closes = await Promise.all(
        threads.map(async (thread) => ({ thread, tab: await prepareThreadTabClose(thread) }))
      )
      // One may start working while the user decides.
      const asking = closes.filter(({ thread, tab }) => tab.asks && !agreed.has(thread))
      if (asking.length === 0) {
        return closes
      }
      const isConfirmed = await confirm({
        title: t('threads.doneBelowTitle', 'Move “{{title}}” and its child threads to Done?', {
          title: top.paneTitle
        }),
        description: describeCloses(asking.map(({ tab }) => tab)),
        confirmLabel: t('threads.moveToDone', 'Move to Done'),
        confirmVariant: 'destructive'
      })
      if (!isConfirmed) {
        return null
      }
      asking.forEach(({ thread }) => agreed.add(thread))
    }
  }
  const describeCloses = (tabs: readonly ThreadTabClose[]) => {
    const running = tabs.filter((tab) => tab.stopsAgent).length
    const others = tabs.length - running
    return [
      running > 0 &&
        t('threads.doneBelowRunning', '{{count}} running conversations will be stopped.', {
          count: running,
          defaultValue_one: '{{count}} running conversation will be stopped.'
        }),
      others > 0 &&
        t(
          'threads.doneBelowTabs',
          '{{count}} tabs that are pinned or have a process in their terminal will be closed.',
          {
            count: others,
            defaultValue_one:
              '{{count}} tab that is pinned or has a process in its terminal will be closed.'
          }
        )
    ]
      .filter(Boolean)
      .join(' ')
  }

  const markAll = async (top: SidebarThread) => {
    const { threads: below, complete } = await latest.current.tree.openBelow(top)
    if (below.length === 0) {
      closeThreadTab(top, () => void save(top).catch(failed))
      return complete
    }
    const { records } = latest.current.history
    const keys = new Map(below.concat(top).map((row) => [row, records.get(row.paneKey)?.key]))
    const closes = await prepareAll(top, [top, ...below])
    if (!closes) {
      return true
    }
    // In one go, so the list moves once. One that cannot be closed or saved never holds back the others.
    const saved = await Promise.allSettled(
      closes.map(async ({ thread: listed, tab }) => {
        const thread = findListed(listed, keys.get(listed))
        if (!canChangeDone(thread, latest.current.history) || !tab.close()) {
          throw new Error('The thread could not be marked as done')
        }
        await save(thread)
      })
    )
    const errors = saved.flatMap((result) => (result.status === 'rejected' ? [result.reason] : []))
    errors.forEach((error) => console.warn('Could not mark a thread as done', error))
    return complete && errors.length === 0
  }

  return (top: SidebarThread) => {
    const key = threadRowKey(top)
    if (waiting.current.has(key)) {
      return
    }
    waiting.current.add(key)
    tail.current = tail.current
      .then(() => markAll(top))
      .then((isSaved) => {
        if (!isSaved) {
          failed()
        }
      })
      .catch(failed)
      .finally(() => waiting.current.delete(key))
      .then(() => undefined)
  }
}
