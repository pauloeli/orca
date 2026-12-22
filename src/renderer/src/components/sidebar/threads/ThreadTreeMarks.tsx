import {
  CircleCheck,
  CirclePause,
  CircleX,
  Hand,
  TriangleAlert,
  type LucideIcon
} from 'lucide-react'
import { AgentWorkingSpinner } from '@/components/agent/status/AgentWorkingSpinner'
import type { Translate } from '@/i18n/use-translate'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { ThreadTreeCounts, ThreadTreeGuide, ThreadTreeRow } from './thread-tree'
import type { ThreadTreeState } from './thread-tree-state'

type MarkedState = Exclude<ThreadTreeState, 'neutral'>

const TEXT: Record<MarkedState, string> = {
  running: 'text-blue-600 dark:text-blue-400',
  attention: 'text-agent-question',
  'waiting-agent': 'text-violet-600 dark:text-violet-400',
  failed: 'text-destructive',
  done: 'text-status-success'
}
const CHIP: Record<MarkedState, string> = {
  running: 'bg-blue-500/15',
  attention: 'bg-agent-question/15',
  'waiting-agent': 'bg-violet-500/15',
  failed: 'bg-destructive/15',
  done: 'bg-status-success/15'
}
const LINE: Record<ThreadTreeState, string> = {
  running: 'border-blue-600 dark:border-blue-400',
  attention: 'border-agent-question',
  'waiting-agent': 'border-violet-600 dark:border-violet-400',
  failed: 'border-destructive',
  done: 'border-muted-foreground/50',
  neutral: 'border-muted-foreground/50'
}
const ICON: Record<Exclude<MarkedState, 'running'>, LucideIcon> = {
  attention: Hand,
  'waiting-agent': CirclePause,
  failed: CircleX,
  done: CircleCheck
}
const COUNTED: readonly MarkedState[] = ['running', 'attention', 'failed', 'waiting-agent', 'done']

export function threadTreeStateLabel(state: MarkedState, t: Translate): string {
  switch (state) {
    case 'running':
      return t('threads.stateRunning', 'Running')
    case 'attention':
      return t('threads.stateAttention', 'Needs approval')
    case 'waiting-agent':
      return t('threads.stateWaitingAgent', 'Waiting for agent')
    case 'failed':
      return t('threads.stateFailed', 'Failed')
    case 'done':
      return t('threads.stateDone', 'Completed')
  }
}

export function ThreadStateIcon({ state, className }: { state: MarkedState; className?: string }) {
  if (state === 'running') {
    return (
      <AgentWorkingSpinner
        size={12}
        className={cn(
          'border-blue-500/25 border-t-blue-600 motion-reduce:border-blue-600 dark:border-t-blue-400 dark:motion-reduce:border-blue-400',
          className
        )}
      />
    )
  }
  const Icon = ICON[state]
  return <Icon aria-hidden className={cn('size-3.5 shrink-0', TEXT[state], className)} />
}

/** An answer the user has not seen. */
export function UnreadDot() {
  return <span aria-hidden className="size-2 shrink-0 rounded-full bg-unread" />
}

export function UnreadCount({ count, label }: { count: number; label?: string }) {
  return (
    <span
      title={label}
      data-thread-unread-count={count}
      className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-unread px-1 text-2xs font-semibold text-white tabular-nums dark:text-background"
    >
      {count > 99 ? '99+' : count}
    </span>
  )
}

/** A chat below this one waits on the user. */
export function NeedsYouBelowIcon() {
  return <TriangleAlert aria-hidden className="size-3.5 shrink-0 text-agent-question" />
}

/** What a folded branch hides, by state. */
export function ThreadTreeCountChips({ counts }: { counts: ThreadTreeCounts }) {
  const t = useTranslate()
  return (
    <span className="flex min-w-0 flex-wrap gap-1">
      {COUNTED.filter((state) => counts[state]).map((state) => (
        <span
          key={state}
          title={threadTreeStateLabel(state, t)}
          data-thread-count={state}
          className={cn(
            'inline-flex h-4 items-center gap-1 rounded-full px-1.5 text-2xs font-medium tabular-nums',
            TEXT[state],
            CHIP[state]
          )}
        >
          {state === 'attention' ? (
            <TriangleAlert aria-hidden className="size-3" />
          ) : (
            <ThreadStateIcon
              state={state}
              className={state === 'running' ? 'size-2.5' : 'size-3'}
            />
          )}
          {counts[state]}
        </span>
      ))}
    </span>
  )
}

const INDENT_PX = 18
const FIRST_COLUMN_PX = 12
/** Deeper chats share the last column, so a title keeps its room in a narrow sidebar. */
const MAX_INDENTS = 6
const ELBOW_Y_PX = 17

const column = (depth: number) => Math.min(depth, MAX_INDENTS) * INDENT_PX
export const threadIndentPx = column

/** The lines from each ancestor to the chats it handed work to. */
export function ThreadTreeLines({
  row: { guides, leads, hasChildren, depth }
}: {
  row: ThreadTreeRow<unknown>
}) {
  const line = (guide: ThreadTreeGuide, level: number) => {
    const left = FIRST_COLUMN_PX + column(level)
    if (!guide || level >= MAX_INDENTS) {
      return null
    }
    return (
      <span key={level}>
        {guide.below && (
          <span
            className={cn('absolute inset-y-0 border-l-[1.5px]', LINE[guide.below])}
            style={{ left }}
          />
        )}
        {guide.elbow && (
          <span
            data-thread-line={guide.elbow}
            className={cn(
              'absolute top-0 rounded-bl-md border-b-[1.5px] border-l-[1.5px]',
              LINE[guide.elbow]
            )}
            style={{ left, height: ELBOW_Y_PX, width: hasChildren ? 9 : INDENT_PX + 4 }}
          />
        )}
      </span>
    )
  }
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      {guides.map(line)}
      {leads && depth < MAX_INDENTS && (
        <span
          className={cn('absolute bottom-0 border-l-[1.5px]', LINE[leads])}
          style={{ left: FIRST_COLUMN_PX + column(depth), top: ELBOW_Y_PX + 9 }}
        />
      )}
    </span>
  )
}
