import { useAppStore } from '@/store'
import {
  guardPinnedTabClose,
  resolvePinnedTabLabel,
  shouldConfirmPinnedTabClose
} from '@/store/slices/tabs/closing/pinned-tab-close-guard'
import { createWorkspaceTabCloseCommands } from '@/lib/workspace/tabs/close/workspace-tab-close-commands'
import { captureWorkspaceEmptiedReaction } from '@/lib/workspace/tabs/close/workspace-emptied-reaction'
import { getWorktreeExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import { isBotChatTab } from '../../bots/bot-workspace'
import { threadContent } from './remembered-thread'
import type { SidebarThread } from './thread-record'
import { threadOwnState } from './thread-tree-state'
import { terminalTabHasRunningWork } from '@/components/terminal/tab-lifecycle/running-terminal-close-guard'
import { admitStructuredAgentSession } from '@/lib/agent-session/structured-agent-session-busy'
import { structuredAgentSessionTargetForTab } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { getStructuredAgentSessionStatusFeed } from '@/runtime/native-chat/status/structured-agent-session-status-feed'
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

/** Home never closes, and another pane of a split tab is another conversation, so only the row moves. */
function staysOpen(tab: Tab): boolean {
  const state = useAppStore.getState()
  return (
    isBotChatTab(tab, state) ||
    (tab.contentType === 'terminal' &&
      state.terminalLayoutsByTabId[tab.entityId]?.root?.type === 'split')
  )
}

/** What closing the tab would stop: the agent's turn, or only a process left in its terminal. */
async function stoppedWork(thread: SidebarThread, tab: Tab): Promise<'agent' | 'process' | null> {
  if (tab.contentType === 'terminal') {
    if (!(await terminalTabHasRunningWork(tab.entityId))) {
      return null
    }
    const state = threadOwnState(thread)
    return state === 'running' || state === 'attention' ? 'agent' : 'process'
  }
  if (tab.contentType !== 'agent-session') {
    return null
  }
  const target = structuredAgentSessionTargetForTab(useAppStore.getState(), tab)
  if (
    target &&
    getStructuredAgentSessionStatusFeed(target).getSnapshot().get(tab.entityId)?.keepRunningOnClose
  ) {
    return null
  }
  let isBusy = true
  await admitStructuredAgentSession(tab.worktreeId, tab, 'done-check', (busy) => {
    isBusy = busy
  }).catch(() => undefined)
  return isBusy ? 'agent' : null
}

/** Closing one row's tab as part of a set, which asks once for all of them. */
export type ThreadTabClose = {
  /** It stops an agent at work. */
  stopsAgent: boolean
  /** Closing it alone would ask first. */
  asks: boolean
  /** Closes without asking; false when the tab is still there. */
  close: () => boolean
}

const nothingToClose: ThreadTabClose = { stopsAgent: false, asks: false, close: () => true }

export async function prepareThreadTabClose(thread: SidebarThread): Promise<ThreadTabClose> {
  const tab = findThreadTab(thread)
  if (!tab || staysOpen(tab)) {
    return nothingToClose
  }
  const work = await stoppedWork(thread, tab)
  // A bot's or delegated agent goes on under Done.
  if (work === 'agent' && thread.additional) {
    return nothingToClose
  }
  const state = useAppStore.getState()
  const asksForWork = state.settings?.skipCloseTerminalWithRunningProcessConfirm !== true
  return {
    stopsAgent: work === 'agent',
    asks:
      (work !== null && asksForWork) ||
      (tab.isPinned === true && shouldConfirmPinnedTabClose(state)),
    close: () => {
      const { worktreeId } = tab
      const groupTabs = useAppStore.getState().unifiedTabsByWorktree[worktreeId] ?? []
      if (!groupTabs.some((item) => item.id === tab.id)) {
        return true
      }
      const emptied = captureWorkspaceEmptiedReaction(worktreeId)
      let isClosed = false
      createWorkspaceTabCloseCommands({ worktreeId, groupTabs }).closeItem(tab.id, {
        skipRunningProcessConfirm: true,
        skipPinnedConfirm: true,
        whenEmptied: () => {
          isClosed = true
          emptied()
        }
      })
      return isClosed
    }
  }
}

/**
 * Closes the row's tab as its X does, asking first when that would stop a running agent, then calls
 * `closed`. A row with no tab, or whose tab never closes, has nothing to close.
 */
export function closeThreadTab(thread: SidebarThread, closed: () => void): void {
  const tab = findThreadTab(thread)
  if (!tab || staysOpen(tab)) {
    closed()
    return
  }
  if (!thread.additional) {
    closeAsking(tab, closed)
    return
  }
  void stoppedWork(thread, tab).then((work) =>
    work === 'agent' ? closed() : closeAsking(tab, closed)
  )
}

function closeAsking(tab: Tab, closed: () => void): void {
  const state = useAppStore.getState()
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
