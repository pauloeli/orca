import type { ThreadDelegations } from '../../../../../shared/threads/chat-delegation'
import type { ThreadTreeState } from './thread-tree-state'

export type ThreadTreeFilter = 'all' | 'running' | 'attention' | 'failed'

export type ThreadTreeInput<T> = {
  key: string
  /** What delegations name this row by: its chats' session ids, or its terminal's pane key. */
  ids: readonly string[]
  state: ThreadTreeState
  /** Belongs under Done, unless something below it is still listed. */
  closed: boolean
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
  collapsed: boolean
  /** States of every chat below, whatever the filter hides. */
  counts: ThreadTreeCounts
  /** A chat below waits on the user. */
  needsYouBelow: boolean
  /** Starts a group: a rule separates it from the one above. */
  startsGroup: boolean
}

type Node<T> = ThreadTreeInput<T> & {
  parent?: Node<T>
  delegatedAt: number
  children: Node<T>[]
  shownState: ThreadTreeState
  counts: ThreadTreeCounts
  latest: number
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
    latest: input.at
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

function settle<T>(node: Node<T>): void {
  for (const child of node.children) {
    settle(child)
    node.latest = Math.max(node.latest, child.latest)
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

function matches(state: ThreadTreeState, filter: ThreadTreeFilter) {
  return filter === 'all' || state === filter
}

/** Rows top to bottom: principal chats by the newest activity in their tree, delegated ones by when they were last handed work. */
export function buildThreadTree<T>(
  inputs: readonly ThreadTreeInput<T>[],
  parents: ThreadDelegations['parents'],
  { filter, isCollapsed }: { filter: ThreadTreeFilter; isCollapsed: (key: string) => boolean }
): { open: ThreadTreeRow<T>[]; done: ThreadTreeRow<T>[] } {
  const nodes = link(inputs, parents)
  const roots = nodes.filter((node) => !node.parent)
  roots.forEach(settle)
  roots.sort((a, b) => b.latest - a.latest)

  const listed = new Set<Node<T>>()
  const shown = new Set<Node<T>>()
  const place = (node: Node<T>): void => {
    node.children.forEach(place)
    if (!node.closed || node.children.some((child) => listed.has(child))) {
      listed.add(node)
    }
  }
  roots.forEach(place)
  const reveal = (node: Node<T>): void => {
    node.children.forEach(reveal)
    const list = listed.has(node)
    if (
      matches(node.shownState, filter) ||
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
        collapsed,
        counts: node.counts,
        needsYouBelow: (node.counts.attention ?? 0) > 0,
        startsGroup: guides.length === 0 && rows.length > 0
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
    // A closed chat whose parent stays in the other list starts its own tree here.
    for (const node of nodes) {
      if (inList(node) && !(node.parent && listed.has(node.parent) === open)) {
        tops.push(node)
      }
    }
    tops.sort((a, b) => b.latest - a.latest)
    tops.forEach((node) => walk(node, []))
    return rows
  }
  return { open: rowsOf(true), done: rowsOf(false) }
}
