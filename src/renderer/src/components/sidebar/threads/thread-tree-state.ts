import { agentListStatusNeedsYou } from '../../../../../shared/agent-status/presentation/agent-list-status'
import { activityThreadStatusId } from '../../activity/threads/activity-thread-presentation'
import { isOrcaWrittenPrompt } from '../../../../../shared/bots/bot-activity-handed-agents'
import type { SidebarThread } from './thread-record'

/** A row's state in the tree; `waiting-agent` is only known once its delegated chats are placed. */
export type ThreadTreeState =
  | 'running'
  | 'attention'
  | 'waiting-agent'
  | 'failed'
  | 'done'
  | 'neutral'

export type ThreadTurn = {
  startedAt?: number
  endedAt?: number
  /** No request: Orca's own mail woke the agent, a command such as /compact runs, or only background work goes on. */
  unasked?: true
}

/** What the user last wrote, as far as Orca tells; its own mail to the agent is not it. */
export function threadPrompt(thread: SidebarThread): string | undefined {
  const { prompt } = thread.currentAgentEntry ?? thread.paneEntry ?? thread.latestEvent?.entry ?? {}
  return prompt && !isOrcaWrittenPrompt(prompt) ? prompt : undefined
}

/** A terminal agent's own name for its conversation. */
export type ProviderSession = { id: string; cwd?: string }

/** What a row says of a chat once nothing live reports it. */
export type RememberedState = {
  state: ThreadTreeState
  turn: ThreadTurn
  session?: ProviderSession
  unread?: boolean
}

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
  const unasked =
    entry.commandOnly ||
    isOrcaWrittenPrompt(entry.prompt) ||
    (working && entry.mainAgent !== undefined && entry.mainAgent.state !== 'working')
  return {
    ...(unasked && { unasked }),
    startedAt: entry.turnStartedAt ?? (working ? entry.stateStartedAt : undefined),
    endedAt: working ? undefined : (entry.turnEndedAt ?? entry.stateStartedAt)
  }
}
