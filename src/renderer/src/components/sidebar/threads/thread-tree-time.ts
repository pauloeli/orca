import { formatUiNarrowRelativeTime, getUiRelativeTimeFormatter } from '@/i18n/relative-time-format'
import type { ThreadTreeState, ThreadTurn } from './thread-tree-state'

function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  if (minutes === 0) {
    return `${seconds}s`
  }
  return minutes < 60
    ? `${minutes}m ${seconds % 60}s`
    : `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

function formatAgo(at: number, now: number, locale: string): string {
  const minutes = Math.floor((now - at) / 60_000)
  if (minutes < 1) {
    return getUiRelativeTimeFormatter(locale).format(0, 'second')
  }
  const hours = Math.floor(minutes / 60)
  const text =
    hours < 1
      ? formatUiNarrowRelativeTime(-minutes, 'minute', locale)
      : hours < 24
        ? formatUiNarrowRelativeTime(-hours, 'hour', locale)
        : formatUiNarrowRelativeTime(-Math.floor(hours / 24), 'day', locale)
  // Some locales end the unit's abbreviation with a period.
  return text.replace(/\.$/, '')
}

/** How long a running or finished turn took; for anything else, how long ago it last moved. */
export function formatThreadTime(
  state: ThreadTreeState,
  { startedAt, endedAt }: ThreadTurn,
  at: number,
  now: number,
  locale: string
): string {
  if (state === 'running' && startedAt) {
    return formatDuration(now - startedAt)
  }
  if (state === 'done' && startedAt && endedAt && endedAt >= startedAt) {
    return formatDuration(endedAt - startedAt)
  }
  return at > 0 ? formatAgo(at, now, locale) : ''
}
