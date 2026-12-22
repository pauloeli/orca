import { describe, expect, it } from 'vitest'
import type { ChatDelegationParent } from '../../../../../shared/threads/chat-delegation'
import {
  buildThreadTree,
  openThreadsBelow,
  type ThreadTreeFilter,
  type ThreadTreeInput
} from './thread-tree'
import type { ThreadTreeState } from './thread-tree-state'

const node = (
  key: string,
  state: ThreadTreeState,
  at: number,
  fields: Partial<ThreadTreeInput<string>> = {}
): ThreadTreeInput<string> => ({ key, ids: [key], state, closed: false, at, item: key, ...fields })
const by = (parent: string, at: number): ChatDelegationParent => ({ parent, at, via: 'dispatch' })

function build(
  inputs: ThreadTreeInput<string>[],
  parents: Record<string, ChatDelegationParent>,
  {
    filter = 'all',
    folded = [],
    found,
    ...rest
  }: {
    filter?: ThreadTreeFilter
    folded?: string[]
    found?: string[]
    kept?: string
    held?: string[]
  } = {}
) {
  return buildThreadTree(inputs, parents, {
    filter,
    ...rest,
    isCollapsed: (key) => folded.includes(key),
    ...(found && { isFound: (key: string) => found.includes(key) })
  })
}
const outline = (rows: { key: string; depth: number }[]) =>
  rows.map((row) => '-'.repeat(row.depth) + row.key)

const family = [
  node('main', 'done', 1),
  node('impl', 'running', 5),
  node('review', 'attention', 9),
  node('test', 'done', 4),
  node('other', 'failed', 8)
]
const links = { impl: by('main', 3), review: by('impl', 4), test: by('main', 2) }

