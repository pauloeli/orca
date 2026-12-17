import { describe, expect, it } from 'vitest'
import { encodeAgentSessionRecord } from '../../../../shared/agent-session/lifecycle/records/agent-session-record-stored-form'
import { agentSessionRecordFixture } from '../../../../shared/agent-session/lifecycle/records/agent-session-record.test-fixture'
import type { AgentSessionOrigin } from '../../../../shared/agent-session/lifecycle/records/agent-session-origin'
import { botChatOriginOf } from '../../../../shared/bots/bot-chat-origin'
import type { AgentSessionReserveRequest } from '../ownership/agent-session-reservation-admission'
import { mintAgentSessionOperationId } from '../../orchestration/mailbox/structured-pointer/structured-pointer-operation-id'
import { commitAgentSessionFounding } from './agent-session-founding-admission'
import { loadAgentSessionStoreRecordRow } from './agent-session-record-rows'
import type { AgentSessionStoreState } from './agent-session-store-state'

const NOW = Date.now()
const SESSION_ID = 'a1b2c3d4-0000-4000-8000-000000000001'
const CREATOR_ID = 'a1b2c3d4-0000-4000-8000-000000000002'

const ORIGIN: AgentSessionOrigin = {
  kind: 'bot-request',
  creator: { sessionId: CREATOR_ID, botId: 'bot-1' },
  messageId: 'msg_1'
}

function emptyState(): AgentSessionStoreState {
  return {
    records: new Map(),
    operations: new Map(),
    retiredClaimKeys: [],
    unreadableRecords: new Map(),
    sessionTabs: null
  }
}

function foundingRequest(origin?: AgentSessionOrigin): AgentSessionReserveRequest {
  return {
    sessionId: SESSION_ID,
    location: {
      executionHostId: 'local',
      wslDistro: null,
      workspaceId: 'workspace-1',
      workspaceKind: 'folder'
    },
    provider: 'claude',
    accountHome: { variable: 'CLAUDE_CONFIG_DIR', path: '/home/user/.claude' },
    hostTab: false,
    ...(origin ? { origin } : {}),
    expectedFence: null,
    spawnToken: () => 'spawn-1',
    claimKeyId: 'key-1',
    handoffOperationId: null,
    probe: { outcome: 'pid-absent' },
    operation: {
      callerKey: 'bot:bot-1',
      operationId: mintAgentSessionOperationId(NOW),
      fingerprint: 'fp-1'
    },
    now: NOW
  }
}

/** The row as the database stores it, read back the way the store loads every row at open. */
function reload(row: unknown, sessionId = SESSION_ID) {
  const state = emptyState()
  loadAgentSessionStoreRecordRow(state, sessionId, JSON.stringify(row), false)
  return state
}

describe('chat origin persistence', () => {
  it('saves the origin with the founded record and reads it back', () => {
    const state = emptyState()
    commitAgentSessionFounding(state, foundingRequest(ORIGIN))
    const founded = state.records.get(SESSION_ID)
    expect(founded?.origin).toEqual(ORIGIN)

    const loaded = reload(encodeAgentSessionRecord(founded!))
    expect(loaded.unreadableRecords.size).toBe(0)
    expect(loaded.records.get(SESSION_ID)?.origin).toEqual(ORIGIN)
  })

  it('reads a record saved before origins as a valid chat with no origin', () => {
    const legacy = encodeAgentSessionRecord(agentSessionRecordFixture())
    expect(legacy).not.toHaveProperty('origin')
    const loaded = reload(legacy, legacy.sessionId)
    const record = loaded.records.get(legacy.sessionId)
    expect(record).toBeDefined()
    expect(record).not.toHaveProperty('origin')
    expect(botChatOriginOf(record!, (id) => id)).toEqual({ kind: 'unknown', evidence: 'none' })
  })

  it('drops a malformed origin without refusing the chat', () => {
    const fixture = agentSessionRecordFixture()
    const loaded = reload(
      { ...encodeAgentSessionRecord(fixture), origin: { kind: 42 } },
      fixture.sessionId
    )
    expect(loaded.unreadableRecords.size).toBe(0)
    expect(loaded.records.get(fixture.sessionId)).not.toHaveProperty('origin')
  })

  it('keeps an origin kind a newer build wrote', () => {
    const fixture = agentSessionRecordFixture()
    const newer = { kind: 'some-future-kind', ref: 'x' }
    const loaded = reload(
      { ...encodeAgentSessionRecord(fixture), origin: newer },
      fixture.sessionId
    )
    expect(loaded.records.get(fixture.sessionId)?.origin).toEqual(newer)
  })

  it('lists a recorded origin by the creating chat’s lineage root', () => {
    const record = { origin: ORIGIN, createdAt: 5_000 }
    expect(botChatOriginOf(record, (id) => (id === CREATOR_ID ? 'root-chat' : id))).toEqual({
      kind: 'bot-request',
      evidence: 'recorded',
      at: 5_000,
      creator: { chatId: 'root-chat', botId: 'bot-1' },
      messageId: 'msg_1'
    })
  })
})
