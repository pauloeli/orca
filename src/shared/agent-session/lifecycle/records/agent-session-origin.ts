/** What made a chat, written once by the host as it founds the record; absent on chats made before it. */
export type AgentSessionOriginKind =
  | 'owner'
  | 'teammate'
  | 'home'
  | 'bot-request'
  | 'automation'
  | 'external-thread'
  | 'group'
  | 'worker'

export type AgentSessionOrigin = {
  /** A kind a newer build wrote is kept as it is, so an older reader never drops it. */
  kind: AgentSessionOriginKind | (string & {})
  /** The chat (and its bot) whose turn made this one; only a host-verified caller is named. */
  creator?: { sessionId?: string; botId?: string }
  dispatchId?: string
  messageId?: string
  /** The automation id, for a chat an automation run started. */
  ref?: string
}

const MAX_ORIGIN_ID_LENGTH = 512

const isOriginId = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= MAX_ORIGIN_ID_LENGTH

const isOptionalOriginId = (value: unknown): boolean => value === undefined || isOriginId(value)

function isOriginCreator(value: unknown): value is NonNullable<AgentSessionOrigin['creator']> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  const creator = value as Record<string, unknown>
  return isOptionalOriginId(creator.sessionId) && isOptionalOriginId(creator.botId)
}

export function isAgentSessionOrigin(value: unknown): value is AgentSessionOrigin {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  const origin = value as Record<string, unknown>
  return (
    isOriginId(origin.kind) &&
    (origin.creator === undefined || isOriginCreator(origin.creator)) &&
    isOptionalOriginId(origin.dispatchId) &&
    isOptionalOriginId(origin.messageId) &&
    isOptionalOriginId(origin.ref)
  )
}

/** Only the known fields, so a record carries no more than this build understands of an origin. */
export function agentSessionOriginFields(origin: AgentSessionOrigin): AgentSessionOrigin {
  const creator = origin.creator && {
    ...(origin.creator.sessionId ? { sessionId: origin.creator.sessionId } : {}),
    ...(origin.creator.botId ? { botId: origin.creator.botId } : {})
  }
  return {
    kind: origin.kind,
    ...(creator && Object.keys(creator).length > 0 ? { creator } : {}),
    ...(origin.dispatchId ? { dispatchId: origin.dispatchId } : {}),
    ...(origin.messageId ? { messageId: origin.messageId } : {}),
    ...(origin.ref ? { ref: origin.ref } : {})
  }
}

type OriginIds = {
  sessionId?: string | null
  botId?: string | null
  dispatchId?: string | null
  messageId?: string | null
  ref?: string | null
}

/** An origin from whatever ids the caller has; a missing or null id is left out. */
export function agentSessionOriginOf(
  kind: AgentSessionOriginKind,
  ids: OriginIds
): AgentSessionOrigin {
  return agentSessionOriginFields({
    kind,
    creator: { sessionId: ids.sessionId ?? undefined, botId: ids.botId ?? undefined },
    dispatchId: ids.dispatchId ?? undefined,
    messageId: ids.messageId ?? undefined,
    ref: ids.ref ?? undefined
  })
}
