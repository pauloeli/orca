import type { Bot } from '../../../../../shared/bot-types'
import { isBotGroupMemberSession, type BotGroup } from '../../../../../shared/bots/bot-group'
import {
  chatPaneKey,
  chatPaneKeySessionId
} from '../../../../../shared/agent-session/view/chat-pane-address'
import {
  getWorktreeExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import type { Worktree } from '../../../../../shared/worktree/types'
import type { StructuredChatTabNames } from '@/runtime/native-chat/naming/structured-chat-tab-name'
import { getTerminalTabOwners } from '@/store/terminals/ownership/terminal-tab-owner-index'
import type { AgentStatusEntry } from '../../../../../shared/agent-status/contracts/agent-status-types'
import {
  freshActivityLiveAgentState,
  isRunningActivityState
} from '../../activity/events/activity-event-state'
import type { ActivityThreadSnapshot } from '../../activity/threads/activity-thread-projection'
import type { AgentPaneThread } from '../../activity/threads/activity-thread-types'
import type { SidebarThread } from './thread-record'
import {
  tablessThread,
  withRememberedState,
  withUnseenEnd,
  type AdditionalRow,
  type RememberedThread
} from './remembered-thread'
import type { RoomTab } from './use-room-tabs'

export type ClassifiedThread = { thread: SidebarThread; origin: 'bot' | 'delegated' }

type Store = ActivityThreadSnapshot['storeData']
export type AdditionalThreadOptions = {
  bots: boolean
  delegated: boolean
  names: StructuredChatTabNames
  groups: readonly BotGroup[]
  roomTabs: readonly RoomTab[]
  /** The bot a workspace belongs to; `home` when the workspace is the bot's own. */
  ownerOf: (
    workspace: Worktree
  ) => { bot: Pick<Bot, 'name' | 'chatSessionId'>; home: boolean } | null
  labels: { home: string; newThread: string; group: string }
  /** Rows listed before; they stay once their tab closes on its own. */
  remembered?: ReadonlyMap<string, RememberedThread>
}

const hostOf = (thread: AgentPaneThread) =>
  getWorktreeExecutionHostId(thread.worktree, thread.repo ?? undefined)

export function additionalThreadKey(host: ExecutionHostId, workspace: string, paneKey: string) {
  return JSON.stringify([host, workspace, paneKey])
}

export const hasFreshAgentTurn = (entry: AgentStatusEntry | undefined) =>
  Boolean(entry && isRunningActivityState(freshActivityLiveAgentState(entry, Date.now())))

function isListed(store: Store, workspace: string, host: ExecutionHostId) {
  const known = store.getKnownWorktreeById(workspace, host)
  return known && !known.isArchived ? known : null
}

/** Rows for bot and worker chats that are open, running, or were listed before. */
export function additionalThreads(
  classified: readonly ClassifiedThread[],
  allThreads: readonly AgentPaneThread[],
  store: Store,
  options: AdditionalThreadOptions
): AdditionalRow[] {
  const owners = getTerminalTabOwners(store.tabsByWorktree)
  const openChats = Map.groupBy(store.structuredTabs, (tab) => tab.entityId)
  const { remembered } = options
  const rows = new Map<string, AdditionalRow>()
  for (const { thread, origin } of classified) {
    if (!(origin === 'bot' ? options.bots : options.delegated)) {
      continue
    }
    const { worktree, tab, paneKey } = thread
    const session = chatPaneKeySessionId(paneKey)
    const host = hostOf(thread)
    // A member's session has no page of its own; its room lists it.
    if (isBotGroupMemberSession(session) || !isListed(store, worktree.id, host)) {
      continue
    }
    const running = isRunningActivityState(thread.currentAgentState)
    const open = session
      ? openChats.get(session)?.some((chat) => {
          const owner = chat.executionHostId ?? options.names.get(chat)?.owner
          return chat.worktreeId === worktree.id && (!owner || owner === host)
        })
      : owners.get(tab.id) === worktree.id
    const key = additionalThreadKey(host, worktree.id, paneKey)
    // A remote terminal's tab only arrives once its workspace opens here; a local one always has it.
    const runs = running && (session || host !== LOCAL_EXECUTION_HOST_ID)
    if (!open && !runs && !remembered?.has(key)) {
      continue
    }
    if (rows.has(key)) {
      continue
    }
    const owner = options.ownerOf(worktree)
    const isHomeChat = Boolean(owner?.home && session && owner.bot.chatSessionId === session)
    const saved = remembered?.get(key)
    // Without its tab a chat is named by its raw prompt, which for a handoff is the mail's header.
    const title = isHomeChat ? options.labels.home : open ? undefined : saved?.title
    const row = {
      ...thread,
      ...(title && { paneTitle: title }),
      untitledChat: false,
      additional: {
        key,
        origin,
        host,
        owner: owner?.bot.name,
        ownsWorkspace: owner?.home ?? false,
        open: Boolean(open),
        ...(isHomeChat && { home: true }),
        paneKeys: [paneKey]
      }
    }
    rows.set(key, withRememberedState(row, saved))
  }
  if (options.bots) {
    for (const room of groupRooms(allThreads, store, options)) {
      rows.set(room.additional.key, room)
    }
  }
  for (const [key, saved] of remembered ?? []) {
    const { origin, host, roomId } = saved.additional
    // A group that is gone has nothing left to open.
    if (rows.has(key) || roomId || !(origin === 'bot' ? options.bots : options.delegated)) {
      continue
    }
    const worktree = isListed(store, saved.workspace, host)
    if (worktree) {
      const entry = chatPaneKeySessionId(saved.paneKey)
        ? store.agentStatusByPaneKey.get(saved.paneKey)
        : undefined
      const { repos } = store
      rows.set(key, tablessThread(withUnseenEnd(saved, entry, worktree, repos), worktree, repos))
    }
  }
  return [...rows.values()]
}

/** Whether the tab in front shows this row's conversation. */
export function isFrontThread(
  { additional, paneKey, tab, worktree }: SidebarThread,
  front: Tab | null,
  leaf: string | null | undefined
): boolean {
  if (
    !additional ||
    front?.worktreeId !== worktree.id ||
    (front.executionHostId && front.executionHostId !== additional.host)
  ) {
    return false
  }
  if (front.contentType === 'room') {
    return front.entityId === additional.roomId
  }
  if (front.contentType === 'agent-session') {
    return front.entityId === chatPaneKeySessionId(paneKey)
  }
  return (
    front.contentType === 'terminal' &&
    front.entityId === tab.id &&
    (paneKey === `launch-${tab.id}` || paneKey === `${tab.id}:${leaf}`)
  )
}

function urgency({ currentAgentState: state }: AgentPaneThread) {
  return state === 'blocked' || state === 'waiting' ? 3 : isRunningActivityState(state) ? 2 : 1
}

function groupRooms(
  allThreads: readonly AgentPaneThread[],
  store: Store,
  { groups, roomTabs, labels, remembered }: AdditionalThreadOptions
) {
  const threads = new Map(allThreads.map((thread) => [thread.paneKey, thread]))
  return groups.flatMap((group) => {
    const host: ExecutionHostId = group.hostId
    const worktree = isListed(store, folderWorkspaceKey(group.folderWorkspaceId), host)
    if (!worktree) {
      return []
    }
    return [group, ...(group.threads ?? [])].flatMap((room) => {
      const roomTab = roomTabs.find(
        (tab) =>
          tab.entityId === room.id &&
          tab.worktreeId === worktree.id &&
          (!tab.executionHostId || tab.executionHostId === host)
      )
      const members = room.members
        .flatMap(({ sessionId }) => threads.get(chatPaneKey(sessionId)) ?? [])
        .filter((member) => hostOf(member) === host)
        .sort((a, b) => urgency(b) - urgency(a) || b.latestTimestamp - a.latestTimestamp)
      const paneKey = `room:${room.id}`
      const key = additionalThreadKey(host, worktree.id, paneKey)
      if (
        !roomTab &&
        !remembered?.has(key) &&
        !members.some((member) => isRunningActivityState(member.currentAgentState))
      ) {
        return []
      }
      const [lead] = members
      const isMain = room.id === group.id
      const title = isMain
        ? group.name
        : (group.threads?.find((thread) => thread.id === room.id)?.title ?? labels.newThread)
      const createdAt = roomTab?.createdAt ?? room.createdAt
      const row = {
        paneKey,
        paneTitle: title,
        worktree,
        repo: null,
        tab: {
          id: roomTab?.id ?? paneKey,
          ptyId: null,
          worktreeId: worktree.id,
          title,
          customTitle: null,
          color: null,
          sortOrder: 0,
          createdAt
        },
        agentType: lead?.agentType ?? 'unknown',
        currentAgentState: lead?.currentAgentState ?? null,
        currentAgentEntry: lead?.currentAgentEntry ?? null,
        paneEntry: lead?.paneEntry,
        responsePreview: lead?.responsePreview ?? '',
        latestTimestamp: members.length
          ? Math.max(...members.map((member) => member.latestTimestamp))
          : createdAt,
        latestEvent: lead?.latestEvent ?? null,
        events: members.flatMap((member) => member.events),
        unread: members.some((member) => member.unread),
        additional: {
          key,
          origin: 'bot' as const,
          host,
          owner: isMain ? labels.group : group.name,
          ownsWorkspace: true,
          open: Boolean(roomTab),
          roomId: room.id,
          paneKeys: members.map((member) => member.paneKey)
        }
      }
      return withRememberedState(row, remembered?.get(key))
    })
  })
}
