import { describe, expect, it } from 'vitest'
import type { AdditionalRow, RememberedThread } from './remembered-thread'
import { isMarkedDone, outdatedDoneMarks, setThreadDone } from './thread-done-marks'
import { createThreadTreeMemory } from './thread-tree-memory'

const MAIL = '──── From: ORCA_SESSION_ID:A (orca_session_id:a) (status) ────'

/** Only what deciding on Done looks at. */
function row(paneKey: string, entry?: Record<string, unknown>, open = true): AdditionalRow {
  const working = entry && { state: 'working', prompt: 'Do it', updatedAt: 0, stateHistory: [] }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a partial row holding every field these functions read.
  return {
    paneKey,
    tab: { id: 'tab' },
    additional: { key: paneKey, host: 'local', open, paneKeys: [paneKey] },
    currentAgentState: entry ? 'working' : null,
    currentAgentEntry: entry ? { ...working, ...entry } : null
  } as unknown as AdditionalRow
}
const marked = (pane: string) => new Map([[pane, 100]])

describe('a chat marked done', () => {
  it('stays done while it runs, is open, or takes a turn nobody asked for', () => {
    const done = (entry?: Record<string, unknown>) =>
      isMarkedDone(row('tab:1', entry), marked('tab:1'), {})
    expect(done()).toBe(true)
    expect(done({ stateStartedAt: 50 })).toBe(true)
    expect(done({ stateStartedAt: 150, prompt: MAIL })).toBe(true)
    expect(done({ stateStartedAt: 150, commandOnly: true })).toBe(true)
    expect(done({ stateStartedAt: 150, mainAgent: { state: 'done', stateStartedAt: 140 } })).toBe(
      true
    )
  })

  it('comes back once the user writes in it or another chat hands it work', () => {
    const asked = row('tab:1', { stateStartedAt: 150 })
    expect(isMarkedDone(asked, marked('tab:1'), {})).toBe(false)
    expect(outdatedDoneMarks([asked], marked('tab:1'), {}, new Map())).toContain('tab:1')
    const by = (at: number) => ({ 'tab:1': { parent: 'p', at, via: 'handoff' as const } })
    expect(isMarkedDone(row('tab:1'), marked('tab:1'), by(90))).toBe(true)
    expect(isMarkedDone(row('tab:1'), marked('tab:1'), by(150))).toBe(false)
  })

  it('comes back on a message sent into the turn that already ran', () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only its prompt is read.
    const last = new Map([['tab:1', { prompt: 'Do it' } as RememberedThread]])
    const outdated = (prompt: string) =>
      outdatedDoneMarks([row('tab:1', { stateStartedAt: 50, prompt })], marked('tab:1'), {}, last)
    expect(outdated('Do it')).toEqual([])
    expect(outdated(MAIL)).toEqual([])
    expect(outdated('This too')).toContain('tab:1')
  })

  it('moves one agent of a split terminal at a time', () => {
    const rows = [row('tab:1'), row('tab:2')]
    const memory = createThreadTreeMemory('test')
    const done = () => rows.map((each) => isMarkedDone(each, memory.getSnapshot().closes, {}))
    setThreadDone(memory, rows[0], true, rows)
    expect(done()).toEqual([true, false])
    setThreadDone(memory, rows[0], false, rows)
    expect(done()).toEqual([false, false])
    memory.close('tab')
    expect(done()).toEqual([true, true])
    setThreadDone(memory, rows[1], false, rows)
    expect(done()).toEqual([true, false])
  })
})
