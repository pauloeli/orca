import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { agentSessionConversationView } from '../../../../shared/agent-session/lifecycle/leases/agent-session-conversation-view'
import type { AgentSessionRecord } from '../../../../shared/agent-session/lifecycle/agent-session-record'
import {
  agentSessionLeaseFixture,
  agentSessionRecordFixture
} from '../../../../shared/agent-session/lifecycle/records/agent-session-record.test-fixture'
import { formatOrcaSessionAddress } from '../../../../shared/agent-session/identity/orca-session-address'
import { testOrcaSessionId } from '../../../../shared/agent-session/identity/orca-session-address-test-fixture'
import { OrchestrationDb } from '../db/orchestration-db'
import { readThreadDelegations } from './chat-delegation-read'
import { listChatDelegations } from './chat-delegation-store'

const A = testOrcaSessionId('1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d')
const B = testOrcaSessionId('3c4d5e6f-7a8b-4c9d-aebf-2a3b4c5d6e7f')
const C = testOrcaSessionId('4d5e6f7a-8b9c-4dae-bfca-3b4c5d6e7f8a')
const WORKER_PANE = 'tab-worker:7f6e5d4c-3b2a-4190-8f7e-6d5c4b3a2918'

let root: string
let path: string
let db: OrchestrationDb
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'orca-chat-delegations-'))
  path = join(root, 'orchestration.db')
  db = new OrchestrationDb(path)
})
afterEach(() => {
  db.close()
  rmSync(root, { recursive: true, force: true })
})

const address = formatOrcaSessionAddress
const pairs = () => listChatDelegations(db).map(({ parent, child, via }) => [parent, child, via])
function dispatch(creator: typeof A) {
  const task = db.createTask({ runId: 'run_legacy_local', spec: 'Scan' })
  return db.createDispatchContext({
    taskId: task.id,
    assigneeHandle: 'term_worker',
    assigneePaneKey: WORKER_PANE,
    creator: { kind: 'session', orcaSessionId: creator },
    maxDepth: 10
  })
}
const mail = (from: string, to: string, type: 'handoff' | 'question' | 'status', bot = true) =>
  db.insertMessage({
    from,
    to,
    subject: 'Work',
    type,
    ...(bot ? { orcaAuthored: 'bot-request' as const } : {})
  })

function reader(...records: AgentSessionRecord[]) {
  const views = new Map(records.map((r) => [r.sessionId, agentSessionConversationView(r)]))
  return {
    getRecord: (id: string) => views.get(id) ?? null,
    listRecords: () => [...views.values()]
  }
}
const record = (sessionId: string, fields: Partial<AgentSessionRecord> = {}) => ({
  ...agentSessionRecordFixture(agentSessionLeaseFixture({ sessionId })),
  ...fields
})

describe('chat delegations', () => {
  it('records dispatches, handoffs and bot questions once, and no other mail', () => {
    dispatch(A)
    mail(address(A), address(B), 'handoff')
    mail(address(B), address(C), 'question')
    mail(address(C), address(A), 'status')
    mail(address(C), address(A), 'question', false)
    const expected = [
      [A, WORKER_PANE, 'dispatch'],
      [A, B, 'handoff'],
      [B, C, 'question']
    ]
    expect(pairs()).toEqual(expect.arrayContaining(expected))
    expect(pairs()).toHaveLength(expected.length)
  })

  it('outlives the Dispatch and a restart', () => {
    const { id } = dispatch(A)
    db.db.prepare('DELETE FROM dispatch_contexts WHERE id = ?').run(id)
    db.close()
    db = new OrchestrationDb(path)
    expect(pairs()).toEqual([[A, WORKER_PANE, 'dispatch']])
  })

  it('picks up work recorded by a build without the table, whose database opens unchanged', () => {
    dispatch(A)
    mail(address(A), address(B), 'handoff')
    const version = db.db.prepare('PRAGMA user_version').get()
    db.db.exec('DROP TABLE chat_delegations')
    db.close()
    db = new OrchestrationDb(path)
    expect(db.db.prepare('PRAGMA user_version').get()).toEqual(version)
    expect(pairs()).toEqual(
      expect.arrayContaining([
        [A, WORKER_PANE, 'dispatch'],
        [A, B, 'handoff']
      ])
    )
  })
})

describe('readThreadDelegations', () => {
  it('climbs from a terminal worker to the principal chat, naming chats without a row', () => {
    const store = reader(
      record(A, { conversationName: 'Release plan' }),
      record(B, { origin: { kind: 'bot-request', creator: { sessionId: A } }, createdAt: 1 })
    )
    dispatch(B)
    const { parents, chats } = readThreadDelegations(db, store, [WORKER_PANE])
    expect(parents[WORKER_PANE]).toMatchObject({ parent: B, via: 'dispatch' })
    expect(parents[B]).toMatchObject({ parent: A, via: 'created' })
    expect(parents[A]).toBeUndefined()
    expect(chats[A].title).toBe('Release plan')
  })

  it('moves a reused chat under the chat that handed it work last', () => {
    const store = reader(
      record(A),
      record(B),
      record(C, { origin: { kind: 'bot-request', creator: { sessionId: A } }, createdAt: 1 })
    )
    expect(readThreadDelegations(db, store, [C]).parents[C].parent).toBe(A)
    mail(address(B), address(C), 'handoff')
    expect(readThreadDelegations(db, store, [C]).parents[C].parent).toBe(B)
  })

  it('tells of every chat below another without being asked for them, but not of one handed on', () => {
    const D = testOrcaSessionId('5e6f7a8b-9cad-4ebf-8adb-4c5d6e7f8a9b')
    const by = (sessionId: string) => ({
      origin: { kind: 'bot-request' as const, creator: { sessionId } },
      createdAt: 1
    })
    const store = reader(record(A), record(B, by(A)), record(C), record(D, by(A)))
    dispatch(B)
    mail(address(C), address(D), 'handoff')
    const { parents, chats } = readThreadDelegations(db, store, [], [A])
    expect(Object.keys(parents).toSorted()).toEqual([B, WORKER_PANE].toSorted())
    expect(chats[B]).toBeDefined()
    expect(chats[D]).toBeUndefined()
  })
})
