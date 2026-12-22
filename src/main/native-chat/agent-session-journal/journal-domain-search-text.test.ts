import { expect, it } from 'vitest'
import { findJournal } from '../transcript-find/structured-agent-session-find.test-fixture'
import { target } from './journal-sql-message.test-fixture'
import type { JournalSearchTextPosition } from './journal-domain-search-text'
import { answerJournalSqlPoint } from './journal-sql-point-read'

async function search(db: ReturnType<typeof findJournal>['db'], phrase: string) {
  let before: JournalSearchTextPosition | undefined
  for (let pages = 1; ; pages++) {
    const page = await answerJournalSqlPoint(db, {
      sessionId: target.sessionId,
      operation: { kind: 'search-text', phrase, ...(before ? { before } : {}) }
    })
    if (page.kind !== 'search-text') {
      throw new Error(page.kind)
    }
    if (page.excerpt !== null || !page.next) {
      return { excerpt: page.excerpt, pages }
    }
    before = page.next
  }
}

it('reaches the first message of a long chat, page by page', async () => {
  const { db, say } = findJournal()
  say(1, 'user', 'A migração começa **aqui**')
  for (let index = 2; index <= 600; index++) {
    say(index, 'assistant', `resposta ${index}`)
  }
  expect(await search(db, 'migracao comeca')).toEqual({
    excerpt: 'A migração começa aqui',
    pages: 3
  })
  expect(await search(db, 'inexistente')).toEqual({ excerpt: null, pages: 3 })
})

it('answers with the newest message, one still being written included', async () => {
  const { db, say } = findJournal()
  say(1, 'user', 'alvo antigo')
  say(2, 'assistant', 'alvo novo', 'running')
  expect((await search(db, 'alvo')).excerpt).toBe('alvo novo')
})
