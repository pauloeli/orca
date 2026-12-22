import { useAppStore } from '@/store'
import {
  guardPinnedTabClose,
  resolvePinnedTabLabel
} from '@/store/slices/tabs/closing/pinned-tab-close-guard'
import { createWorkspaceTabCloseCommands } from '@/lib/workspace/tabs/close/workspace-tab-close-commands'
import { captureWorkspaceEmptiedReaction } from '@/lib/workspace/tabs/close/workspace-emptied-reaction'
import { getWorktreeExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import { isBotChatTab } from '../../bots/bot-workspace'
import { threadContent } from './remembered-thread'
import type { SidebarThread } from './thread-record'
import { chatPaneKeySessionId } from '../../../../../shared/agent-session/view/chat-pane-address'

function findThreadTab(thread: SidebarThread): Tab | undefined {
  const { additional, paneKey, tab, worktree } = thread
  const host = additional?.host ?? getWorktreeExecutionHostId(worktree, thread.repo ?? undefined)
  const content = additional
    ? threadContent({ additional, paneKey, tabId: tab.id })
    : (chatPaneKeySessionId(paneKey) ?? tab.id)
  return useAppStore
    .getState()
    .unifiedTabsByWorktree[worktree.id]?.find(
      (item) =>
        item.entityId === content && (!item.executionHostId || item.executionHostId === host)
    )
}

/**
 * Closes the row's tab as its X does, asking first when that would stop a running agent, then calls
 * `closed`. A row with no tab, or whose tab never closes, has nothing to close.
 */
export function closeThreadTab(thread: SidebarThread, closed: () => void): void {
  const tab = findThreadTab(thread)
  const state = useAppStore.getState()
  if (!tab || isBotChatTab(tab, state)) {
    closed()
    return
  }
  // Another pane of this tab is another conversation, so only this row moves.
  const panes = state.terminalLayoutsByTabId[tab.entityId]?.root
  if (tab.contentType === 'terminal' && panes?.type === 'split') {
    closed()
    return
  }
  const { worktreeId } = tab
  const emptied = captureWorkspaceEmptiedReaction(worktreeId)
  const close = () =>
    createWorkspaceTabCloseCommands({
      worktreeId,
      groupTabs: useAppStore.getState().unifiedTabsByWorktree[worktreeId] ?? []
    }).closeItem(tab.id, {
      confirmListedThread: true,
      whenEmptied: () => {
        emptied()
        closed()
      }
    })
  // A terminal's own close already asks about its pin.
  if (tab.contentType === 'terminal') {
    close()
  } else {
    guardPinnedTabClose({
      isPinned: tab.isPinned === true,
      tabLabel: resolvePinnedTabLabel(state, worktreeId, tab.id),
      onClose: close
    })
  }
}
