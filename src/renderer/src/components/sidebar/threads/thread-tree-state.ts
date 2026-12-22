import { agentListStatusNeedsYou } from '../../../../../shared/agent-status/presentation/agent-list-status'
import { activityThreadStatusId } from '../../activity/threads/activity-thread-presentation'
import type { SidebarThread } from './thread-record'

/** A row's state in the tree; `waiting-agent` is only known once its delegated chats are placed. */
export type ThreadTreeState =
  | 'running'
  | 'attention'
  | 'waiting-agent'
  | 'failed'
  | 'done'
  | 'neutral'

/** When the row's turn started, and ended if it did. */
export type ThreadTurn = { startedAt?: number; endedAt?: number }

export const isPendingThread = (thread: SidebarThread) =>
  !thread.latestEvent && !thread.currentAgentState && !thread.paneEntry

export function threadOwnState(thread: SidebarThread): ThreadTreeState {
  if (thread.remembered) {
    return thread.remembered.state
  }
  if (thread.saved) {
    return thread.saved.done || thread.saved.archived ? 'done' : 'neutral'
  }
  if (isPendingThread(thread)) {
    return 'neutral'
  }
  const status = activityThreadStatusId(thread)
  if (agentListStatusNeedsYou(status)) {
    return 'attention'
  }
  switch (status) {
    case 'working':
    case 'monitoring':
      return 'running'
    case 'failed':
      return 'failed'
    case 'done':
      return 'done'
    default:
      return 'neutral'
  }
}

export function threadTurn(thread: SidebarThread): ThreadTurn {
  if (thread.remembered) {
    return thread.remembered.turn
  }
  const entry = thread.currentAgentEntry ?? thread.paneEntry ?? thread.latestEvent?.entry
  if (!entry) {
    return {}
  }
  const working = threadOwnState(thread) === 'running'
  return {
    startedAt: entry.turnStartedAt ?? (working ? entry.stateStartedAt : undefined),
    endedAt: working ? undefined : (entry.turnEndedAt ?? entry.stateStartedAt)
  }
}
