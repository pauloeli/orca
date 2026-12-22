import { findIndexedRepoOwnerForHost } from '@/lib/workspace/ownership/repo-owner-index'
import { chatPaneKeySessionId } from '../../../../../shared/agent-session/view/chat-pane-address'
import type { AgentStatusEntry } from '../../../../../shared/agent-status/contracts/agent-status-types'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../../shared/worktree/types'
import type { AdditionalThread } from './additional-thread'
import type { SidebarThread } from './thread-record'
import {
  isPendingThread,
  threadOwnState,
  threadPrompt,
  threadTurn,
  type ProviderSession,
  type ThreadTreeState,
  type ThreadTurn
} from './thread-tree-state'

/** A bot or delegated chat as it was last listed, kept after its tab and its live status are gone. */
export type RememberedThread = {
  key: string
  workspace: string
  paneKey: string
  tabId: string
  agent: string
  title: string
  at: number
  state: ThreadTreeState
  turn: ThreadTurn
  /** The user's newest message; one sent mid-turn changes only this. */
  prompt?: string
  additional: AdditionalThread
  /** A terminal agent's conversation, so its transcript is found once its pane is gone. */
  session?: ProviderSession
  /** Its answer was not read yet: Orca drops a chat's own read mark along with its tab or workspace. */
  unread?: boolean
}

export type AdditionalRow = SidebarThread & { additional: AdditionalThread }
export const isAdditionalRow = (thread: SidebarThread): thread is AdditionalRow =>
  thread.additional !== undefined

/** What its tab shows, and a user's close names: a group's room, a chat, or a terminal tab. */
export const threadContent = ({
  additional,
  paneKey,
  tabId
}: Pick<RememberedThread, 'additional' | 'paneKey' | 'tabId'>) =>
  additional.roomId ?? chatPaneKeySessionId(paneKey) ?? tabId

export function threadProviderSession(thread: SidebarThread): ProviderSession | undefined {
  const entry = thread.currentAgentEntry ?? thread.paneEntry ?? thread.latestEvent?.entry
  const live = entry?.providerSession
  return live ? { id: live.id, ...(live.cwd ? { cwd: live.cwd } : {}) } : thread.remembered?.session
}

/** What to keep of a listed row; null when nothing changed since `previous`. */
export function rememberThread(
  thread: AdditionalRow,
  previous: RememberedThread | undefined,
  isUnread: boolean
): RememberedThread | null {
  // A restart lists open chats again before any status arrives; the last known one still holds.
  const endedUnseen =
    thread.remembered &&
    settledState(thread.remembered.state) !== 'neutral' &&
    thread.latestTimestamp > (previous?.at ?? 0)
  const known =
    previous && !endedUnseen && (thread.remembered || isPendingThread(thread))
      ? previous
      : undefined
  const prompt = threadPrompt(thread) ?? previous?.prompt
  const session = chatPaneKeySessionId(thread.paneKey)
    ? undefined
    : (threadProviderSession(thread) ?? previous?.session)
  const at = known?.at ?? thread.latestTimestamp
  // Losing the tab loses the read mark too; only a newer answer makes a read chat news again.
  const unread =
    isUnread && !(previous && !previous.unread && previous.at >= at && !thread.additional.open)
  const next: RememberedThread = {
    key: thread.additional.key,
    workspace: thread.worktree.id,
    paneKey: thread.paneKey,
    tabId: thread.tab.id,
    agent: thread.agentType,
    title: thread.paneTitle,
    at,
    state: known?.state ?? threadOwnState(thread),
    turn: known?.turn ?? threadTurn(thread),
    additional: { ...thread.additional, open: false },
    ...(prompt && { prompt }),
    ...(session && { session }),
    ...(unread && { unread })
  }
  return previous && JSON.stringify(previous) === JSON.stringify(next) ? null : next
}

/** Its last state once nothing live reports it: a turn cut off with its tab has no known outcome. */
const settledState = (state: ThreadTreeState): ThreadTreeState =>
  state === 'done' || state === 'failed' ? state : 'neutral'

const toldFrom = ({
  state,
  turn,
  session,
  unread
}: Pick<RememberedThread, 'state' | 'turn' | 'session' | 'unread'>) => ({
  state: settledState(state),
  turn,
  session,
  unread
})

/** A live row that says nothing yet, told with what was last known of it. */
export function withRememberedState(
  thread: AdditionalRow,
  saved: RememberedThread | undefined
): AdditionalRow {
  return saved && isPendingThread(thread)
    ? {
        ...thread,
        latestTimestamp: saved.at || thread.latestTimestamp,
        remembered: toldFrom(saved)
      }
    : thread
}

/**
 * A bot's chat with no tab, once the turn it was last seen in is over. Orca still keeps how it ended,
 * but lists no such chat itself, so nothing else would tell the user that it answered or failed.
 */
export function withUnseenEnd(
  saved: RememberedThread,
  entry: AgentStatusEntry | undefined,
  worktree: Worktree,
  repos: readonly Repo[]
): RememberedThread {
  if (entry?.state !== 'done' || entry.sessionBoundary) {
    return saved
  }
  const { remembered: _, ...row } = tablessThread(saved, worktree, repos)
  const ended: SidebarThread = { ...row, paneEntry: entry }
  const state = threadOwnState(ended)
  const at = entry.stateStartedAt
  const known = saved.state === 'done' || saved.state === 'failed' ? saved.at : saved.turn.startedAt
  if ((state !== 'done' && state !== 'failed') || at <= (known ?? 0)) {
    return saved
  }
  return { ...saved, at, state, turn: threadTurn(ended), unread: true }
}

/** A row with no pane, no live status and no history record of its own. */
export function tablessThread(
  row: Omit<RememberedThread, 'key' | 'workspace'>,
  worktree: Worktree,
  repos: readonly Repo[]
): AdditionalRow {
  return {
    paneKey: row.paneKey,
    paneTitle: row.title,
    worktree,
    repo: findIndexedRepoOwnerForHost(repos, worktree.repoId, row.additional.host),
    agentType: row.agent,
    latestTimestamp: row.at,
    tab: {
      id: row.tabId,
      worktreeId: worktree.id,
      createdAt: row.at,
      ptyId: null,
      title: row.title,
      customTitle: null,
      color: null,
      sortOrder: 0
    },
    unread: false,
    events: [],
    latestEvent: null,
    currentAgentEntry: null,
    currentAgentState: null,
    responsePreview: '',
    additional: row.additional,
    remembered: toldFrom(row)
  }
}
