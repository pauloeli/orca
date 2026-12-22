/** What handed work to a chat: a Dispatch, mail to it, or the turn that created it. */
export type ChatDelegationVia = 'dispatch' | 'handoff' | 'question' | 'created'

/** One chat handing work to another; both sides are an Orca session id or a terminal's pane key. */
export type ChatDelegation = {
  child: string
  parent: string
  at: number
  via: ChatDelegationVia
}

export type ChatDelegationParent = Omit<ChatDelegation, 'child'>

/** A chat above a requested one, so a list can name it when it has no row of its own. */
export type DelegatingChat = {
  title: string | null
  workspaceId: string
  agent: string
  lastActivityAt: number
}

export type ThreadDelegations = {
  /** The parent of each requested chat and of each of their ancestors. */
  parents: Record<string, ChatDelegationParent>
  chats: Record<string, DelegatingChat>
}

/**
 * Each chat's parent after replaying delegations oldest first: the latest one wins. One sent up to a
 * chat's own ancestor is skipped, so the principal chat stays on top and no cycle can form.
 */
export function replayChatDelegations(
  delegations: readonly ChatDelegation[]
): Map<string, ChatDelegationParent> {
  const parents = new Map<string, ChatDelegationParent>()
  const isAncestor = (chat: string, of: string) => {
    for (let at: string | undefined = of; at !== undefined; at = parents.get(at)?.parent) {
      if (at === chat) {
        return true
      }
    }
    return false
  }
  for (const { child, parent, at, via } of delegations.toSorted((a, b) => a.at - b.at)) {
    if (!isAncestor(child, parent)) {
      parents.set(child, { parent, at, via })
    }
  }
  return parents
}
