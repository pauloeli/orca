import { projectGroupIdFromRepoId } from '../../../../../shared/folder-workspaces/folder-workspace-worktree'
import { THREAD_HOME_GROUP_PREFIX } from '../../../../../shared/folder-workspaces/thread-home'
import { useStructuredChatTabNames } from '@/runtime/native-chat/naming/structured-chat-name-observation'
import { watchChatOpenIntent } from '@/lib/agent-session/open/chat-open-intent'
import { cancelPendingBotThreadOpen } from '@/lib/agent-session/open/bot-thread-open-lifecycle'
import { useCallback, useMemo, useRef, useState, useEffect } from 'react'
import { toast } from 'sonner'
import { ThreadDoneButton, ThreadCard } from './ThreadCard'
import { ThreadDisplayMenu, useThreadDisplay } from './ThreadDisplayMenu'
import { NewThreadButton, ThreadDestinationPicker } from './ThreadDestinationPicker'
import type { ThreadDestination } from './start-thread'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import {
  captureWorkspaceSelection,
  isWorkspaceSelected
} from '@/lib/workspace/ownership/active-workspace-host'
import { appStoreActions } from '@/store/actions'
import { useConfirmationDialog } from '@/components/dismiss/confirmation/confirmation-dialog-context'
import { useDeleteThread } from './use-delete-thread'
import { ThreadMenu } from './ThreadMenu'
import { ThreadList } from './ThreadList'
import { selectFrontTab } from '@/store/slices/tabs/active-tab-selection'
import { useAppStoreEntry, useAppStoreFieldsWhen, useAppStoreKey } from '@/store/use-app-store-keys'
import { SidebarSectionSplit } from '../SidebarBotsSplit'
import { SidebarSectionHeader } from '../SidebarSectionHeader'
import { chatPaneKey } from '../../../../../shared/agent-session/view/structured-agent-session-projection'
import {
  isTerminalLeafId,
  makePaneKey
} from '../../../../../shared/workspace-layout/stable-pane-id'
import { useAllAgentPaneThreads } from '../../activity/threads/use-agent-pane-threads'
import { useThreadHistory } from './thread-history'
import type { SidebarThread as AgentPaneThread } from './thread-record'
import { additionalThreads, isFrontThread } from './additional-threads'
import { isAdditionalRow } from './remembered-thread'
import { ThreadTreeFilterBar } from './ThreadTreeFilterBar'
import { useThreadTree, useThreadTreeMemory } from './use-thread-tree'
import { useRoomTabs } from './use-room-tabs'
import { useThreadBots } from './use-thread-bots'
import { useActivityThreadActionBindings } from '../../activity/thread-list/use-activity-thread-action-bindings'
import { createThreadOwnerChangeCheck, startThread } from './start-thread'

import { placeUntitledChat, sidebarThreads } from './sidebar-threads'

const loadReopener = () => import('./reopen-thread')
const loadAdditionalOpener = () => import('./open-additional-thread')

// An owner move can outlive the sidebar while Settings is open.
const moves = new Map<string, { forget: () => void }>()

const noBulkThreads: AgentPaneThread[] = []
const FOLD_KEY = 'threads-section'

