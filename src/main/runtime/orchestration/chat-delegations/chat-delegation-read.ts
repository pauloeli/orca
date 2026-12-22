import {
  replayChatDelegations,
  type ChatDelegation,
  type ChatDelegationParent,
  type DelegatingChat,
  type ThreadDelegations
} from '../../../../shared/threads/chat-delegation'
import type { BotChatRow } from '../../../../shared/bots/bot-chat-row'
import { chatPaneKeySessionId } from '../../../../shared/agent-session/view/chat-pane-address'
import { createChatOrcaSessionIdResolver } from '../addressing/session-lineage/canonical-orca-session-id'
import {
  createLineageRunningSessionResolver,
  type AgentSessionRecordReader
} from '../addressing/session-lineage/structured-session-lineage'
import type { OrchestrationDb } from '../db/orchestration-db'
import { listChatDelegations } from './chat-delegation-store'

/** A chat's /clear root, whichever of its sessions or its pane key names it; a terminal's own pane key. */
export function chatRootResolver(store: AgentSessionRecordReader | null): (id: string) => string {
  const root = createChatOrcaSessionIdResolver(store)
  return (id) => root(chatPaneKeySessionId(id) ?? id)
}

/** Each chat's parent, both by /clear root. */
export function readChatParents(
  db: OrchestrationDb,
  store: AgentSessionRecordReader | null
): Map<string, ChatDelegationParent> {
  const root = chatRootResolver(store)
  const created = (store?.listRecords() ?? []).flatMap((record): ChatDelegation[] => {
    const parent = record.origin?.creator?.sessionId
    return parent ? [{ child: record.sessionId, parent, at: record.createdAt, via: 'created' }] : []
  })
  return replayChatDelegations(
    [...created, ...listChatDelegations(db)].map((delegation) => ({
      ...delegation,
      child: root(delegation.child),
      parent: root(delegation.parent)
    }))
  )
}

export function withDelegatedBy(
  chats: BotChatRow[],
  db: OrchestrationDb,
  store: AgentSessionRecordReader | null
): BotChatRow[] {
  const parents = readChatParents(db, store)
  return chats.map((chat) => {
    const by = parents.get(chat.id)
    return by ? { ...chat, delegatedBy: { chatId: by.parent, at: by.at, via: by.via } } : chat
  })
}

/** The parents of the requested chats and of all those `below` others, up to their principal chat, named by the session each runs in now. */
export function readThreadDelegations(
  db: OrchestrationDb,
  store: AgentSessionRecordReader | null,
  ids: readonly string[],
  below: readonly string[] = []
): ThreadDelegations {
  const root = chatRootResolver(store)
  const running = createLineageRunningSessionResolver(store)
  const parentOf = readChatParents(db, store)
  const parents: Record<string, ChatDelegationParent> = {}
  const chats: Record<string, DelegatingChat> = {}
  const shown = new Map<string, string>()
  const show = (chat: string): string => {
    const known = shown.get(chat)
    if (known) {
      return known
    }
    const now = running(chat)
    if (now.kind === 'unverifiable') {
      shown.set(chat, chat)
      return chat
    }
    const { sessionId, record } = now
    shown.set(chat, sessionId)
    chats[sessionId] = {
      title: record.conversationName ?? null,
      workspaceId: record.location.workspaceId,
      agent: record.provider,
      lastActivityAt: record.lastTurn?.at ?? record.updatedAt
    }
    return sessionId
  }
  const tops = new Set(below.map(root))
  const isBelow = (chat: string) => {
    for (let at = parentOf.get(chat)?.parent; at !== undefined; at = parentOf.get(at)?.parent) {
      if (tops.has(at)) {
        return true
      }
    }
    return false
  }
  const under = tops.size > 0 ? [...parentOf.keys()].filter(isBelow).map(show) : []
  for (const id of [...ids, ...under]) {
    let child = id
    let link = parentOf.get(root(id))
    while (link && !parents[child]) {
      const parent = show(link.parent)
      parents[child] = { ...link, parent }
      child = parent
      link = parentOf.get(link.parent)
    }
  }
  return { parents, chats }
}
