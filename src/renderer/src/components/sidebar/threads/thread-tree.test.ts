import { describe, expect, it } from 'vitest'
import type { ChatDelegationParent } from '../../../../../shared/threads/chat-delegation'
import { buildThreadTree, type ThreadTreeFilter, type ThreadTreeInput } from './thread-tree'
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
  { filter = 'all', folded = [] }: { filter?: ThreadTreeFilter; folded?: string[] } = {}
) {
  return buildThreadTree(inputs, parents, { filter, isCollapsed: (key) => folded.includes(key) })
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

  it('moves a closed chat to Done only once nothing below it is still listed', () => {
    const closed = (keys: string[]) =>
      family.map((input) => ({ ...input, closed: keys.includes(input.key) }))
    const one = build(closed(['test', 'main']), links)
    expect(outline(one.open)).toEqual(['main', '-impl', '--review', 'other'])
    expect(outline(one.done)).toEqual(['test'])
    const all = build(closed(['test', 'main', 'impl', 'review']), links)
    expect(outline(all.open)).toEqual(['other'])
    expect(outline(all.done)).toEqual(['main', '-impl', '--review', '-test'])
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