describe('buildThreadTree', () => {
  it('nests three levels, groups by newest activity and derives what each chat waits for', () => {
    const { open, done } = build(family, links)
    expect(outline(open)).toEqual(['main', '-impl', '--review', '-test', 'other'])
    expect(open.map((row) => row.state)).toEqual([
      'waiting-agent',
      'running',
      'attention',
      'done',
      'failed'
    ])
    expect(open.map((row) => row.needsYouBelow)).toEqual([true, true, false, false, false])
    expect(open[2].guides).toEqual([{ below: 'done' }, { elbow: 'attention', below: undefined }])
    expect(done).toEqual([])
  })

  it('counts everything below a folded chat', () => {
    const { open } = build(family, links, { folded: ['main'] })
    expect(outline(open)).toEqual(['main', 'other'])
    expect(open[0].counts).toEqual({ running: 1, attention: 1, done: 1 })
  })

  it('keeps the chats leading to a match, and nothing else, under a filter', () => {
    expect(outline(build(family, links, { filter: 'attention' }).open)).toEqual([
      'main',
      '-impl',
      '--review'
    ])
    expect(outline(build(family, links, { filter: 'failed' }).open)).toEqual(['other'])
    expect(outline(build(family, links, { filter: 'running' }).open)).toEqual(['main', '-impl'])
  })

  it('lists a chat under Done by its own mark alone, whatever its parent or its chats do', () => {
    const closed = (keys: string[]) =>
      family.map((input) => ({ ...input, closed: keys.includes(input.key) }))
    const one = build(closed(['test', 'main']), links)
    expect(outline(one.open)).toEqual(['impl', '-review', 'other'])
    expect(outline(one.done)).toEqual(['main', '-test'])
    const middle = build(closed(['impl']), links)
    expect(outline(middle.open)).toEqual(['main', '-test', 'review', 'other'])
    expect(outline(middle.done)).toEqual(['impl'])
    expect(middle.open[0]).toMatchObject({ counts: { done: 1 }, needsYouBelow: false })
    const all = build(closed(['test', 'main', 'impl', 'review']), links)
    expect(outline(all.open)).toEqual(['other'])
    expect(outline(all.done)).toEqual(['main', '-impl', '--review', '-test'])
    expect(outline(build(family, links).open).slice(0, 4)).toEqual(outline(all.done))
  })

  it('never brings a chat marked done back as the way to one below it', () => {
    const inputs = family.map((input) => ({ ...input, closed: input.key === 'main' }))
    for (const options of [{ filter: 'attention' as const }, { found: ['review'] }]) {
      const { open, done } = build(inputs, links, options)
      expect(outline(open)).toEqual(['impl', '-review'])
      expect(done).toEqual([])
    }
  })

  it('counts every result under Done, folded or not', () => {
    const inputs = family.map((input) => ({ ...input, closed: input.key !== 'other' }))
    expect(build(inputs, links, { folded: ['main'] })).toMatchObject({ matchesDone: 4 })
    expect(build(inputs, links, { found: ['review', 'other'] })).toMatchObject({ matchesDone: 1 })
  })

  it('lists a chat known only as a parent while a chat below it is', () => {
    const inputs = family.map((input) => ({
      ...input,
      onlyParent: input.key === 'main',
      closed: input.key === 'test' || input.key === 'review'
    }))
    expect(outline(build(inputs, links).open)).toEqual(['main', '-impl', 'other'])
    const none = inputs.map((input) => ({ ...input, closed: input.closed || input.key === 'impl' }))
    expect(outline(build(none, links).open)).toEqual(['other'])
  })

  it('counts only the chats a search finds, and keeps their parents as the way there', () => {
    const { open, matches } = build(family, links, { found: ['review', 'other'] })
    expect(outline(open)).toEqual(['main', '-impl', '--review', 'other'])
    expect(open.map((row) => row.matched)).toEqual([false, false, true, true])
    expect(matches).toBe(2)
  })

  it('needs a chat to match both the search and the filter', () => {
    const found = ['main', 'review', 'other']
    const attention = build(family, links, { filter: 'attention', found })
    expect(outline(attention.open)).toEqual(['main', '-impl', '--review'])
    expect(attention.matches).toBe(1)
    expect(build(family, links, { filter: 'running', found }).matches).toBe(0)
  })

  it('counts results in Done too', () => {
    const inputs = family.map((input) => ({ ...input, closed: input.key === 'test' }))
    const { open, done, matches } = build(inputs, links, { found: ['test'] })
    expect(outline(open)).toEqual([])
    expect(outline(done)).toEqual(['test'])
    expect(matches).toBe(1)
  })

  it('lists the unread chats with the way to them, and the one being read until it is left', () => {
    const inputs = family.map((input) => ({
      ...input,
      unread: input.key === 'review' || input.key === 'other',
      closed: input.key === 'other'
    }))
    const { open, done, unread, unreadDone, matches } = build(inputs, links, { filter: 'unread' })
    expect(outline(open)).toEqual(['main', '-impl', '--review'])
    expect(open.map((row) => row.unread)).toEqual([false, false, true])
    expect(outline(done)).toEqual(['other'])
    expect([unread, unreadDone, matches]).toEqual([2, 1, 2])
    const read = build(family, links, { filter: 'unread', kept: 'review' })
    expect(outline(read.open)).toEqual(['main', '-impl', '--review'])
    expect(read.unread).toBe(0)
    expect(build(inputs, links, { found: ['test'] }).unread).toBe(2)
  })

  it('tells how many unread chats a folded branch hides', () => {
    const inputs = family.map((input) => ({ ...input, unread: input.key !== 'main' }))
    const shown = (folded: string[]) =>
      build(inputs, links, { folded }).open.map((row) => row.unreadHidden)
    expect(shown(['main'])).toEqual([3, 0])
    expect(shown(['impl'])).toEqual([0, 1, 0, 0])
  })

  it('keeps every row in place while held, and still lets chats in and out', () => {
    const { order } = build(family, links)
    const later = [
      ...family
        .filter((input) => input.key !== 'review')
        .map((input) => (input.key === 'other' ? { ...input, at: 99 } : input)),
      node('new', 'running', 50),
      node('sub', 'running', 50)
    ]
    const moved = { ...links, test: by('main', 60), sub: by('impl', 70) }
    expect(outline(build(later, moved).open)).toEqual([
      'other',
      'main',
      '-test',
      '-impl',
      '--sub',
      'new'
    ])
    expect(outline(build(later, moved, { held: order }).open)).toEqual([
      'main',
      '-impl',
      '--sub',
      '-test',
      'new',
      'other'
    ])
  })

  it('passes a hidden chat’s delegated chats up to the next listed one', () => {
    const { open } = build(
      family.filter((input) => input.key !== 'impl'),
      links
    )
    expect(outline(open)).toEqual(['main', '-review', '-test', 'other'])
  })

  it('lists every row once when two group rows name each other', () => {
    const { open } = build(
      [node('one', 'done', 2, { ids: ['a', 'b'] }), node('two', 'done', 1, { ids: ['c', 'd'] })],
      { c: by('a', 1), b: by('d', 2) }
    )
    expect(open).toHaveLength(2)
  })
})

describe('openThreadsBelow', () => {
  const rows = [
    node('top', 'done', 1),
    node('child', 'running', 2),
    node('closed', 'done', 3, { closed: true }),
    node('grandchild', 'done', 4),
    node('sibling', 'done', 5),
    node('moved', 'done', 6)
  ]
  const parents = {
    child: by('top', 1),
    closed: by('child', 2),
    grandchild: by('closed', 3),
    // Its own parent has no row, so it hangs from the next one up.
    unlisted: by('child', 4),
    sibling: by('unlisted', 5),
    moved: by('elsewhere', 6)
  }
  it('takes every level, through done and unlisted chats, but not a chat handed on', () => {
    expect(openThreadsBelow(rows, parents, 'top').toSorted()).toEqual([
      'child',
      'grandchild',
      'sibling'
    ])
  })
  it('never reaches the parent or siblings of a child', () => {
    expect(openThreadsBelow(rows, parents, 'closed')).toEqual(['grandchild'])
  })
})
