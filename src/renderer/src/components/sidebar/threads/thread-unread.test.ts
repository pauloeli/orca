import { describe, expect, it } from 'vitest'
import {
  rememberThread,
  tablessThread,
  withUnseenEnd,
  type AdditionalRow
} from './remembered-thread'
import { isThreadUnread, type ThreadReads } from './thread-unread'

const reads = (fields: Partial<ThreadReads> = {}): ThreadReads => ({
  acknowledgedAgentsByPaneKey: {},
  manuallyUnreadTurnsByPaneKey: {},
  since: 100,
  ...fields
})

/** Only what telling read from unread looks at. */
function row(
  events: { state: string; timestamp: number; unread: boolean }[],
  fields: Record<string, unknown> = {}
): AdditionalRow {
  const at = events.at(-1)?.timestamp ?? 0
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a partial row holding every field these functions read.
  return {
    paneKey: 'pane',
    paneTitle: 'Chat',
    agentType: 'claude',
    worktree: { id: 'w' },
    tab: { id: 't' },
    latestTimestamp: at,
    latestEvent: { entry: { state: 'done', prompt: '', stateStartedAt: at } },
    events: events.map((event) => ({ ...event, entry: { paneKey: 'pane' } })),
    additional: { key: 'k', open: false, paneKeys: ['pane'] },
    ...fields
  } as unknown as AdditionalRow
}
const answer = (timestamp: number, unread = true) => ({ state: 'done', timestamp, unread })

describe('isThreadUnread', () => {
  it('counts an answer, never the turn still running', () => {
    expect(isThreadUnread(row([answer(200)]), reads())).toBe(true)
    expect(isThreadUnread(row([answer(200, false)]), reads())).toBe(false)
    const running = { state: 'working', timestamp: 300, unread: true }
    expect(isThreadUnread(row([answer(200, false), running]), reads())).toBe(false)
    expect(isThreadUnread(row([answer(200), running]), reads())).toBe(true)
  })

  it('leaves out what stopped before the list knew unread, unless the user marked it', () => {
    expect(isThreadUnread(row([answer(50)]), reads())).toBe(false)
    const marked = reads({ manuallyUnreadTurnsByPaneKey: { pane: 50 } })
    expect(isThreadUnread(row([answer(50)]), marked)).toBe(true)
  })
})

describe('an unread chat after its tab is gone', () => {
  const told = (unread: boolean | undefined) =>
    row([], { latestTimestamp: 200, remembered: { state: 'done', turn: {}, unread } })

  it('stays unread until it is read', () => {
    expect(rememberThread(row([answer(200)]), undefined, true)).toMatchObject({ unread: true })
    expect(isThreadUnread(told(true), reads())).toBe(true)
    const read = reads({ acknowledgedAgentsByPaneKey: { pane: 201 } })
    expect(isThreadUnread(told(true), read)).toBe(false)
    expect(isThreadUnread(told(undefined), reads())).toBe(false)
  })

  it('does not turn a read chat unread when Orca drops its read mark with the tab', () => {
    const read = rememberThread(row([answer(200, false)]), undefined, false) ?? undefined
    expect(read?.unread).toBeUndefined()
    expect(rememberThread(row([answer(200)]), read, true)).toBeNull()
    expect(rememberThread(row([answer(300)]), read, true)).toMatchObject({ unread: true, at: 300 })
  })

  it('tells how a turn ended when its tab was closed while it ran, and only once', () => {
    type Args = Parameters<typeof withUnseenEnd>
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a partial record holding every field the function reads.
    const running = { at: 150, state: 'running', turn: { startedAt: 150 } } as Args[0]
    const entry = (outcome: string, stateStartedAt = 200) =>
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a partial entry holding every field the function reads.
      ({
        state: 'done',
        prompt: '',
        stateStartedAt,
        updatedAt: stateStartedAt,
        stateHistory: [],
        mainAgent: { state: 'done', outcome, stateStartedAt }
      }) as unknown as Args[1]
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only its id is read.
    const worktree = { id: 'w', repoId: 'r' } as Args[2]
    const row = { ...running, key: 'k', additional: { ...told(undefined).additional } }
    const answered = withUnseenEnd(row, entry('success'), worktree, [])
    expect(answered).toMatchObject({ state: 'done', at: 200, unread: true })
    const failed = withUnseenEnd(row, entry('failure'), worktree, [])
    expect(failed.state).toBe('failed')
    // Kept as told, so a restart still lists it as unread news.
    const listed = tablessThread({ ...failed, paneKey: 'pane' }, worktree, [])
    expect(rememberThread(listed, row, true)).toMatchObject({
      state: 'failed',
      at: 200,
      unread: true
    })
    const read = { ...answered, unread: false }
    expect(withUnseenEnd(read, entry('success'), worktree, [])).toBe(read)
    expect(withUnseenEnd(row, entry('success', 100), worktree, [])).toBe(row)
    expect(withUnseenEnd(row, undefined, worktree, [])).toBe(row)
  })
})
