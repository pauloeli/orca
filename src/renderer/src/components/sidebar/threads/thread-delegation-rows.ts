import {
  chatPaneKey,
  chatPaneKeySessionId
} from '../../../../../shared/agent-session/view/chat-pane-address'
import { isBotGroupMemberSession } from '../../../../../shared/bots/bot-group'
import {
  getWorktreeExecutionHostId,
  LOCAL_EXECUTION_HOST_ID
} from '../../../../../shared/execution-host/execution-host'
import type { DelegatingChat } from '../../../../../shared/threads/chat-delegation'
import type { Worktree } from '../../../../../shared/worktree/types'
import type { ActivityThreadSnapshot } from '../../activity/threads/activity-thread-projection'
import { additionalThreadKey, type AdditionalThreadOptions } from './additional-threads'
import { tablessThread, type AdditionalRow } from './remembered-thread'
import type { SidebarThread } from './thread-record'

type Store = ActivityThreadSnapshot['storeData']

/** What delegations call this row. */
export function delegationIds(thread: SidebarThread): string[] {
  const { additional, saved } = thread
  const host =
    additional?.host ??
    saved?.host ??
    getWorktreeExecutionHostId(thread.worktree, thread.repo ?? undefined)
  if (host !== LOCAL_EXECUTION_HOST_ID) {
    return []
  }
  const panes = additional?.paneKeys ?? [saved?.pane ?? thread.paneKey]
  return panes.map((pane) => chatPaneKeySessionId(pane) ?? pane)
}

/** Bot and delegated chats that handed work to a listed one but were never listed here themselves. */
export function contextRows(
  chats: Record<string, DelegatingChat>,
  listed: ReadonlySet<string>,
  store: Store,
  options: Pick<AdditionalThreadOptions, 'bots' | 'delegated' | 'ownerOf' | 'labels'>,
  isBotWorkspace: (worktree: Worktree) => boolean
): AdditionalRow[] {
  return Object.entries(chats).flatMap(([session, chat]) => {
    const host = LOCAL_EXECUTION_HOST_ID
    const worktree = store.getKnownWorktreeById(chat.workspaceId, host)
    if (
      listed.has(session) ||
      isBotGroupMemberSession(session) ||
      !worktree ||
      worktree.isArchived
    ) {
      return []
    }
    const origin = worktree.orchestrationProvenance
      ? 'delegated'
      : worktree.botOwner || isBotWorkspace(worktree)
        ? 'bot'
        : null
    // The user's own chats come from history; one missing there was deleted.
    if (!origin || !(origin === 'bot' ? options.bots : options.delegated)) {
      return []
    }
    const owner = options.ownerOf(worktree)
    const paneKey = chatPaneKey(session)
    const home = Boolean(owner?.home && owner.bot.chatSessionId === session)
    return [
      tablessThread(
        {
          paneKey,
          tabId: paneKey,
          agent: chat.agent,
          title: home ? options.labels.home : (chat.title ?? options.labels.newThread),
          at: chat.lastActivityAt,
          state: 'neutral',
          turn: {},
          additional: {
            key: additionalThreadKey(host, worktree.id, paneKey),
            origin,
            host,
            owner: owner?.bot.name,
            ownsWorkspace: owner?.home ?? false,
            open: false,
            ...(home && { home }),
            paneKeys: [paneKey]
          }
        },
        worktree,
        store.repos
      )
    ]
  })
}
