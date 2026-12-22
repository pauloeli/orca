// `threads.search`: reads each listed chat as saved, on reader workers, and keeps no index.
import { findBotGroupRoom, botGroupRoom } from '../../../shared/bots/bot-group'
import { botGroupTurnReplyText } from '../../../shared/bots/bot-group-schema'
import { mapWithConcurrency } from '../../../shared/concurrency/map-with-concurrency'
import {
  threadSearchExcerpt,
  threadSearchPhrase,
  type ThreadSearchChat,
  type ThreadSearchMatch,
  type ThreadSearchResult
} from '../../../shared/threads/thread-search'
import type { JournalSearchTextPosition } from '../../native-chat/agent-session-journal/journal-domain-search-text'
import type { JournalSqlReaderPool } from '../../native-chat/agent-session-journal/journal-sql-reader-pool'
import type { OrchestrationDb } from '../orchestration/db/orchestration-db'
import { searchTerminalTranscript } from './terminal-transcript-search'

// The pool has four readers; one stays free for the chat on screen.
const CHATS_AT_ONCE = 3
const ROOM_PAGE = 200

export type ThreadSearchHost = {
  readers: Pick<JournalSqlReaderPool, 'point'> | null
  /** Converts a chat an older build saved, so the readers can answer for it. */
  open: (sessionId: string) => Promise<unknown>
  db: OrchestrationDb
  descriptions: (chat: ThreadSearchChat) => Iterable<string>
}

async function searchChat(
  { readers, open }: ThreadSearchHost,
  sessionId: string,
  phrase: string,
  signal?: AbortSignal
): Promise<string | null> {
  if (!readers) {
    throw new Error('No saved chats on this host')
  }
  let before: JournalSearchTextPosition | undefined
  const read = async () => {
    const result = await readers.point(
      { sessionId, operation: { kind: 'search-text', phrase, ...(before ? { before } : {}) } },
      { signal }
    )
    if (result.kind !== 'search-text') {
      throw new Error(`journal reader answered ${result.kind} for search-text`)
    }
    return result
  }
  for (let opened = false; ;) {
    signal?.throwIfAborted()
    const page = await read().catch(async (error) => {
      if (opened || signal?.aborted) {
        throw error
      }
      opened = true
      await open(sessionId)
      return read()
    })
    if (page.excerpt !== null || !page.next) {
      return page.excerpt
    }
    before = page.next
  }
}

async function searchRoom(
  host: ThreadSearchHost,
  roomId: string,
  phrase: string,
  signal?: AbortSignal
): Promise<string | null> {
  const found = findBotGroupRoom(host.db.listBotGroups(), roomId)
  if (!found) {
    throw new Error('Group not found')
  }
  const { group, threadId } = found
  for (let before = Number.MAX_SAFE_INTEGER; ;) {
    signal?.throwIfAborted()
    const page = host.db.listBotGroupRoomMessages(group.id, threadId, ROOM_PAGE, before)
    for (const message of page.toReversed()) {
      const replies = (message.turns ?? []).map((turn) =>
        botGroupTurnReplyText(turn.reply, turn.answer)
      )
      for (const text of [...replies.toReversed(), message.text]) {
        const excerpt = text && threadSearchExcerpt(text, phrase)
        if (excerpt) {
          return excerpt
        }
      }
    }
    if (page.length < ROOM_PAGE) {
      break
    }
    before = page[0].sequence
    await new Promise((resolve) => setImmediate(resolve))
  }
  // A reply posted on its own is saved only in its author's journal.
  for (const { sessionId } of botGroupRoom(group, threadId).members) {
    const excerpt = await searchChat(host, sessionId, phrase, signal)
    if (excerpt !== null) {
      return excerpt
    }
  }
  return null
}

function searchContent(
  host: ThreadSearchHost,
  { source }: ThreadSearchChat,
  phrase: string,
  signal?: AbortSignal
): Promise<string | null> {
  switch (source.kind) {
    case 'chat':
      return searchChat(host, source.sessionId, phrase, signal)
    case 'room':
      return searchRoom(host, source.roomId, phrase, signal)
    case 'terminal':
      return searchTerminalTranscript(source, phrase)
    case 'unknown':
      return Promise.reject(new Error('No saved conversation is known'))
  }
}

function searchDescription(host: ThreadSearchHost, chat: ThreadSearchChat, phrase: string) {
  for (const text of host.descriptions(chat)) {
    const excerpt = threadSearchExcerpt(text, phrase)
    if (excerpt !== null) {
      return excerpt
    }
  }
  return null
}

export async function searchThreads(
  host: ThreadSearchHost,
  query: string,
  chats: readonly ThreadSearchChat[],
  signal?: AbortSignal
): Promise<ThreadSearchResult> {
  const phrase = threadSearchPhrase(query)
  const result: ThreadSearchResult = { matches: {}, unreadable: [] }
  if (!phrase) {
    return result
  }
  await mapWithConcurrency(chats, CHATS_AT_ONCE, async (chat) => {
    signal?.throwIfAborted()
    const match: ThreadSearchMatch = {}
    const description = searchDescription(host, chat, phrase)
    if (description !== null) {
      match.description = description
    } else {
      // One line shows per chat, so a description that matches spares reading the conversation.
      try {
        const content = await searchContent(host, chat, phrase, signal)
        if (content !== null) {
          match.content = content
        }
      } catch {
        signal?.throwIfAborted()
        result.unreadable.push(chat.key)
      }
    }
    if (match.description !== undefined || match.content !== undefined) {
      result.matches[chat.key] = match
    }
  })
  return result
}
