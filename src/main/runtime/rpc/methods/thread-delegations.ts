import { ThreadDelegationsRead } from '../../../../shared/rpc-contract/threads/thread-delegations-params'
import { ensurePersistedStructuredAgentSessionHostUnlessRefused } from '../../agent-session/installation/structured-agent-session-host-refusal'
import { readAgentSessionRecordStore } from '../../orchestration/addressing/session-lineage/structured-session-lineage'
import { readThreadDelegations } from '../../orchestration/chat-delegations/chat-delegation-read'
import { defineMethod, notShared } from '../core'

export const THREAD_DELEGATION_METHODS = [
  /** Which chat last handed work to each of these chats, up to the principal one. */
  defineMethod({
    name: 'threads.delegations',
    ...notShared('workspace'),
    params: ThreadDelegationsRead,
    handler: async ({ ids, below }, { runtime }) => {
      await ensurePersistedStructuredAgentSessionHostUnlessRefused(() =>
        runtime.ensureStructuredAgentSessionHost()
      ).catch(() => undefined)
      return readThreadDelegations(
        runtime.getOrchestrationDb(),
        readAgentSessionRecordStore(),
        ids,
        below
      )
    }
  })
] as const