export default function SidebarThreads({
  onOpen,
  visible,
  projectsFirst
}: {
  onOpen: () => void
  visible: boolean
  projectsFirst: boolean
}) {
  const t = useTranslate()
  const savedHeight = useAppStoreKey('sidebarThreadsHeight')
  const folded = useAppStoreKey('collapsedGroups', (groups) => groups.has(FOLD_KEY))
  const profile = useAppStoreKey('activeOrcaProfileId')
  const { allThreads, storeData } = useAllAgentPaneThreads({ inbox: true })
  const listRef = useRef<HTMLDivElement>(null)
  const front = useAppStoreFieldsWhen(
    visible && !folded,
    [
      'activeView',
      'activeWorkspaceKey',
      'activeWorktreeId',
      'activeGroupIdByWorktree',
      'groupsByWorktree',
      'unifiedTabsByWorktree'
    ],
    selectFrontTab,
    null
  )
  const terminalId = front?.contentType === 'terminal' ? front.entityId : null
  const leaf = useAppStoreEntry(
    'terminalLayoutsByTabId',
    terminalId,
    (layout) => layout?.activeLeafId
  )
  const { groups, isBotWorkspace, ownerOf } = useThreadBots()
  const names = useStructuredChatTabNames()
  const { common, managed } = useMemo(
    () =>
      sidebarThreads(
        { allThreads, storeData },
        names,
        t('threads.untitled', 'New thread'),
        isBotWorkspace
      ),
    [allThreads, storeData, names, t, isBotWorkspace]
  )
  const history = useThreadHistory(common, storeData, isBotWorkspace, allThreads)
  const { botConversations, delegatedConversations } = useThreadDisplay()
  const roomTabs = useRoomTabs(groups)
  const memory = useThreadTreeMemory()
  const treeOptions = useMemo(
    () => ({
      bots: botConversations,
      delegated: delegatedConversations,
      ownerOf,
      labels: {
        home: t('bots.chats.home', 'Home Chat'),
        newThread: t('threads.untitled', 'New thread'),
        group: t('threads.group', 'Group')
      }
    }),
    [botConversations, delegatedConversations, ownerOf, t]
  )
  const additional = useMemo(
    () =>
      additionalThreads(managed, allThreads, storeData, {
        ...treeOptions,
        names,
        groups,
        roomTabs,
        remembered: memory.rows
      }),
    [managed, allThreads, storeData, treeOptions, names, groups, roomTabs, memory.rows]
  )
  // Joined after history so these rows are never saved, completed or reopened from it.
  const tree = useThreadTree(history, additional, memory, storeData, treeOptions, isBotWorkspace)
  const reopen = useRef<AbortController | null>(null)
  const confirm = useConfirmationDialog()
  const { deleting, deleteThread } = useDeleteThread(history, reopen)
  const focusAfterMove = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    const previous = focusAfterMove.current
    focusAfterMove.current = null
    if (previous && !previous.isConnected && document.activeElement === document.body) {
      const target =
        listRef.current?.querySelector<HTMLButtonElement>(
          '[data-thread-target][aria-expanded]:enabled'
        ) ?? listRef.current?.querySelector<HTMLButtonElement>('[data-thread-target]')
      target?.focus()
    }
  }, [tree.open, tree.done])
  const launchKey = terminalId && `launch-${terminalId}`
  const selectedAdditional = additional.find((thread) => isFrontThread(thread, front, leaf))
  const selectedKey =
    selectedAdditional?.additional?.key ??
    (front?.contentType === 'agent-session'
      ? chatPaneKey(front.entityId)
      : launchKey && history.records.get(launchKey)
        ? launchKey
        : terminalId && leaf && isTerminalLeafId(leaf)
          ? makePaneKey(terminalId, leaf)
          : undefined)
  const { selectThread, markThreadRead } = useActivityThreadActionBindings({
    visibleThreads: noBulkThreads,
    markAllReadThreads: noBulkThreads,
    acknowledgeAgents: storeData.acknowledgeAgents,
    unacknowledgeAgents: storeData.unacknowledgeAgents
  })
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  const cancelLaunch = useCallback(() => {
    pending.current?.abort()
    pending.current = null
    setBusy(false)
  }, [])
  const toggle = useCallback(() => appStoreActions.toggleCollapsedGroup(FOLD_KEY), [])
  const launch = useCallback(
    async (destination: ThreadDestination) => {
      if (pending.current) {
        return
      }
      reopen.current?.abort()
      const controller = new AbortController()
      pending.current = controller
      setBusy(true)
      if (folded) {
        toggle()
      }
      onOpen()
      cancelPendingBotThreadOpen()
      const intent = watchChatOpenIntent()
      await startThread(destination, () => controller.signal.aborted || intent.moved())
        .catch((error) => {
          if (!controller.signal.aborted && !intent.moved()) {
            toast.error(
              error instanceof Error ? error.message : t('threads.error', 'Could not start thread')
            )
          }
        })
        .finally(() => {
          intent.stop()
          if (pending.current === controller) {
            pending.current = null
            setBusy(false)
          }
        })
    },
    [folded, toggle, onOpen, t]
  )
  const { repos, repoMap, projectGroups, folderWorkspaces, worktreesByRepo } = storeData
  const picker = useMemo(
    () => (
      <ThreadDestinationPicker
        store={{ repos, repoMap, projectGroups, folderWorkspaces, worktreesByRepo }}
        busy={busy}
        isBot={isBotWorkspace}
        launch={launch}
      />
    ),
    [repos, repoMap, projectGroups, folderWorkspaces, worktreesByRepo, busy, isBotWorkspace, launch]
  )
  useEffect(
    () => () => {
      cancelLaunch()
      reopen.current?.abort()
    },
    [visible, profile, cancelLaunch]
  )
  const open = useMemo(
    () => (thread: AgentPaneThread) => {
      cancelLaunch()
      onOpen()
      reopen.current?.abort()
      if (thread.additional) {
        const controller = new AbortController()
        reopen.current = controller
        cancelPendingBotThreadOpen()
        const intent = watchChatOpenIntent()
        void loadAdditionalOpener()
          .then(({ openAdditionalThread }) =>
            controller.signal.aborted || intent.moved()
              ? undefined
              : openAdditionalThread(thread, selectThread, controller.signal)
          )
          .catch((error) => {
            if (!controller.signal.aborted) {
              toast.error(error instanceof Error ? error.message : String(error))
            }
          })
          .finally(intent.stop)
        return
      }
      const saved = thread.saved
      if (saved?.pendingClose) {
        toast.error(
          t('threads.stopUnconfirmed', 'Could not confirm the agent stopped. Retry Delete thread.')
        )
        return
      }
      if (saved) {
        cancelPendingBotThreadOpen()
        const intent = watchChatOpenIntent()
        const controller = new AbortController()
        reopen.current = controller
        const initial = useAppStore.getState()
        const selection = captureWorkspaceSelection(initial)
        const tab = selectFrontTab(initial)?.id
        const stale = createThreadOwnerChangeCheck(saved.host)
        const cancelled = () => controller.signal.aborted || stale()
        void loadReopener()
          .then(({ reopenThread }) =>
            cancelled() || intent.moved() || selectFrontTab(useAppStore.getState())?.id !== tab
              ? undefined
              : reopenThread(saved, cancelled, controller.signal, confirm)
          )
          .finally(intent.stop)
          .catch((error) => {
            if (cancelled() || !isWorkspaceSelected(useAppStore.getState(), selection)) {
              return
            }
            toast.error(
              error instanceof Error
                ? error.message
                : t('threads.reopenError', 'Could not reopen thread')
            )
          })
        return
      }
      const host = selectThread(thread)
      if (thread.untitledChat && host) {
        placeUntitledChat(thread, host, moves)
      }
      if (thread.unread) {
        markThreadRead(thread)
      }
    },
    [onOpen, selectThread, markThreadRead, t, cancelLaunch, confirm]
  )
  if (!visible) {
    return null
  }
  return (
    <SidebarSectionSplit
      section="threads"
      projectsFirst={projectsFirst}
      collapsed={folded}
      savedHeight={savedHeight}
      setHeight={appStoreActions.setSidebarThreadsHeight}
    >
      <SidebarSectionHeader
        title={t('threads.title', 'Threads')}
        sectionId="threads"
        reorderable
        fold={{
          collapsed: folded,
          label: folded
            ? t('threads.expand', 'Expand threads')
            : t('threads.collapse', 'Collapse threads'),
          onToggle: toggle
        }}
        actions={
          <>
            <NewThreadButton busy={busy} launch={launch} />
            {picker}
            <ThreadDisplayMenu />
          </>
        }
      />
      {!folded && <ThreadTreeFilterBar filter={tree.filter} onChange={tree.setFilter} />}
      {!folded && history.ready && memory.loaded && (
        <ThreadList
          listRef={listRef}
          threads={tree.open}
          doneThreads={tree.done}
          emptyLabel={
            tree.filter === 'all'
              ? undefined
              : t('threads.filterEmpty', 'No threads match this filter.')
          }
          selectedKey={selectedKey}
          renderRow={(row, listedDone) => {
            const { item: thread, key } = row
            const record = thread.additional ? undefined : history.records.get(thread.paneKey)
            const groupId = projectGroupIdFromRepoId(thread.worktree.repoId)
            const home = groupId?.startsWith(THREAD_HOME_GROUP_PREFIX)
            const done = thread.additional ? listedDone : Boolean(record?.done || record?.archived)
            const action = done
              ? t('threads.reopen', 'Reopen thread')
              : t('threads.markDone', 'Mark as done')
            const editable = record && history.canEdit(record.key) && deleting !== record.key
            const canToggle =
              editable && !record.pendingClose && thread.paneKey !== `launch-${thread.tab.id}`
            const toggleDone = async () => {
              try {
                await history.setDone(thread.paneKey, !done)
              } catch {
                toast.error(t('threads.doneError', 'Could not save the thread status.'))
              }
            }
            const moveAdditional = isAdditionalRow(thread)
              ? tree.doneToggle(thread, listedDone)
              : null
            const card = (
              <ThreadCard
                key={key}
                row={row}
                bot={thread.additional && ownerOf(thread.worktree)?.bot}
                home={home}
                selected={selectedKey === key}
                open={open}
                toggle={tree.toggle}
                action={
                  moveAdditional ? (
                    <ThreadDoneButton
                      done={done}
                      label={[action, thread.paneTitle].join(' ')}
                      onClick={moveAdditional}
                    />
                  ) : canToggle ? (
                    <ThreadDoneButton
                      done={done}
                      label={[action, thread.paneTitle].join(' ')}
                      onClick={(event) => {
                        if (event.detail === 0 && document.activeElement === event.currentTarget) {
                          focusAfterMove.current = event.currentTarget
                        }
                        void toggleDone()
                      }}
                    />
                  ) : null
                }
              />
            )
            return editable ? (
              <ThreadMenu
                key={record.key}
                done={done}
                action={action}
                onToggle={canToggle ? toggleDone : undefined}
                disabled={!!deleting}
                onDelete={() => void deleteThread(thread)}
              >
                {card}
              </ThreadMenu>
            ) : (
              card
            )
          }}
        />
      )}
    </SidebarSectionSplit>
  )
}
