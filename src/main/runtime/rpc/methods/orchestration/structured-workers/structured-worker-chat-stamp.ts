import { stampWorkerChatActsFor } from '../../../../../bots/team-share/bot-share-chats'
import {
  agentSessionOriginOf,
  type AgentSessionOrigin
} from '../../../../../../shared/agent-session/lifecycle/records/agent-session-origin'
import type { OrcaRuntimeService } from '../../../../orca-runtime'

/** Whom a new worker chat acts for, stamped before it is founded, once its host can tell it is new.
 *  Returns the chat's origin: its Dispatch, and the chat recorded as that Dispatch's creator. */
export async function stampWorkerChat(
  runtime: OrcaRuntimeService,
  worktreeId: string,
  sessionId: string,
  dispatchId: string
): Promise<AgentSessionOrigin> {
  const dispatch = runtime.getOrchestrationDb().getDispatchContextById(dispatchId)
  if (dispatch) {
    await runtime.ensureStructuredAgentSessionHost()
    stampWorkerChatActsFor(runtime, worktreeId, sessionId, dispatch.starter_person ?? 'owner')
  }
  return agentSessionOriginOf('worker', {
    dispatchId,
    sessionId: dispatch?.creator_orca_session_id
  })
}
