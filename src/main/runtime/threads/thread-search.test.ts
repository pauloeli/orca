import { afterEach, expect, it } from 'vitest'
import { findJournal } from '../../native-chat/transcript-find/structured-agent-session-find.test-fixture'
import { target } from '../../native-chat/agent-session-journal/journal-sql-message.test-fixture'
import { answerJournalSqlPoint } from '../../native-chat/agent-session-journal/journal-sql-point-read'
import { OrchestrationDb } from '../orchestration/db/orchestration-db'
import { threadDescriptionReader } from './thread-descriptions'
import { searchThreads } from './thread-search'

let db: OrchestrationDb | undefined
afterEach(() => {
  db?.close()
  db = undefined
})

it('tells what matched in an instruction or a chat, and what could not be read', async () => {
  db = new OrchestrationDb(':memory:')
  const journal = findJournal()
  journal.say(1, 'assistant', 'ao reiniciar o Orca, a lista volta')
  const addTask = (chat: string, spec: string) => {
    const at = '2026-12-22 10:00:00'
    db!.db
      .prepare('INSERT INTO tasks(id, spec, created_at) VALUES (?, ?, ?)')
      .run(`task-${chat}`, spec, at)
    db!.db
      .prepare(
        `INSERT INTO dispatch_contexts(id, task_id, assignee_orca_session_id, creator_orca_session_id, created_at)
         VALUES (?, ?, ?, 'boss', ?)`
      )
      .run(`dispatch-${chat}`, `task-${chat}`, chat, at)
  }
  addTask('worker', 'Revisar filtros do Orca')
  const chat = (key: string, sessionId: string) => ({
    key,
    ids: [sessionId],
    source: { kind: 'chat' as const, sessionId }
  })
  const result = await searchThreads(
    {
      db,
      readers: {
        point: ({ sessionId, operation }) =>
          answerJournalSqlPoint(journal.db, { sessionId, operation })
      },
      open: () => Promise.reject(new Error('gone')),
      descriptions: threadDescriptionReader(db, null)
    },
    'ORCA',
    [
      chat('described', 'worker'),
      chat('said', target.sessionId),
      chat('lost', 'missing-session'),
      { key: 'nameless', ids: [], source: { kind: 'unknown' } }
    ]
  )
  expect(result.matches).toEqual({
    described: { description: 'Revisar filtros do Orca' },
    said: { content: 'ao reiniciar o Orca, a lista volta' }
  })
  expect(result.unreadable.toSorted()).toEqual(['lost', 'nameless'])
})
