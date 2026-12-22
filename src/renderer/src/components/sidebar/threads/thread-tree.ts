import type { ThreadDelegations } from '../../../../../shared/threads/chat-delegation'
import { mergeHeldOrder } from '../worktree-list/listing/held-order'
import type { ThreadTreeState } from './thread-tree-state'

export type ThreadTreeFilter = 'all' | 'unread' | 'running' | 'attention' | 'failed'

export type ThreadTreeInput<T> = {
  key: string
  /** What delegations name this row by: its chats' session ids, or its terminal's pane key. */
  ids: readonly string[]
  state: ThreadTreeState
  /** The user marked it done, so it is under Done whatever it or a chat below it does. */
  closed: boolean
  /** Known only for handing work to another row: listed while one of those is. */
  onlyParent?: boolean
  /** Its agent stopped since the user last read it. */
  unread?: boolean
  at: number
  item: T
}

export type ThreadTreeCounts = Partial<Record<ThreadTreeState, number>>

/** The connector drawn in one ancestor column of a row; a color is the state of the chat it leads to. */
export type ThreadTreeGuide = { elbow?: ThreadTreeState; below?: ThreadTreeState } | null

export type ThreadTreeRow<T> = {
  key: string
  item: T
  state: ThreadTreeState
  depth: number
  guides: readonly ThreadTreeGuide[]
  /** The first shown child's state, for the line that leaves this row. */
  leads?: ThreadTreeState
  hasChildren: boolean
  /** A chat below is still in the main list, wherever this row and the filter put it. */
  openBelow: boolean
  collapsed: boolean
  /** States of every chat below in the same list, whatever the filter hides. */
  counts: ThreadTreeCounts
  /** A chat below waits on the user. */
  needsYouBelow: boolean
  unread: boolean
  /** Unread chats a folded branch hides from this list. */
  unreadHidden: number
  /** Starts a group: a rule separates it from the one above. */
  startsGroup: boolean
  /** It is a result itself, not only the way to one. */
  matched: boolean
}

type Node<T> = ThreadTreeInput<T> & {
  parent?: Node<T>
  delegatedAt: number
  children: Node<T>[]
  shownState: ThreadTreeState
  counts: ThreadTreeCounts
  latest: number
  openBelow: boolean
}

const isActive = (state: ThreadTreeState) =>
  state === 'running' || state === 'attention' || state === 'waiting-agent'

function link<T>(inputs: readonly ThreadTreeInput<T>[], parents: ThreadDelegations['parents']) {
  const nodes = inputs.map((input): Node<T> => ({
    ...input,
    delegatedAt: 0,
    children: [],
    shownState: input.state,
    counts: {},
    latest: input.at,
    openBelow: false
  }))
  const byId = new Map(nodes.flatMap((node) => node.ids.map((id) => [id, node] as const)))
  const isBelow = (node: Node<T> | undefined, top: Node<T>) => {
    for (let at = node; at; at = at.parent) {
      if (at === top) {
        return true
      }
    }
    return false
  }
  for (const node of nodes) {
    let found: { parent: Node<T>; at: number } | undefined
    for (const id of node.ids) {
      const delegation = parents[id]
      const seen = new Set([id])
      // A chat with no row (its kind is hidden) passes its delegated chats up to the next one listed.
      for (let by = delegation?.parent; by && !seen.has(by); by = parents[by]?.parent) {
        seen.add(by)
        const parent = byId.get(by)
        if (parent && parent !== node) {
          if (!found || delegation.at > found.at) {
            found = { parent, at: delegation.at }
          }
          break
        }
      }
    }
    // A group's row stands for several chats, so two rows could name each other.
    if (found && !isBelow(found.parent, node)) {
      node.parent = found.parent
      node.delegatedAt = found.at
      found.parent.children.push(node)
    }
  }
  return nodes
}

/** The rows below `key` at every level that are not under Done, nearest first. */
export function openThreadsBelow<T>(
  inputs: readonly ThreadTreeInput<T>[],
  parents: ThreadDelegations['parents'],
  key: string
): T[] {
  const below = [...(link(inputs, parents).find((node) => node.key === key)?.children ?? [])]
  for (const node of below) {
    below.push(...node.children)
  }
  return below.filter((node) => !node.closed).map((node) => node.item)
}

function settle<T>(node: Node<T>, listed: ReadonlySet<Node<T>>): void {
  for (const child of node.children) {
    settle(child, listed)
    node.latest = Math.max(node.latest, child.latest)
    node.openBelow ||= child.openBelow || listed.has(child)
    if (listed.has(child) !== listed.has(node)) {
      continue
    }
    for (const [state, count] of Object.entries(child.counts)) {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: ThreadTreeCounts keys are ThreadTreeState.
      const key = state as ThreadTreeState
      node.counts[key] = (node.counts[key] ?? 0) + count
    }
    node.counts[child.shownState] = (node.counts[child.shownState] ?? 0) + 1
  }
  if (
    (node.state === 'done' || node.state === 'neutral') &&
    node.children.some((child) => isActive(child.shownState))
  ) {
    node.shownState = 'waiting-agent'
  }
  node.children.sort((a, b) => b.delegatedAt - a.delegatedAt || b.at - a.at)
}

