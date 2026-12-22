import { useEffect, useMemo, useState } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { ipcOrRuntimeTargetForHostId } from '@/runtime/rpc/targets/runtime-client-target'
import {
  getWorktreeExecutionHostId,
  type ExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { chatPaneKeySessionId } from '../../../../../shared/agent-session/view/chat-pane-address'
import { THREAD_SEARCH_MAX_CHATS } from '../../../../../shared/rpc-contract/threads/thread-search-params'
import {
  threadSearchPhrase,
  threadSearchRanges,
  type ThreadSearchChat,
  type ThreadSearchMatch,
  type ThreadSearchResult
} from '../../../../../shared/threads/thread-search'
import { threadProviderSession } from './remembered-thread'
import type { SavedThread, SidebarThread } from './thread-record'
import type { ThreadTreeInput } from './thread-tree'
import { threadTurn } from './thread-tree-state'

export const THREAD_SEARCH_DEBOUNCE_MS = 250
const SEARCH_TIMEOUT_MS = 60_000

type Input = ThreadTreeInput<SidebarThread>
type HostedChat = ThreadSearchChat & { host: ExecutionHostId }
type Answer = { phrase: string } & ThreadSearchResult

/** What the search found in a row. */
export type ThreadFound = {
  phrase: string
  line?: { field: keyof ThreadSearchMatch; text: string }
}

export function threadSearchChat(
  { key, ids, item }: Pick<Input, 'key' | 'ids' | 'item'>,
  record: SavedThread | undefined
): HostedChat {
  const { additional } = item
  const host =
    additional?.host ??
    record?.host ??
    getWorktreeExecutionHostId(item.worktree, item.repo ?? undefined)
  const source = (): ThreadSearchChat['source'] => {
    if (additional?.roomId) {
      return { kind: 'room', roomId: additional.roomId }
    }
    const sessionId = record?.chat ?? chatPaneKeySessionId(item.paneKey)
    if (sessionId) {
      return { kind: 'chat', sessionId }
    }
    const live = threadProviderSession(item)
    const provider = record?.provider ? { id: record.provider, cwd: record.cwd } : live
    return provider
      ? {
          kind: 'terminal',
          agent: item.agentType,
          providerSessionId: provider.id,
          ...(provider.cwd ? { cwd: provider.cwd } : {})
        }
      : { kind: 'unknown' }
  }
  return { key, ids, host, source: source() }
}

/** Every host's answer; a host that cannot answer leaves its chats unread rather than unmatched. */
async function searchHosts(
  phrase: string,
  chats: readonly HostedChat[],
  signal: AbortSignal
): Promise<Answer> {
  const answers = await Promise.all(
    [...Map.groupBy(chats, (chat) => chat.host)].map(async ([host, hosted]) => {
      const listed = hosted.slice(0, THREAD_SEARCH_MAX_CHATS)
      const target = ipcOrRuntimeTargetForHostId(host)
      const unread = hosted.slice(THREAD_SEARCH_MAX_CHATS).map((chat) => chat.key)
      try {
        if (!target) {
          throw new Error('Unknown host')
        }
        const result = await callRuntimeRpc<ThreadSearchResult>(
          target,
          'threads.search',
          { query: phrase, chats: listed.map(({ key, ids, source }) => ({ key, ids, source })) },
          {
            signal,
            abortableLocal: true,
            timeoutMs: SEARCH_TIMEOUT_MS,
            suppressFeatureInteraction: true
          }
        )
        return { ...result, unreadable: [...result.unreadable, ...unread] }
      } catch (error) {
        if (signal.aborted) {
          throw error
        }
        return { matches: {}, unreadable: hosted.map((chat) => chat.key) }
      }
    })
  )
  return {
    phrase,
    matches: Object.assign({}, ...answers.map((answer) => answer.matches)),
    unreadable: answers.flatMap((answer) => answer.unreadable)
  }
}

/** Rows whose title holds the phrase, joined by those the hosts found it in. */
export function foundThreads(
  phrase: string,
  inputs: readonly Pick<Input, 'key' | 'item'>[],
  answer: Pick<Answer, 'phrase' | 'matches'> | null
): Map<string, ThreadFound> {
  const found = new Map<string, ThreadFound>()
  for (const { key, item } of inputs) {
    if (threadSearchRanges(item.paneTitle, phrase).length > 0) {
      found.set(key, { phrase })
      continue
    }
    const match = answer?.matches[key]
    const field = match?.description !== undefined ? 'description' : 'content'
    const text = match?.[field]
    // Until the new answer arrives, only lines that hold the longer phrase still stand.
    if (text !== undefined && threadSearchRanges(text, phrase).length > 0) {
      found.set(key, { phrase, line: { field, text } })
    }
  }
  return found
}

export function useThreadSearch(
  inputs: readonly Input[],
  recordOf: (paneKey: string) => SavedThread | undefined
) {
  const [query, setQuery] = useState('')
  const phrase = threadSearchPhrase(query)
  const searching = phrase !== ''
  const [answer, setAnswer] = useState<Answer | null>(null)
  const chats = searching
    ? JSON.stringify(
        inputs
          .map((input) => threadSearchChat(input, recordOf(input.item.paneKey)))
          .toSorted((a, b) => (a.key < b.key ? -1 : 1))
      )
    : ''
  // What was said settles with a turn, so an open search reads again when one starts or ends.
  const turns = searching
    ? inputs
        .map(({ key, item }) => {
          const { startedAt = 0, endedAt = 0 } = threadTurn(item)
          return `${key}:${startedAt}:${endedAt}`
        })
        .toSorted()
        .join()
    : ''
  useEffect(() => {
    if (!phrase) {
      setAnswer(null)
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(() => {
      void searchHosts(phrase, JSON.parse(chats), controller.signal)
        .then((next) => {
          if (!controller.signal.aborted) {
            setAnswer(next)
          }
        })
        // Only an abort rejects; the search that replaced it answers instead.
        .catch(() => undefined)
    }, THREAD_SEARCH_DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [phrase, chats, turns])
  const found = useMemo(
    () => (phrase ? foundThreads(phrase, inputs, answer) : null),
    [phrase, inputs, answer]
  )
  return {
    query,
    setQuery,
    /** Null when nothing is typed. */
    found,
    pending: searching && answer?.phrase !== phrase,
    unreadable: searching ? (answer?.unreadable.length ?? 0) : 0
  }
}
