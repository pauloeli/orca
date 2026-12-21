import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useAppStore } from '@/store'
import { acceptedAgentStatuses } from '@/store/slices/agent-status/status-ownership/accepted-agent-statuses'
import { makeStructuredChatTab, makeUnifiedTab } from '@/store/slices/tabs/tab-group.test-fixture'
import { getStructuredChatTabNames } from '@/runtime/native-chat/naming/structured-chat-name-observation'
import { provideLayoutFrameWorkspaces } from '@/runtime/workspace-layout/frames/layout-frame-workspaces'
import { chatPaneKey } from '../../../../../shared/agent-session/view/structured-agent-session-projection'
import type { AgentStatusEntry } from '../../../../../shared/agent-status/contracts/agent-status-types'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import type { Worktree } from '../../../../../shared/worktree/types'
import {
  makeRepo,
  makeStatusEntry,
  makeTerminalTab,
  makeWorktree,
  paneKeyForTab,
  REMOTE_HOST_ID
} from '../../activity/threads/activity-thread-projection.test-fixture'
import {
  getActivityThreadInputs,
  readActivityThreadSnapshot
} from '../../activity/threads/activity-thread-projection'
import { additionalThreads, type AdditionalThreadOptions } from './additional-threads'
import { sidebarThreads } from './sidebar-threads'
import { selectRoomTabs, unvisitedRoomTabs } from './use-room-tabs'

const COMMON = 'r::/common'
const BOT = 'r::/bot'
const WORKER = 'r::/worker'
const CONFIGURADOR = { name: 'Configurador', chatSessionId: 'home' }
const botOwner = { installationId: 'i', botId: 'configurador', how: 'created' as const }
const orchestration = { taskId: 'task', dispatchId: 'dispatch' }

const initial = useAppStore.getState()
beforeEach(() => {
  useAppStore.setState({ ...initial, agentStatusByPaneKey: acceptedAgentStatuses([]) }, true)
  seedWorktrees([
    makeWorktree(COMMON, 'r', 'common', { hostId: 'local' }),
    makeWorktree(BOT, 'r', 'bot', { hostId: 'local', botOwner }),
    makeWorktree(WORKER, 'r', 'worker', { hostId: 'local' })
  ])
})
afterEach(() => useAppStore.setState(initial, true))

function seedWorktrees(worktrees: Worktree[]) {
  useAppStore.setState({
    repos: [makeRepo('r', 'R', 'local'), makeRepo('r', 'R', REMOTE_HOST_ID)],
    worktreesByRepo: { r: worktrees }
  })
}

function openChat(session: string, worktreeId: string, host: ExecutionHostId = 'local') {
  const tabs = useAppStore.getState().unifiedTabsByWorktree
  const tab = makeStructuredChatTab({
    id: `tab-${session}-${host}`,
    entityId: session,
    worktreeId,
    executionHostId: host,
    label: session
  })
  useAppStore.setState({
    unifiedTabsByWorktree: { ...tabs, [worktreeId]: [...(tabs[worktreeId] ?? []), tab] }
  })
}

function openTerminal(id: string, worktreeId: string) {
  const { tabsByWorktree, unifiedTabsByWorktree } = useAppStore.getState()
  useAppStore.setState({
    tabsByWorktree: {
      ...tabsByWorktree,
      [worktreeId]: [makeTerminalTab(id, worktreeId, id, { launchAgent: 'claude' })]
    },
    unifiedTabsByWorktree: {
      ...unifiedTabsByWorktree,
      [worktreeId]: [makeUnifiedTab({ id: `u-${id}`, entityId: id, worktreeId, groupId: 'g' })]
    }
  })
}

function report(paneKey: string, worktreeId: string, overrides: Partial<AgentStatusEntry> = {}) {
  const now = Date.now()
  useAppStore.setState({
    agentStatusByPaneKey: acceptedAgentStatuses([
      ...useAppStore.getState().agentStatusByPaneKey,
      [
        paneKey,
        makeStatusEntry(paneKey, {
          worktreeId,
          updatedAt: now,
          stateStartedAt: now,
          structuredHostOwned: paneKey.startsWith('structured-') || undefined,
          ...overrides
        })
      ]
    ])
  })
}

