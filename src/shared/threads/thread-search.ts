// Matching for the Threads search: the typed phrase anywhere in a text, whatever its case or accents.
import { foldBotSearchText, type BotSearchRange } from '../bots/bot-sidebar-search'

/** One chat to search, on the host that keeps it. */
export type ThreadSearchChat = {
  key: string
  /** What delegations name this chat by: Orca session ids, or a terminal's pane key. */
  ids: readonly string[]
  source:
    | { kind: 'chat'; sessionId: string }
    | { kind: 'room'; roomId: string }
    | { kind: 'terminal'; agent: string; providerSessionId: string; cwd?: string }
    /** Nothing names where its conversation is saved. */
    | { kind: 'unknown' }
}

export type ThreadSearchMatch = {
  /** From the instruction it was handed. */
  description?: string
  /** From its conversation. */
  content?: string
}

export type ThreadSearchResult = {
  matches: Record<string, ThreadSearchMatch>
  /** Chats whose conversation could not be read, so its text was never searched. */
  unreadable: string[]
}

const EXCERPT_LEAD = 24
const EXCERPT_LENGTH = 160
// Find joins the runs of a drawn message with NUL.
// oxlint-disable-next-line no-control-regex
const GAPS = /[\s\u0000]+/g

const foldWhole = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('ς', 'σ')

/** The query as every text is compared to it; empty when there is nothing to look for. */
export const threadSearchPhrase = (query: string) =>
  foldBotSearchText(query.replace(GAPS, ' ').trim()).folded

/** Every place the phrase appears in `text`, in `text`'s own offsets. */
export function threadSearchRanges(text: string, phrase: string): BotSearchRange[] {
  const { folded, starts, ends } = foldBotSearchText(text)
  const ranges: BotSearchRange[] = []
  if (!phrase) {
    return ranges
  }
  for (
    let at = folded.indexOf(phrase);
    at !== -1;
    at = folded.indexOf(phrase, at + phrase.length)
  ) {
    const last = at + phrase.length
    ranges.push({ start: starts?.[at] ?? at, end: ends?.[last - 1] ?? last })
  }
  return ranges
}

/** One line around the phrase's first appearance, or null when `text` lacks it. */
export function threadSearchExcerpt(text: string, phrase: string): string | null {
  const line = text.replace(GAPS, ' ').trim()
  // Offsets cost a walk over every character, so only a text that matches pays for them.
  if (!phrase || !foldWhole(line).includes(phrase)) {
    return null
  }
  const [found] = threadSearchRanges(line, phrase)
  if (!found) {
    return null
  }
  let from = 0
  if (found.start > EXCERPT_LEAD) {
    const space = line.indexOf(' ', found.start - EXCERPT_LEAD)
    from = space !== -1 && space < found.start ? space + 1 : found.start
  }
  const to = Math.max(found.end, from + EXCERPT_LENGTH)
  const cut = line.slice(from, to).replace(/[\uD800-\uDBFF]$/, '')
  return `${from > 0 ? '…' : ''}${cut}${to < line.length ? '…' : ''}`
}
