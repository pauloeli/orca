import type { AgentJournalRenderItem } from '../../../shared/agent-session/journal/agent-session-journal-types'
import { projectStructuredItemToNativeChat } from '../../../shared/agent-session/view/structured-agent-session-projection'
import {
  nativeChatFindSource,
  nativeChatFindText
} from '../../../shared/native-chat/find/native-chat-find-text'
import { threadSearchExcerpt } from '../../../shared/threads/thread-search'
import { hydrateJournalTextTail } from './journal-text-tail'
import type Database from '../../sqlite/sync-database'
import { readJournalSqlProjection } from './journal-sql-read-transaction'
import type { JournalSqlScope } from './journal-sql-scope'

const PAGE_ROWS = 256
const PAGE_BYTES = 8 * 2 ** 20

export type JournalSearchTextPosition = {
  sequence: number
  sequenceIndex: number
  ordinal: number
}
export type JournalSearchTextRead = {
  kind: 'search-text'
  phrase: string
  /** Where the last page stopped; the newest message comes first. */
  before?: JournalSearchTextPosition
}
export type JournalSearchTextResult = {
  kind: 'search-text'
  excerpt: string | null
  /** More messages wait below this one. */
  next?: JournalSearchTextPosition
}

/** The newest message holding the phrase, one bounded page at a time so a reader is never held long. */
function readJournalSearchText(
  { db, prefix }: JournalSqlScope,
  { phrase, before }: JournalSearchTextRead
): JournalSearchTextResult {
  const clear = db
    .prepare(
      `SELECT sequence FROM journal_items INDEXED BY journal_items_context_clear
       WHERE session_id=? AND epoch=? AND hidden=0 AND context_clear=1 ORDER BY sequence DESC LIMIT 1`
    )
    .get(...prefix)
  const from = before ?? { sequence: Number.MAX_SAFE_INTEGER, sequenceIndex: 0, ordinal: 0 }
  // Unlike Find, a message still being written counts: the list has no live transcript to search.
  const rows = db
    .prepare(
      `SELECT sequence, sequence_index, ordinal, payload_json
       FROM journal_items INDEXED BY journal_items_visible_position
       WHERE session_id=? AND epoch=? AND (sequence, sequence_index, ordinal) < (?, ?, ?)
         AND sequence >= ? AND hidden=0 AND kind='message' AND root=1 AND subagent_row=0
         AND message_role IN ('user','assistant')
       ORDER BY sequence DESC, sequence_index DESC, ordinal DESC LIMIT ?`
    )
    .iterate(
      ...prefix,
      from.sequence,
      from.sequenceIndex,
      from.ordinal,
      Number(clear?.sequence ?? 0),
      PAGE_ROWS + 1
    )
  let last: JournalSearchTextPosition | undefined
  let read = 0
  let bytes = 0
  for (const row of rows) {
    if (last && (read >= PAGE_ROWS || bytes >= PAGE_BYTES)) {
      return { kind: 'search-text', excerpt: null, next: last }
    }
    const payload = String(row.payload_json)
    read++
    bytes += payload.length
    last = {
      sequence: Number(row.sequence),
      sequenceIndex: Number(row.sequence_index),
      ordinal: Number(row.ordinal)
    }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the journal stores each row's render item here.
    const item = JSON.parse(payload) as AgentJournalRenderItem
    const message = projectStructuredItemToNativeChat(hydrateJournalTextTail(db, prefix, item))
    // A notice from Orca draws as its own row, never as these words.
    const source = message && !message.orcaNotice && nativeChatFindSource(message)
    const excerpt = source ? threadSearchExcerpt(nativeChatFindText(source), phrase) : null
    if (excerpt !== null) {
      return { kind: 'search-text', excerpt }
    }
  }
  return { kind: 'search-text', excerpt: null }
}

export const searchJournalText = (
  db: Database.Database,
  sessionId: string,
  operation: JournalSearchTextRead
) => readJournalSqlProjection(db, sessionId, (scope) => readJournalSearchText(scope, operation))