function list({
  isBotWorkspace = () => false,
  ...overrides
}: Partial<AdditionalThreadOptions> & { isBotWorkspace?: (workspace: Worktree) => boolean } = {}) {
  const snapshot = readActivityThreadSnapshot('all', getActivityThreadInputs('all'))
  const names = getStructuredChatTabNames()
  const { common, managed } = sidebarThreads(snapshot, names, 'New thread', isBotWorkspace)
  const additional = additionalThreads(managed, snapshot.allThreads, snapshot.storeData, {
    bots: true,
    delegated: true,
    names,
    groups: [],
    roomTabs: [
      ...selectRoomTabs(useAppStore.getState()),
      ...unvisitedRoomTabs(overrides.groups ?? [], useAppStore.getState())
    ],
    ownerOf: (workspace) =>
      workspace.id === BOT ? { bot: CONFIGURADOR, home: isBotWorkspace(workspace) } : null,
    labels: { home: 'Home Chat', newThread: 'New thread', group: 'Group' },
    ...overrides
  })
  return { common: common.map((thread) => thread.paneKey), additional }
}

describe('bot conversations', () => {
  it.each([
    ['its owner stamp', { botOwner }, () => false],
    ['its bot folder alone', {}, (workspace: Worktree) => workspace.id === BOT]
  ])('lists each open one once, known by %s, and never as a common thread', (_, stamp, isBot) => {
    seedWorktrees([
      makeWorktree(COMMON, 'r', 'common', { hostId: 'local' }),
      makeWorktree(BOT, 'r', 'bot', { hostId: 'local', ...stamp })
    ])
    openChat('mine', COMMON)
    openChat('17a', BOT)
    openChat('17b', BOT)
    openChat('idle', BOT)
    report(chatPaneKey('17a'), BOT)
    report(chatPaneKey('17b'), BOT, { state: 'waiting' })

    const { common, additional } = list({ isBotWorkspace: isBot })

    expect(common).toEqual([chatPaneKey('mine')])
    expect(
      Object.fromEntries(additional.map((row) => [row.paneKey, row.currentAgentState]))
    ).toEqual({
      [chatPaneKey('17a')]: 'working',
      [chatPaneKey('17b')]: 'waiting',
      [chatPaneKey('idle')]: null
    })
    expect(additional).toHaveLength(3)
    expect(additional.every((row) => row.additional?.origin === 'bot')).toBe(true)
    expect(additional[0].additional?.owner).toBe('Configurador')
  })

  it('drops a closed chat once its turn ends', () => {
    report(chatPaneKey('17a'), BOT)
    expect(list().additional).toHaveLength(1)

    report(chatPaneKey('17a'), BOT, { state: 'done' })
    expect(list()).toEqual({ common: [], additional: [] })
  })

  it('leaves out archived workspaces', () => {
    seedWorktrees([makeWorktree(BOT, 'r', 'bot', { hostId: 'local', botOwner, isArchived: true })])
    openChat('17a', BOT)
    report(chatPaneKey('17a'), BOT)

    expect(list()).toEqual({ common: [], additional: [] })
  })

  it('keeps the same session on two hosts as two destinations', () => {
    seedWorktrees([
      makeWorktree(BOT, 'r', 'bot', { hostId: 'local', botOwner }),
      makeWorktree(BOT, 'r', 'bot', { hostId: REMOTE_HOST_ID, botOwner })
    ])
    openChat('17a', BOT)
    openChat('17a', BOT, REMOTE_HOST_ID)

    const { additional } = list()
    expect(additional.map((row) => row.additional?.host).sort()).toEqual(['local', REMOTE_HOST_ID])
    expect(new Set(additional.map((row) => row.additional?.key)).size).toBe(2)
  })
})