/** Siblings as they stood in `held`, with new ones where their own order puts them. */
function hold<T>(siblings: Node<T>[], held: ReadonlyMap<string, number>): void {
  const known = siblings
    .filter((node) => held.has(node.key))
    .sort((a, b) => (held.get(a.key) ?? 0) - (held.get(b.key) ?? 0))
  const keys = mergeHeldOrder(
    known.map((node) => node.key),
    siblings.map((node) => node.key)
  )
  const rank = new Map(keys.map((key, index) => [key, index]))
  siblings.sort((a, b) => (rank.get(a.key) ?? 0) - (rank.get(b.key) ?? 0))
}

/** Rows top to bottom: principal chats by the newest activity in their tree, delegated ones by when they were last handed work. */
export function buildThreadTree<T>(
  inputs: readonly ThreadTreeInput<T>[],
  parents: ThreadDelegations['parents'],
  {
    filter,
    isCollapsed,
    isFound = () => true,
    kept,
    held
  }: {
    filter: ThreadTreeFilter
    isCollapsed: (key: string) => boolean
    /** Whether a search finds this row by itself. */
    isFound?: (key: string) => boolean
    /** The chat being read, which stays under the unread filter once read. */
    kept?: string
    /** Every key in the order to keep, instead of sorting again. */
    held?: readonly string[]
  }
): {
  open: ThreadTreeRow<T>[]
  done: ThreadTreeRow<T>[]
  matches: number
  /** Unread chats in both lists, whatever the filter or search hides; the second only in Done. */
  unread: number
  unreadDone: number
  /** Results under Done, folded away or not. */
  matchesDone: number
  /** Every key, top to bottom, to pass back as `held`. */
  order: string[]
} {
  const nodes = link(inputs, parents)
  const roots = nodes.filter((node) => !node.parent)
  const listed = new Set<Node<T>>()
  const place = (node: Node<T>): void => {
    node.children.forEach(place)
    if (!node.closed && (!node.onlyParent || node.children.some((child) => listed.has(child)))) {
      listed.add(node)
    }
  }
  roots.forEach(place)
  roots.forEach((root) => settle(root, listed))
  roots.sort((a, b) => b.latest - a.latest)
  const order: string[] = []
  const ranks = held && new Map(held.map((key, index) => [key, index]))
  const arrange = (siblings: Node<T>[]): void => {
    if (ranks) {
      hold(siblings, ranks)
    }
    for (const node of siblings) {
      order.push(node.key)
      arrange(node.children)
    }
  }
  arrange(roots)
  const placeOf = new Map(order.map((key, index) => [key, index]))

  const shown = new Set<Node<T>>()
  const matched = new Set<Node<T>>()
  const reveal = (node: Node<T>): void => {
    node.children.forEach(reveal)
    const list = listed.has(node)
    const fits =
      filter === 'all' ||
      (filter === 'unread' ? node.unread || node.key === kept : node.shownState === filter)
    if (fits && isFound(node.key)) {
      matched.add(node)
    }
    if (
      matched.has(node) ||
      node.children.some((child) => shown.has(child) && listed.has(child) === list)
    ) {
      shown.add(node)
    }
  }
  roots.forEach(reveal)

  const rowsOf = (open: boolean) => {
    const rows: ThreadTreeRow<T>[] = []
    const tops: Node<T>[] = []
    const inList = (node: Node<T>) => listed.has(node) === open && shown.has(node)
    const unreadUnder = (node: Node<T>): number =>
      node.children
        .filter((child) => listed.has(child) === open)
        .reduce((sum, child) => sum + Number(child.unread === true) + unreadUnder(child), 0)
    const walk = (node: Node<T>, guides: readonly ThreadTreeGuide[]) => {
      const children = node.children.filter(inList)
      const collapsed = children.length > 0 && isCollapsed(node.key)
      rows.push({
        key: node.key,
        item: node.item,
        state: node.shownState,
        depth: guides.length,
        guides,
        leads: collapsed ? undefined : children[0]?.shownState,
        hasChildren: children.length > 0,
        openBelow: node.openBelow,
        collapsed,
        counts: node.counts,
        needsYouBelow: (node.counts.attention ?? 0) > 0,
        unread: node.unread === true,
        unreadHidden: collapsed ? unreadUnder(node) : 0,
        startsGroup: guides.length === 0 && rows.length > 0,
        matched: matched.has(node)
      })
      if (collapsed) {
        return
      }
      const passing = guides.map((guide) => (guide?.below ? { below: guide.below } : null))
      children.forEach((child, index) =>
        walk(child, [
          ...passing,
          { elbow: child.shownState, below: children[index + 1]?.shownState }
        ])
      )
    }
    // A chat whose parent is in the other list starts its own tree here.
    for (const node of nodes) {
      if (inList(node) && !(node.parent && listed.has(node.parent) === open)) {
        tops.push(node)
      }
    }
    tops.sort((a, b) => (placeOf.get(a.key) ?? 0) - (placeOf.get(b.key) ?? 0))
    tops.forEach((node) => walk(node, []))
    return rows
  }
  const unread = nodes.filter((node) => node.unread)
  return {
    open: rowsOf(true),
    done: rowsOf(false),
    matches: matched.size,
    unread: unread.length,
    unreadDone: unread.filter((node) => !listed.has(node)).length,
    matchesDone: [...matched].filter((node) => !listed.has(node)).length,
    order
  }
}
