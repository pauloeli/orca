// A row is unread while its agent's last stop (an answer, a failure or a question) is newer than Orca's own
// read mark for that chat, the one its other lists use. A turn still running never marks it.
import { appStoreActions } from '@/store/actions'
import type { AppState } from '@/store/types'
import type { SidebarThread } from './thread-record'

export type ThreadReads = Pick<
  AppState,
  'acknowledgedAgentsByPaneKey' | 'manuallyUnreadTurnsByPaneKey'
> & {
  /** When this profile first listed unread threads: what stopped before is old, not news. */
  since: number
}

const panesOf = (thread: SidebarThread) => thread.additional?.paneKeys ?? [thread.paneKey]
const stops = (thread: SidebarThread) => thread.events.filter((event) => event.state !== 'working')

export function isThreadUnread(thread: SidebarThread, reads: ThreadReads): boolean {
  const { remembered } = thread
  if (remembered) {
    const readAt = Math.max(
      0,
      ...panesOf(thread).map((pane) => reads.acknowledgedAgentsByPaneKey[pane] ?? 0)
    )
    return remembered.unread === true && readAt < thread.latestTimestamp
  }
  return stops(thread).some(
    (event) =>
      event.unread &&
      (event.timestamp > reads.since ||
        reads.manuallyUnreadTurnsByPaneKey[event.entry.paneKey] !== undefined)
  )
}

/** Only a chat whose agent has stopped at least once has something to read again. */
export function canMarkUnread(thread: SidebarThread): boolean {
  const { remembered } = thread
  return remembered
    ? remembered.state === 'done' || remembered.state === 'failed'
    : stops(thread).length > 0
}

export function setThreadRead(thread: SidebarThread, read: boolean): void {
  if (read) {
    appStoreActions.acknowledgeAgents(panesOf(thread), undefined, 'explicit')
  } else {
    appStoreActions.unacknowledgeAgents(panesOf(thread))
  }
}
