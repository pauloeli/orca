import type { AgentSessionOrigin } from '../agent-session/lifecycle/records/agent-session-origin'

/** What made one of a bot's chats, as `orca bot chats` lists it. `evidence: 'none'`: the chat predates
 *  recorded origins (or its record holds none), so its kind is `unknown`. */
export type BotChatOrigin = {
  kind: AgentSessionOrigin['kind'] | 'unknown'
  evidence: 'recorded' | 'none'
  /** When the chat was founded, for a recorded origin. */
  at?: number
  /** `chatId`: the creating chat's lineage root, as `--chat` takes it. */
  creator?: { chatId?: string; botId?: string }
  dispatchId?: string
  messageId?: string
  ref?: string
}

export const UNRECORDED_BOT_CHAT_ORIGIN: BotChatOrigin = { kind: 'unknown', evidence: 'none' }

export function botChatOriginOf(
  record: { origin?: AgentSessionOrigin; createdAt: number },
  rootOf: (sessionId: string) => string
): BotChatOrigin {
  const { origin } = record
  if (!origin) {
    return UNRECORDED_BOT_CHAT_ORIGIN
  }
  const creator = origin.creator && {
    ...(origin.creator.sessionId ? { chatId: rootOf(origin.creator.sessionId) } : {}),
    ...(origin.creator.botId ? { botId: origin.creator.botId } : {})
  }
  return {
    kind: origin.kind,
    evidence: 'recorded',
    at: record.createdAt,
    ...(creator && Object.keys(creator).length > 0 ? { creator } : {}),
    ...(origin.dispatchId ? { dispatchId: origin.dispatchId } : {}),
    ...(origin.messageId ? { messageId: origin.messageId } : {}),
    ...(origin.ref ? { ref: origin.ref } : {})
  }
}

/** A teammate sees what kind of thing made a chat, never the owner's chat, Dispatch or message ids. */
function botChatOriginForTeammate(origin: BotChatOrigin): BotChatOrigin {
  return {
    kind: origin.kind,
    evidence: origin.evidence,
    ...(origin.at === undefined ? {} : { at: origin.at })
  }
}

export function withTeammateOrigin<Chat extends { origin?: BotChatOrigin }>(chat: Chat): Chat {
  return chat.origin ? { ...chat, origin: botChatOriginForTeammate(chat.origin) } : chat
}
