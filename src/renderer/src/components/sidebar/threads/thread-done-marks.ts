// Which bot and delegated chats the user is done with. Only the user puts one under Done; it comes back
// when they reopen it, write in it, or another chat hands it work.
import { chatPaneKeySessionId } from '../../../../../shared/agent-session/view/chat-pane-address'
import type { ThreadDelegations } from '../../../../../shared/threads/chat-delegation'
import { threadContent, type AdditionalRow, type RememberedThread } from './remembered-thread'
import { delegationIds } from './thread-delegation-rows'
import type { ThreadTreeMemoryStore } from './thread-tree-memory'
import { threadPrompt, threadTurn } from './thread-tree-state'

const contentOf = (row: AdditionalRow) => threadContent({ ...row, tabId: row.tab.id })

/**
 * What names this row when the user marks it done. A terminal tab can hold several agents, so there
 * the mark is the pane's; closing the tab marks all of them.
 */
const doneMark = ({ additional, paneKey }: AdditionalRow) =>
  additional.roomId ?? chatPaneKeySessionId(paneKey) ?? paneKey

type Closes = ReadonlyMap<string, number>
type Parents = ThreadDelegations['parents']

/** When the user closed its tab or marked it done. */
function markedDoneAt(row: AdditionalRow, closes: Closes): number | undefined {
  const at = Math.max(closes.get(contentOf(row)) ?? 0, closes.get(doneMark(row)) ?? 0)
  return at || undefined
}

/** Whether the user wrote in this chat, or another handed it work, after `at`. */
function isAskedAgain(row: AdditionalRow, at: number, parents: Parents): boolean {
  const { startedAt = 0, unasked } = threadTurn(row)
  return (
    (!unasked && startedAt > at) || delegationIds(row).some((id) => (parents[id]?.at ?? 0) > at)
  )
}

export function isMarkedDone(row: AdditionalRow, closes: Closes, parents: Parents): boolean {
  const at = markedDoneAt(row, closes)
  return at !== undefined && !isAskedAgain(row, at, parents)
}

/** A message sent mid-turn joins that turn, so no date tells it. */
function hasNewPrompt(row: AdditionalRow, last: RememberedThread | undefined): boolean {
  const prompt = threadPrompt(row)
  return prompt !== undefined && last?.prompt !== undefined && prompt !== last.prompt
}

/** The marks of rows asked again: dropped for good, so a later turn nobody asked for changes nothing. */
export const outdatedDoneMarks = (
  rows: readonly AdditionalRow[],
  closes: Closes,
  parents: Parents,
  /** The rows as last seen. */
  last: ReadonlyMap<string, RememberedThread>
): string[] =>
  rows.flatMap((row) => {
    const at = markedDoneAt(row, closes)
    return at !== undefined &&
      (isAskedAgain(row, at, parents) || hasNewPrompt(row, last.get(row.additional.key)))
      ? [contentOf(row), doneMark(row)]
      : []
  })

export function setThreadDone(
  memory: ThreadTreeMemoryStore,
  row: AdditionalRow,
  done: boolean,
  rows: readonly AdditionalRow[]
): void {
  const mark = doneMark(row)
  if (done) {
    memory.close(mark)
    return
  }
  const content = contentOf(row)
  const closedAt = memory.getSnapshot().closes.get(content)
  // Closing a terminal tab marked every agent in it; only this one comes back.
  if (closedAt !== undefined && content !== mark) {
    rows
      .filter(
        (other) => other.additional.key !== row.additional.key && contentOf(other) === content
      )
      .forEach((other) => memory.close(doneMark(other), closedAt))
  }
  memory.reopen([content, mark])
}
