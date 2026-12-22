import { ThreadSearch } from '../../../../shared/rpc-contract/threads/thread-search-params'
import { getStructuredAgentSessionHost } from '../../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { ensurePersistedStructuredAgentSessionHostUnlessRefused } from '../../agent-session/installation/structured-agent-session-host-refusal'
import { readAgentSessionRecordStore } from '../../orchestration/addressing/session-lineage/structured-session-lineage'
import { threadDescriptionReader } from '../../threads/thread-descriptions'
import { searchThreads } from '../../threads/thread-search'
import { defineMethod, notShared } from '../core'

export const THREAD_SEARCH_METHODS = [
  /** Which of these chats hold the words, in what they were asked to do or in what was said. */
  defineMethod({
    name: 'threads.search',
    ...notShared('workspace'),
    params: ThreadSearch,
    handler: async ({ query, chats }, { runtime, signal }) => {
      await ensurePersistedStructuredAgentSessionHostUnlessRefused(() =>
        runtime.ensureStructuredAgentSessionHost()
      ).catch(() => undefined)
      const host = getStructuredAgentSessionHost()
      const db = runtime.getOrchestrationDb()
      return searchThreads(
        {
          db,
          readers: host?.deps.journalDatabase.readers ?? null,
          open: async (sessionId) => host?.conversation(sessionId),
          descriptions: threadDescriptionReader(db, readAgentSessionRecordStore())
        },
        query,
        chats,
        signal
      )
    }
  })
] as const
