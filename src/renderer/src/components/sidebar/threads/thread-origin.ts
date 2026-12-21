import type { AgentPaneThread } from '../../activity/threads/activity-thread-types'
import type { ActivityThreadSnapshot } from '../../activity/threads/activity-thread-projection'
import type { Worktree } from '../../../../../shared/worktree/types'
import { chatPaneKeySessionId } from '../../../../../shared/agent-session/view/chat-pane-address'
import { isBotGroupMemberSession } from '../../../../../shared/bots/bot-group'

export type ThreadOrigin = 'common' | 'bot' | 'delegated'
type Orchestration = ActivityThreadSnapshot['storeData']['runtimeAgentOrchestrationByPaneKey']

export function isDelegatedSession(thread: AgentPaneThread, orchestration: Orchestration): boolean {
  if (
    orchestration[thread.paneKey] ||
    thread.currentAgentEntry?.orchestration ||
    thread.paneEntry?.orchestration
  ) {
    return true
  }
  const current = thread.currentAgentEntry ?? thread.paneEntry ?? thread.latestEvent?.entry
  const session = current?.providerSession?.id
  return [thread.latestEvent, ...thread.events].some((event) => {
    const reported = event?.entry.providerSession?.id
    // An older event of another session says nothing about the one now in the pane.
    return event?.entry.orchestration && !(session && reported && session !== reported)
  })
}

/** Delegated work wins over its bot, so one option decides each row. */
export function classifyThread(
  thread: AgentPaneThread,
  orchestration: Orchestration,
  workerTabs: ReadonlySet<string | undefined>,
  isBotWorkspace: (workspace: Worktree) => boolean
): ThreadOrigin {
  if (
    thread.worktree.orchestrationProvenance ||
    isDelegatedSession(thread, orchestration) ||
    (thread.paneKey === `launch-${thread.tab.id}` && workerTabs.has(thread.tab.id))
  ) {
    return 'delegated'
  }
  return thread.worktree.botOwner ||
    isBotGroupMemberSession(chatPaneKeySessionId(thread.paneKey)) ||
    isBotWorkspace(thread.worktree)
    ? 'bot'
    : 'common'
}
