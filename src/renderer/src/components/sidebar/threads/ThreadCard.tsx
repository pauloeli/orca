import { memo, type ReactNode } from 'react'
import { Check, RotateCcw, ChevronRight } from 'lucide-react'
import { AgentTypeIcon } from '@/components/agent/icons/agent-type-icon'
import { RepoMark } from '@/components/repo/RepoMark'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useThreadDisplay } from './ThreadDisplayMenu'
import { Button } from '@/components/ui/button'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import { formatAgentTypeLabel } from '../../../../../shared/agent-status/presentation/agent-type-label'
import { threadAgentStateLabel } from '../../activity/threads/activity-thread-presentation'
import type { Bot } from '../../../../../shared/bot-types'
import { BotAvatar } from '../../bots/BotAvatar'
import type { SidebarThread as AgentPaneThread } from './thread-record'
import type { ThreadTreeRow } from './thread-tree'
import { isPendingThread, threadTurn, type ThreadTreeState } from './thread-tree-state'
import { formatThreadTime } from './thread-tree-time'
import {
  NeedsYouBelowIcon,
  ThreadStateIcon,
  ThreadTreeCountChips,
  ThreadTreeLines,
  UnreadCount,
  UnreadDot,
  threadIndentPx,
  threadTreeStateLabel
} from './ThreadTreeMarks'
import { ThreadFoundLine, ThreadFoundText } from './ThreadFoundText'
import type { ThreadFound } from './use-thread-search'
import { useBotHostLabel } from '../../bots/use-bot-host-label'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'

export function ThreadDoneButton({
  done,
  label,
  title,
  onClick
}: {
  done: boolean
  label: string
  title: string
  onClick: React.MouseEventHandler<HTMLButtonElement>
}) {
  const Icon = done ? RotateCcw : Check
  return (
    // Not display:none, which would drop focus as Tab leaves the row.
    <span className="absolute -my-0.5 flex opacity-0 group-hover/thread:pointer-events-auto group-hover/thread:static group-hover/thread:opacity-100 group-has-focus-visible/thread:pointer-events-auto group-has-focus-visible/thread:static group-has-focus-visible/thread:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:static pointer-coarse:opacity-100">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost-muted"
            size="icon-xs"
            aria-label={title ? `${label}: ${title}` : label}
            onClick={onClick}
          >
            <Icon className="size-3.5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="right" sideOffset={6}>
          {label}
        </TooltipContent>
      </Tooltip>
    </span>
  )
}

