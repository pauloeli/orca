// A chat's description is what it was asked to do: the instructions of its Dispatches, and the requests
// and handoffs mailed to it.
import type { ThreadSearchChat } from '../../../shared/threads/thread-search'
import type { AgentSessionRecordReader } from '../orchestration/addressing/session-lineage/structured-session-lineage'
import { chatRootResolver } from '../orchestration/chat-delegations/chat-delegation-read'
import { listChatDelegations } from '../orchestration/chat-delegations/chat-delegation-store'
import type { OrchestrationDb } from '../orchestration/db/orchestration-db'

/** Each chat's instructions, newest first; those Orca already pruned are gone. */
export function threadDescriptionReader(
  db: OrchestrationDb,
  store: AgentSessionRecordReader | null
): (chat: Pick<ThreadSearchChat, 'ids'>) => Iterable<string> {
  // Also stores what other builds delegated since the last read.
  listChatDelegations(db)
  const root = chatRootResolver(store)
  const refs = Map.groupBy(
    db.db
      .prepare('SELECT child, via, ref FROM chat_delegations ORDER BY at DESC, id DESC')
      .all()
      .map((row) => ({
        chat: root(String(row.child)),
        ref: String(row.ref),
        mail: row.via !== 'dispatch'
      })),
    (entry) => entry.chat
  )
  const spec = db.db.prepare(
    'SELECT t.spec AS text FROM dispatch_contexts d JOIN tasks t ON t.id = d.task_id WHERE d.id = ?'
  )
  const mail = db.db.prepare(
    `SELECT subject || char(10) || body AS text FROM messages WHERE id = ?`
  )
  return function* ({ ids }) {
    for (const chat of new Set(ids.map(root))) {
      for (const entry of refs.get(chat) ?? []) {
        const row = (entry.mail ? mail : spec).get(entry.ref)
        if (row) {
          yield String(row.text)
        }
      }
    }
  }
}
