import { describe, expect, it } from 'vitest'
import { replayChatDelegations, type ChatDelegation } from './chat-delegation'

const by = (parent: string, child: string, at: number): ChatDelegation => ({
  parent,
  child,
  at,
  via: 'handoff'
})
const parentsOf = (...delegations: ChatDelegation[]) =>
  Object.fromEntries(
    [...replayChatDelegations(delegations)].map(([child, { parent }]) => [child, parent])
  )

describe('replayChatDelegations', () => {
  it('nests each chat under whoever handed it work last, whatever order they are read in', () => {
    expect(parentsOf(by('b', 'c', 3), by('a', 'c', 1), by('a', 'b', 2))).toEqual({ b: 'a', c: 'b' })
  })

  it('keeps the principal chat on top when work is sent back up to it', () => {
    expect(parentsOf(by('a', 'b', 1), by('b', 'c', 2), by('c', 'a', 3), by('c', 'b', 4))).toEqual({
      b: 'a',
      c: 'b'
    })
  })

  it('ignores a chat that hands work to itself', () => {
    expect(parentsOf(by('a', 'a', 1))).toEqual({})
  })
})
