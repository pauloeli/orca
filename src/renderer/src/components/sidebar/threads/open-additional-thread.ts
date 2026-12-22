import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { readBots } from '@/lib/bot-catalog'
import { BotGroupRoomUnavailableError, openBotGroupRoom } from '@/lib/bot-group-catalog'
import { readBotGroupsOnHost } from '@/lib/bot-group-catalog-snapshot'
import { botGroupRoomLabel } from '@/lib/bot-group-room-label'
import { openAiVaultSessionLazily } from '@/lib/agent-session/open/open-ai-vault-session-lazily'
import { cancelPendingChatOpen } from '@/lib/agent-session/open/chat-open-intent'
import { useAppStore } from '@/store'
import { chatPaneKeySessionId } from '../../../../../shared/agent-session/view/chat-pane-address'
import { findBotGroupRoom } from '../../../../../shared/bots/bot-group'
import { findBotByWorkspace } from '../../bots/bot-workspace'
import { openBotSession } from '../../bots/bot-session-open'
import { hasFreshAgentTurn } from './additional-threads'
import { isAdditionalRow, type AdditionalRow } from './remembered-thread'
import type { SidebarThread } from './thread-record'

function reportUnavailable() {
  toast.error(
    translate('threads.conversationUnavailable', 'This conversation is no longer available.')
  )
}

const hasTerminalTab = ({ tab, worktree }: SidebarThread) =>
  Boolean(useAppStore.getState().tabsByWorktree[worktree.id]?.some(({ id }) => id === tab.id))

/** Shows a listed bot or worker conversation, giving it a tab again if its own is gone. */
export async function openAdditionalThread(
  thread: SidebarThread,
  selectThread: (thread: SidebarThread) => unknown,
  signal: AbortSignal
): Promise<void> {
  if (!isAdditionalRow(thread)) {
    return
  }
  const { additional, worktree, paneKey } = thread
  const { host } = additional
  const state = useAppStore.getState()
  const workspace = state.getKnownWorktreeById(worktree.id, host)
  if (!workspace || workspace.isArchived) {
    reportUnavailable()
    return
  }
  if (additional.roomId) {
    if (!(await openRoom(additional.roomId, thread, signal))) {
      return
    }
  } else {
    const session = chatPaneKeySessionId(paneKey)
    const running = hasFreshAgentTurn(state.agentStatusByPaneKey.get(paneKey))
    const open = session
      ? state.unifiedTabsByWorktree[worktree.id]?.some(
          (tab) =>
            tab.contentType === 'agent-session' &&
            tab.entityId === session &&
            (!tab.executionHostId || tab.executionHostId === host)
        )
      : hasTerminalTab(thread)
    const bot = session ? findBotByWorkspace(readBots(), worktree.id, host) : null
    if (bot && session) {
      openBotSession(bot, session, worktree.id)
    } else if (!open && !running) {
      if (!session) {
        reportUnavailable()
        return
      }
      await reopenChat(session, thread, signal)
    } else {
      selectThread(thread)
      if (!session && !hasTerminalTab(thread)) {
        reportUnavailable()
        return
      }
    }
  }
  if (thread.unread) {
    useAppStore.getState().acknowledgeAgents(additional.paneKeys, undefined, 'explicit')
  }
}

function reopenChat(sessionId: string, row: AdditionalRow, signal: AbortSignal): Promise<boolean> {
  return openAiVaultSessionLazily(
    {
      structuredSession: { sessionId, workspaceId: row.worktree.id },
      executionHostId: row.additional.host
    },
    { current: () => !signal.aborted, retry: () => reopenChat(sessionId, row, signal) }
  )
}

async function openRoom(roomId: string, { additional }: AdditionalRow, signal: AbortSignal) {
  const found = findBotGroupRoom(readBotGroupsOnHost(additional.host) ?? [], roomId)
  if (!found) {
    reportUnavailable()
    return false
  }
  cancelPendingChatOpen()
  try {
    return await openBotGroupRoom(
      found.group,
      roomId,
      botGroupRoomLabel(found.group, found.threadId),
      () => !signal.aborted
    )
  } catch (error) {
    if (error instanceof BotGroupRoomUnavailableError && error.userNotified) {
      return false
    }
    throw error
  }
}
