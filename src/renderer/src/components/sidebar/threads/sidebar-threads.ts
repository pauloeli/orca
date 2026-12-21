import type { AgentPaneThread } from '../../activity/threads/activity-thread-types'
import type { SidebarThread } from './thread-record'
import { classifyThread } from './thread-origin'
import type { ClassifiedThread } from './additional-threads'
import { getTerminalTabOwners } from '@/store/terminals/ownership/terminal-tab-owner-index'
import { parseAgentStatusPaneIdentity } from '../../../../../shared/agent-status/identity/agent-status-worktree-attribution'
import type { Worktree } from '../../../../../shared/worktree/types'
import { structuredTabPaneKey } from '@/components/native-chat/session/status/structured-agent-session-tabs'
import type { StructuredChatTabNames } from '@/runtime/native-chat/naming/structured-chat-tab-name'
import { findIndexedRepoOwnerForHost } from '@/lib/workspace/ownership/repo-owner-index'
import { paneTitleForEntry } from '../../activity/threads/activity-thread-presentation'
import type { ActivityThreadSnapshot } from '../../activity/threads/activity-thread-projection'
import { terminalTabFromAgentSessionTab } from '../../activity/events/activity-event-builder-context'
import type { TerminalTab } from '../../../../../shared/workspace-layout/terminal-tab-types'
import {
  getWorktreeExecutionHostId,
  type ExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { chatPaneKeySessionId } from '../../../../../shared/agent-session/view/chat-pane-address'
import {
  applyTabDropAsToday,
  dropTabThroughLayoutOwner
} from '@/runtime/workspace-layout/commands/tab-group-layout-owner-commands'
import {
  structuredAgentSessionOwnerForTab,
  resolveStructuredAgentSessionOwner
} from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { createThreadOwnerChangeCheck } from './start-thread'
import { useAppStore } from '@/store'
import { selectFrontTab } from '@/store/slices/tabs/active-tab-selection'

// Activity starts at the first status event. Keep new chats and launched CLIs reachable before then.
export function sidebarThreads(
  { allThreads, storeData }: ActivityThreadSnapshot,
  names: StructuredChatTabNames,
  newTitle: string,
  isBotWorkspace: (workspace: Worktree) => boolean
) {
  const owners = getTerminalTabOwners(storeData.tabsByWorktree)
  const threads: SidebarThread[] = allThreads.filter(
    (thread) =>
      chatPaneKeySessionId(thread.paneKey) ||
      thread.currentAgentState ||
      owners.get(thread.tab.id) === thread.worktree.id
  )
  const represented = new Set(threads.map((thread) => thread.tab.id))
  const keys = new Set(threads.map((thread) => thread.paneKey))
  const orchestration = storeData.runtimeAgentOrchestrationByPaneKey
  const workerTabs = new Set(
    Object.keys(orchestration).map((key) => parseAgentStatusPaneIdentity(key)?.tabId)
  )
  const classify = (thread: SidebarThread) =>
    classifyThread(thread, orchestration, workerTabs, isBotWorkspace)
  function add(
    tab: TerminalTab,
    paneKey: string,
    agentType: string,
    host?: ExecutionHostId,
    paneEntry?: AgentPaneThread['paneEntry']
  ) {
    const worktree = storeData.getKnownWorktreeById(tab.worktreeId, host)
    if (!worktree || worktree.isArchived) {
      return
    }
    const owner = host ?? worktree.hostId
    const repo = owner
      ? findIndexedRepoOwnerForHost(storeData.repos, worktree.repoId, owner)
      : (storeData.repoMap.get(worktree.repoId) ?? null)
    const title = tab.customTitle || (storeData.generatedTitlesEnabled && tab.generatedTitle)
    const thread: SidebarThread = {
      tab,
      paneKey,
      worktree,
      repo,
      agentType,
      paneEntry,
      paneTitle: paneEntry
        ? paneTitleForEntry(paneEntry, tab, storeData.generatedTitlesEnabled)
        : title || newTitle,
      untitledChat: !paneEntry && !title && !!chatPaneKeySessionId(paneKey),
      currentAgentState: null,
      currentAgentEntry: null,
      latestTimestamp: paneEntry?.stateStartedAt ?? tab.createdAt,
      latestEvent: null,
      events: [],
      responsePreview: '',
      unread: false
    }
    if (keys.has(paneKey)) {
      // Twin hosts can hold the same session; only rows outside history can list both.
      const host = getWorktreeExecutionHostId(worktree, repo ?? undefined)
      const listed = threads.some(
        (other) =>
          other.paneKey === paneKey &&
          other.worktree.id === worktree.id &&
          getWorktreeExecutionHostId(other.worktree, other.repo ?? undefined) === host
      )
      if (listed || classify(thread) === 'common') {
        return
      }
    }
    keys.add(paneKey)
    threads.push(thread)
  }
  // Clearing Activity removes its events, but the pane still owns the same conversation.
  function clearedEntry(paneKey: string, workspace: string) {
    const cutoff = storeData.activityClearedAtByPaneKey[paneKey]
    const entry = cutoff ? storeData.agentStatusByPaneKey.get(paneKey) : undefined
    return entry?.state === 'done' &&
      !entry.sessionBoundary &&
      (!entry.worktreeId || entry.worktreeId === workspace) &&
      entry.stateStartedAt <= cutoff
      ? entry
      : undefined
  }
  for (const chat of storeData.structuredTabs) {
    const paneKey = structuredTabPaneKey(chat)
    const tab = terminalTabFromAgentSessionTab(chat, names)
    const entry = clearedEntry(paneKey, tab.worktreeId)
    add(
      { ...tab, generatedTitle: chat.generatedLabel },
      paneKey,
      entry?.agentType ?? chat.agentSessionAgent ?? 'unknown',
      chat.executionHostId ?? names.get(chat)?.owner ?? undefined,
      entry
    )
  }
  for (const worktreeId of new Set(owners.values())) {
    const tabs = storeData.tabsByWorktree[worktreeId]
    const hosts = new Map<string, ExecutionHostId | undefined>()
    for (const item of storeData.activityTabs[worktreeId] ?? []) {
      if (item.contentType === 'terminal') {
        hosts.set(item.entityId, item.executionHostId)
      }
    }
    for (const tab of tabs) {
      for (const paneKey of storeData.agentStatusByPaneKey.keysForTab(tab.id)) {
        if (keys.has(paneKey) || chatPaneKeySessionId(paneKey)) {
          continue
        }
        const entry = clearedEntry(paneKey, worktreeId)
        if (entry) {
          represented.add(tab.id)
          add(
            tab,
            paneKey,
            entry.agentType ?? tab.launchAgent ?? 'unknown',
            hosts.get(tab.id),
            entry
          )
        }
      }
      if (represented.has(tab.id) || !(tab.launchAgent || workerTabs.has(tab.id))) {
        continue
      }
      add(tab, `launch-${tab.id}`, tab.launchAgent ?? 'unknown', hosts.get(tab.id))
    }
  }
  // Classify after merging so a hidden agent cannot reappear as its tab's startup row.
  const common: SidebarThread[] = []
  const managed: ClassifiedThread[] = []
  for (const thread of threads) {
    if (thread.worktree.isArchived) {
      continue
    }
    const origin = classify(thread)
    if (origin === 'common') {
      common.push(thread)
    } else {
      managed.push({ thread, origin })
    }
  }
  return { common: common.sort((a, b) => b.latestTimestamp - a.latestTimestamp), managed }
}

export function placeUntitledChat(
  thread: AgentPaneThread,
  host: ExecutionHostId,
  moves: Map<string, { forget: () => void }>
) {
  const { worktreeId, id: tabId } = thread.tab
  const sessionId = chatPaneKeySessionId(thread.paneKey)
  const initial = useAppStore.getState()
  const profile = initial.activeOrcaProfileId
  const destination = initial.groupsByWorktree[worktreeId]?.find((group) => group.activeTabId)
  const source = initial.activeGroupIdByWorktree[worktreeId]
  if (!source || !destination?.activeTabId || source === destination.id) {
    return
  }

  const { id: groupId, activeTabId, tabOrder } = destination
  const stale = createThreadOwnerChangeCheck(host)
  const current = () => {
    const state = useAppStore.getState()
    const tab = selectFrontTab(state)
    const live = state.groupsByWorktree[worktreeId]
    return (
      !stale() &&
      tab?.contentType === 'agent-session' &&
      tab.worktreeId === worktreeId &&
      tab.id === tabId &&
      tab.entityId === sessionId &&
      tab.groupId === source &&
      structuredAgentSessionOwnerForTab(state, tab) === host &&
      resolveStructuredAgentSessionOwner(state, worktreeId) === host &&
      live.some((group) => group.id === source && group.tabOrder.includes(tabId)) &&
      live.some(
        (group) => group.id === groupId && group.activeTabId && !group.tabOrder.includes(tabId)
      )
    )
  }
  if (!current()) {
    return
  }
  const key = JSON.stringify([profile, host, worktreeId, sessionId, tabId, source, groupId])
  const index = tabOrder.indexOf(activeTabId) + 1
  const drop = { kind: 'move', tabId, groupId, index } as const
  if (!dropTabThroughLayoutOwner(worktreeId, drop, undefined, { moves, key, current })) {
    applyTabDropAsToday(worktreeId, drop)
  }
}
