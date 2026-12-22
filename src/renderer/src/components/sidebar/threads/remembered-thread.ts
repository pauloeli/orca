import { findIndexedRepoOwnerForHost } from '@/lib/workspace/ownership/repo-owner-index'
import { chatPaneKeySessionId } from '../../../../../shared/agent-session/view/chat-pane-address'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../../shared/worktree/types'
import type { AdditionalThread, SidebarThread } from './thread-record'
import {
  isPendingThread,
  threadOwnState,
  threadTurn,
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
  additional: AdditionalThread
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

/** What to keep of a listed row; null when nothing changed since `previous`. */
export function rememberThread(
  thread: AdditionalRow,
  previous: RememberedThread | undefined
): RememberedThread | null {
  // A restart lists open chats again before any status arrives; the last known one still holds.
  const known = previous && (thread.remembered || isPendingThread(thread)) ? previous : undefined
  const next: RememberedThread = {
    key: thread.additional.key,
    workspace: thread.worktree.id,
    paneKey: thread.paneKey,
    tabId: thread.tab.id,
    agent: thread.agentType,
    title: thread.paneTitle,
    at: known?.at ?? thread.latestTimestamp,
    state: known?.state ?? threadOwnState(thread),
    turn: known?.turn ?? threadTurn(thread),
    additional: { ...thread.additional, open: false }
  }
  return previous && JSON.stringify(previous) === JSON.stringify(next) ? null : next
}

/** Its last state once nothing live reports it: a turn cut off with its tab has no known outcome. */
const settledState = (state: ThreadTreeState): ThreadTreeState =>
  state === 'done' || state === 'failed' ? state : 'neutral'

/** A live row that says nothing yet, told with what was last known of it. */
export function withRememberedState(
  thread: AdditionalRow,
  saved: RememberedThread | undefined
): AdditionalRow {
  return saved && isPendingThread(thread)
    ? {
        ...thread,
        latestTimestamp: saved.at || thread.latestTimestamp,
        remembered: { state: settledState(saved.state), turn: saved.turn }
      }
    : thread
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
    remembered: { state: settledState(row.state), turn: row.turn }
  }
}