describe('delegated conversations', () => {
  it('replaces the startup row of a worker tab with its confirmed session', () => {
    const pane = paneKeyForTab('w', 1)
    openTerminal('w', WORKER)
    useAppStore.setState({ runtimeAgentOrchestrationByPaneKey: { [pane]: orchestration } })
    expect(list().additional.map((row) => row.paneKey)).toEqual(['launch-w'])
    expect(list({ delegated: false })).toEqual({ common: [], additional: [] })

    report(pane, WORKER)
    expect(list().additional.map((row) => row.paneKey)).toEqual([pane])
    expect(list({ delegated: false })).toEqual({ common: [], additional: [] })
  })

  it('recognises a worker only its finished turn still names', () => {
    const pane = paneKeyForTab('w', 1)
    openTerminal('w', WORKER)
    report(pane, WORKER, { state: 'done', orchestration })

    const { common, additional } = list()
    expect(common).toEqual([])
    expect(additional.map((row) => row.additional?.origin)).toEqual(['delegated'])
  })

  it.each([
    [true, true, ['chat', 'worker']],
    [true, false, ['chat']],
    [false, true, ['worker']],
    [false, false, []]
  ])('bots %s and delegated %s: a bot’s worker follows the second', (bots, delegated, shown) => {
    openChat('mine', COMMON)
    openChat('chat', BOT)
    openChat('worker', BOT)
    report(chatPaneKey('worker'), BOT, { orchestration })

    const { common, additional } = list({ bots, delegated })
    expect(additional.map((row) => row.paneKey).sort()).toEqual(shown.map(chatPaneKey))
    expect(common).toEqual([chatPaneKey('mine')])
  })
})

describe('group rooms', () => {
  const workspace = 'folder:harbor'
  const member = (name: string) => ({ botId: name, sessionId: `bot-group-member-${name}` })
  const group: BotGroup = {
    id: 'main',
    name: 'Harbor',
    hostId: 'local',
    revision: 1,
    folder: 'harbor',
    folderWorkspaceId: 'harbor',
    createdAt: 1,
    members: [member('a'), member('b')],
    replyMode: { kind: 'bot', botId: 'a' },
    threads: [{ id: 'side', title: 'Deploy', createdAt: 2, members: [member('c')] }]
  }

  beforeEach(() =>
    useAppStore.setState({
      folderWorkspaces: [
        {
          id: 'harbor',
          projectGroupId: 'group-1',
          folderPath: '/folders/harbor',
          name: 'Harbor',
          linkedTask: null,
          comment: '',
          isArchived: false,
          isUnread: false,
          isPinned: false,
          sortOrder: 0,
          createdAt: 1,
          updatedAt: 1,
          lastActivityAt: 1,
          executionHostId: 'local'
        }
      ]
    })
  )

  it('lists the main and side rooms once each, with their most urgent member', () => {
    useAppStore.setState({
      unifiedTabsByWorktree: {
        [workspace]: [
          makeUnifiedTab({
            id: 'room-tab',
            entityId: 'main',
            contentType: 'room',
            worktreeId: workspace,
            groupId: 'g'
          })
        ]
      }
    })
    report(chatPaneKey('bot-group-member-a'), workspace)
    report(chatPaneKey('bot-group-member-b'), workspace, { state: 'waiting' })
    report(chatPaneKey('bot-group-member-c'), workspace)

    const { common, additional } = list({ groups: [group] })
    expect(common).toEqual([])
    expect(
      additional.map((row) => [row.additional?.roomId, row.paneTitle, row.currentAgentState])
    ).toEqual([
      ['main', 'Harbor', 'waiting'],
      ['side', 'Deploy', 'working']
    ])
    expect(list({ groups: [group], bots: false }).additional).toEqual([])
  })

  it('lists a room opened from another device before this window visits its group', () => {
    const stop = provideLayoutFrameWorkspaces((worktreeId) => ({
      worktreeId,
      groups: [],
      editorFiles: [],
      browserTabs: [],
      tabs: [
        {
          id: 'host-tab',
          kind: 'room',
          entityId: 'side',
          executionHostId: 'local',
          createdAt: 3,
          customTitle: null,
          color: null
        }
      ]
    }))
    const rooms = () => list({ groups: [group] }).additional.map((row) => row.additional?.roomId)
    expect(rooms()).toEqual(['side'])

    // Once visited, this window's own tabs decide: here the user closed the room.
    useAppStore.setState({ unifiedTabsByWorktree: { [workspace]: [] } })
    expect(rooms()).toEqual([])
    stop()
  })
})