export const ThreadCard = memo(function ThreadCard({
  row,
  bot,
  selected,
  action,
  home = false,
  open,
  toggle,
  found
}: {
  row: ThreadTreeRow<AgentPaneThread>
  /** What a search found in this row. */
  found?: ThreadFound
  /** Whose chat it is; its picture leads the row. */
  bot?: Bot
  selected: boolean
  home?: boolean
  action?: ReactNode
  open: (thread: AgentPaneThread) => void
  toggle: (key: string) => void
}) {
  const t = useTranslate()
  const { item: thread, state, depth, collapsed, hasChildren } = row
  const display = useThreadDisplay()
  const project = thread.repo?.displayName
  const workspace = home
    ? t('threads.home', 'Home')
    : thread.worktree.displayName?.trim() || thread.worktree.branch?.trim()
  const taskTitle =
    thread.paneTitle.trim() || workspace || project || t('threads.untitled', 'New thread')
  const { additional } = thread
  const agent = formatAgentTypeLabel(thread.agentType)
  const host = useBotHostLabel(additional?.host ?? LOCAL_EXECUTION_HOST_ID)
  const source = additional ? [additional.owner ?? agent, host] : []
  const place = additional?.ownsWorkspace ? null : workspace
  const location = [...source, project, place !== project && place].filter(Boolean).join(' · ')
  const badgeRepo = display.projectBadge && !additional && thread.repo
  const showProject = display.projectName || (display.workspaceName && !workspace)
  const subtitle = [
    ...source,
    showProject && project,
    display.workspaceName && !home && (!showProject || place !== project) && place
  ]
    .filter(Boolean)
    .join(' · ')
  const status = threadStatusLabel(thread, state, t)
  // Beside the Done section, "Completed" alone could be read as a thread already moved there.
  const spokenStatus =
    state === 'done' && !thread.saved
      ? row.unread
        ? t('threads.finishedUnread', 'Agent finished · Unread')
        : t('threads.finished', 'Agent finished')
      : [row.unread && t('threads.unread', 'Unread'), status].filter(Boolean).join(', ')
  const kind =
    additional &&
    (additional.origin === 'bot'
      ? t('threads.botConversation', 'Bot conversation')
      : t('threads.delegatedConversation', 'Delegated agent conversation'))
  const needsYouBelow = display.status && !collapsed && row.needsYouBelow
  const showCounts = display.status && collapsed
  const unreadBelow = t('threads.unreadBelow', 'Unread in this branch: {{count}}', {
    count: row.unreadHidden
  })
  const showState =
    display.status && !collapsed && !(state === 'neutral' && isPendingThread(thread) && !additional)
  return (
    <div className={cn(row.startsGroup && 'mt-1 border-t border-worktree-sidebar-border pt-1')}>
      <div
        data-thread-state={state}
        data-thread-depth={depth}
        data-thread-unread={row.unread || undefined}
        className={cn(
          'group/thread worktree-agent-row-hover relative rounded-md text-[13px]',
          selected && 'bg-worktree-sidebar-accent'
        )}
      >
        {/* A sibling of the actions, since buttons cannot nest. */}
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              data-thread-target=""
              aria-current={selected || undefined}
              data-current={selected || undefined}
              aria-label={[
                taskTitle,
                kind,
                agent,
                location,
                spokenStatus,
                row.unreadHidden > 0 && unreadBelow,
                row.needsYouBelow &&
                  t('threads.needsYouBelow', 'A delegated conversation needs you')
              ]
                .filter(Boolean)
                .join(', ')}
              onClick={() => open(thread)}
              className="absolute inset-0 cursor-pointer rounded-md focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-worktree-sidebar-ring"
            />
          </TooltipTrigger>
          <TooltipContent
            side="right"
            align="start"
            sideOffset={14}
            variant="notice-card"
            className="pointer-events-none"
            showArrow={false}
          >
            <div className="space-y-2.5 wrap-anywhere">
              <div className="space-y-1">
                <div className="text-[13px] font-semibold leading-5">{taskTitle}</div>
                {location && (
                  <div className="flex items-center gap-1.5 text-muted-foreground">
                    {thread.repo && <RepoMark repo={thread.repo} />}
                    <span>{location}</span>
                  </div>
                )}
                {kind && <div className="text-muted-foreground">{kind}</div>}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
                <span className="inline-flex items-center gap-1.5">
                  <AgentTypeIcon agentType={thread.agentType} size={14} />
                  {agent}
                </span>
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  {state !== 'neutral' && <ThreadStateIcon state={state} />}
                  {spokenStatus}
                </span>
              </div>
            </div>
          </TooltipContent>
        </Tooltip>
        <ThreadTreeLines row={row} />
        <div
          className="pointer-events-none relative flex items-start gap-1.5 py-1.5 pl-1 pr-2"
          style={{ marginLeft: threadIndentPx(depth) }}
        >
          <span className="flex h-5 w-4 shrink-0 items-center justify-center">
            {hasChildren && (
              <button
                type="button"
                aria-expanded={!collapsed}
                aria-label={
                  collapsed
                    ? t('threads.expandBranch', 'Expand {{title}}', { title: taskTitle })
                    : t('threads.collapseBranch', 'Collapse {{title}}', { title: taskTitle })
                }
                onClick={() => toggle(row.key)}
                className="pointer-events-auto flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-worktree-sidebar-ring"
              >
                <ChevronRight className={cn('size-3.5', !collapsed && 'rotate-90')} />
              </button>
            )}
          </span>
          {badgeRepo && <RepoMark repo={badgeRepo} className="mt-0.5" />}
          {bot ? (
            <BotAvatar bot={bot} className="mt-1 size-7" />
          ) : (
            (display.agentIcon || additional) && (
              <span
                aria-hidden
                className={cn(
                  'flex shrink-0 items-center justify-center',
                  additional ? 'mt-1 size-7 rounded-md bg-foreground/7' : 'h-5'
                )}
              >
                <AgentTypeIcon agentType={thread.agentType} size={additional ? 16 : 14} />
              </span>
            )
          )}
          <div className="min-w-0 flex-1">
            <span className="flex h-5 items-center gap-1.5">
              {row.unread && <UnreadDot />}
              <span
                aria-hidden
                className={cn(
                  'min-w-0 flex-1 truncate text-foreground',
                  row.unread ? 'font-semibold' : 'font-medium'
                )}
              >
                <ThreadFoundText text={taskTitle} phrase={found?.phrase} />
              </span>
              {row.unreadHidden > 0 && <UnreadCount count={row.unreadHidden} label={unreadBelow} />}
              {action}
              {needsYouBelow ? (
                <NeedsYouBelowIcon />
              ) : (
                showState && state === 'done' && <ThreadStateIcon state="done" />
              )}
              {display.timestamp && (
                <ThreadTime thread={thread} state={state} selected={selected} />
              )}
            </span>
            {(subtitle || showCounts || showState) && (
              <span
                aria-hidden
                className="mt-0.5 flex min-h-4 items-center gap-1 text-2xs text-muted-foreground"
              >
                {subtitle && <span className="min-w-0 truncate">{subtitle}</span>}
                {subtitle && (showCounts || showState) && <span>·</span>}
                {showCounts ? (
                  <ThreadTreeCountChips counts={row.counts} />
                ) : (
                  showState && (
                    <span className="flex shrink-0 items-center gap-1">
                      {state !== 'neutral' && <ThreadStateIcon state={state} />}
                      {status}
                    </span>
                  )
                )}
              </span>
            )}
            {found && <ThreadFoundLine found={found} />}
          </div>
        </div>
      </div>
    </div>
  )
})

