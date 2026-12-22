// Which chat handed work to which, kept past the pruning of Runs, Dispatches and mail. Append-only and
// additive: builds without this table ignore it, and work they record is picked up on the next read.
import type { ChatDelegation, ChatDelegationVia } from '../../../../shared/threads/chat-delegation'
import { parseOrcaSessionAddress } from '../../../../shared/agent-session/identity/orca-session-address'
import { runLifecycleWriteTransaction } from '../db/lifecycle-write-transaction-runner'
import type { OrchestrationDb } from '../db/orchestration-db'
import { exposeUtcTimestamp } from '../db/utc-timestamp'
import { storedRecipient, type WorkerDockDelegationMail } from '../dock/worker-dock-delegations'

export const CHAT_DELEGATION_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS chat_delegations (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  child  TEXT NOT NULL,
  parent TEXT NOT NULL,
  at     INTEGER NOT NULL,
  via    TEXT NOT NULL,
  ref    TEXT NOT NULL UNIQUE
);
`

const DISPATCH_DELEGATIONS_SQL = `
  SELECT * FROM (
    SELECT d.id AS ref,
      COALESCE(d.assignee_orca_session_id, d.assignee_pane_key) AS child,
      COALESCE(d.creator_orca_session_id, d.creator_pane_key,
        c.assignee_orca_session_id, c.assignee_pane_key,
        r.coordinator_orca_session_id, r.coordinator_pane_key) AS parent,
      unixepoch(COALESCE(d.dispatched_at, d.created_at)) * 1000 AS at
    FROM dispatch_contexts d
    LEFT JOIN dispatch_contexts c ON c.id = d.creator_dispatch_id
    LEFT JOIN runs r ON r.id = d.run_id
  ) f
  WHERE f.child IS NOT NULL AND f.parent IS NOT NULL AND f.child <> f.parent AND f.at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM chat_delegations e
      WHERE e.ref = f.ref AND e.child = f.child AND e.parent = f.parent)`

function record(db: OrchestrationDb, delegation: ChatDelegation, ref: string): void {
  // A Dispatch can gain its worker's chat, or move panes, after it was first recorded.
  db.db
    .prepare(
      `INSERT INTO chat_delegations(child, parent, at, via, ref) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(ref) DO UPDATE SET child = excluded.child, parent = excluded.parent`
    )
    .run(delegation.child, delegation.parent, delegation.at, delegation.via, ref)
}

/** Records every Dispatch whose two chats are known and not yet recorded so. */
export function recordDispatchDelegations(db: OrchestrationDb, dispatchId?: string): void {
  const found = dispatchId
    ? db.db.prepare(`${DISPATCH_DELEGATIONS_SQL} AND f.ref = ?`).all(dispatchId)
    : db.db.prepare(DISPATCH_DELEGATIONS_SQL).all()
  if (found.length === 0) {
    return
  }
  runLifecycleWriteTransaction(db.db, 'chat_delegations_dispatch', () => {
    for (const row of found) {
      record(
        db,
        {
          child: String(row.child),
          parent: String(row.parent),
          at: Number(row.at),
          via: 'dispatch'
        },
        String(row.ref)
      )
    }
  })
}

type DelegationMail = WorkerDockDelegationMail & {
  senderPaneKey?: string
  orcaAuthored?: string
}

function mailVia({ type, orcaAuthored }: DelegationMail): ChatDelegationVia | null {
  if (type === 'handoff') {
    return 'handoff'
  }
  // Only a bot's question opens or reuses a chat for it; a worker's question to its coordinator does not.
  return type === 'question' && orcaAuthored === 'bot-request' ? 'question' : null
}

/** Records mail that hands one chat's work to another, with the mail's own write. */
export function recordMailDelegation(
  db: OrchestrationDb,
  mail: DelegationMail,
  messageId: string,
  at = Date.now()
): void {
  const via = mailVia(mail)
  if (!via || mail.delegation === false) {
    return
  }
  const parent = parseOrcaSessionAddress(mail.from) ?? mail.senderPaneKey
  const child = mail.addressedSession ?? storedRecipient(db, mail.to)
  if (parent && child && parent !== child) {
    record(db, { child, parent, at, via }, messageId)
  }
}

const mailImported = new WeakSet<OrchestrationDb>()

/** Bot requests and handoffs stored by a build without this table, read once per opened database. */
function importStoredMail(db: OrchestrationDb): void {
  if (mailImported.has(db)) {
    return
  }
  const requests = db.db
    .prepare(
      `SELECT m.id, m.type, m.from_handle, m.to_handle, m.sender_pane_key, m.created_at
       FROM bot_requests q JOIN messages m ON m.id = q.message_id
       WHERE q.purpose IN ('handoff', 'question') AND m.to_handle NOT LIKE 'run:%'
         AND NOT EXISTS (SELECT 1 FROM chat_delegations e WHERE e.ref = m.id)`
    )
    .all()
  runLifecycleWriteTransaction(db.db, 'chat_delegations_mail', () => {
    // The dock keeps the newest handoff of each pair, with the chat a Run-addressed one reached.
    db.db.exec(`INSERT OR IGNORE INTO chat_delegations(child, parent, at, via, ref)
      SELECT target, source, last_at, 'handoff', message_id FROM worker_dock_delegations`)
    for (const row of requests) {
      const at = Date.parse(exposeUtcTimestamp(String(row.created_at)) ?? '')
      if (Number.isFinite(at)) {
        const mail = {
          from: String(row.from_handle),
          to: String(row.to_handle),
          type: String(row.type),
          senderPaneKey: row.sender_pane_key ? String(row.sender_pane_key) : undefined,
          orcaAuthored: 'bot-request'
        }
        recordMailDelegation(db, mail, String(row.id), at)
      }
    }
  })
  mailImported.add(db)
}

/** Every recorded delegation, after picking up what other builds stored. */
export function listChatDelegations(db: OrchestrationDb): ChatDelegation[] {
  recordDispatchDelegations(db)
  importStoredMail(db)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the schema above pins every selected column; only `record` writes `via`.
  return db.db
    .prepare('SELECT child, parent, at, via FROM chat_delegations ORDER BY at, id')
    .all() as ChatDelegation[]
}