function threadStatusLabel(
  thread: AgentPaneThread,
  state: ThreadTreeState,
  t: ReturnType<typeof useTranslate>
): string {
  if (thread.saved?.pendingClose) {
    return t('threads.stopUnconfirmed', 'Could not confirm the agent stopped. Retry Delete thread.')
  }
  if (state !== 'neutral') {
    return threadTreeStateLabel(state, t)
  }
  if (thread.saved || (thread.additional && !thread.additional.open)) {
    return t('threads.closed', 'Closed')
  }
  return isPendingThread(thread) ? t('threads.open', 'Open') : threadAgentStateLabel(thread, t)
}

/** Alone in its component, so a running turn's seconds never repaint the row. */
function ThreadTime({
  thread,
  state,
  selected
}: {
  thread: AgentPaneThread
  state: ThreadTreeState
  selected: boolean
}) {
  const locale = useIntlLocale()
  const time = useNowSnapshot(state === 'running' ? 1000 : 30_000, (now) =>
    formatThreadTime(state, threadTurn(thread), thread.latestTimestamp, now, locale)
  )
  return (
    <span
      aria-hidden
      data-thread-time=""
      className={cn(
        'shrink-0 text-2xs tabular-nums',
        selected ? 'text-foreground/80' : 'text-muted-foreground'
      )}
    >
      {time}
    </span>
  )
}

export function DoneHeader({
  expanded,
  count,
  unread,
  fixed = false,
  onToggle
}: {
  expanded: boolean
  count: number
  unread: number
  /** Its rows show whatever the user folded. */
  fixed?: boolean
  onToggle: () => void
}) {
  const t = useTranslate()
  return (
    <button
      type="button"
      data-thread-target=""
      disabled={count === 0 || fixed}
      aria-expanded={expanded}
      onClick={onToggle}
      className="enabled:hover:bg-worktree-sidebar-accent flex h-7 w-full items-center gap-1.5 rounded-md px-3 text-xs font-medium text-muted-foreground enabled:hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-worktree-sidebar-ring"
    >
      {t('threads.done', 'Done')}
      <span className="text-2xs font-normal tabular-nums">{count}</span>
      {unread > 0 && !expanded && (
        <UnreadCount
          count={unread}
          label={t('threads.unreadBelow', 'Unread in this branch: {{count}}', { count: unread })}
        />
      )}
      {count > 0 && !fixed && (
        <ChevronRight className={cn('ml-auto size-3.5 shrink-0', expanded && 'rotate-90')} />
      )}
    </button>
  )
}
