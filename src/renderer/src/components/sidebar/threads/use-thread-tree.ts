import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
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
import {
  rememberThread,
  tablessThread,
  threadContent,
  type AdditionalRow
} from './remembered-thread'
import type { useThreadHistory } from './thread-history'
import { threadRowKey, type SidebarThread } from './thread-record'
import { buildThreadTree, type ThreadTreeFilter, type ThreadTreeInput } from './thread-tree'
import { threadTreeMemory } from './thread-tree-memory'
import { threadOwnState, threadTurn } from './thread-tree-state'
import { useThreadDelegations } from './use-thread-delegations'

type Store = ActivityThreadSnapshot['storeData']

/** A closed tab lingers until the main process drops it, so only a tab open after this counts as reopened. */
const CLOSE_SETTLES_MS = 5000

export function useThreadTreeMemory() {
  const profile = useAppStoreKey('activeOrcaProfileId')
  const memory = threadTreeMemory(profile)
  useEffect(() => void memory.load(), [memory])
  return { memory, ...useSyncExternalStore(memory.subscribe, memory.getSnapshot) }
}

const contentOf = (row: AdditionalRow) => threadContent({ ...row, tabId: row.tab.id })

function delegationIds(thread: SidebarThread): string[] {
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

/** Closed by the user, with no turn running or started since. */
function isUserClosed(row: AdditionalRow, closes: ReadonlyMap<string, number>) {
  const closedAt = closes.get(contentOf(row))
  const state = threadOwnState(row)
  return (
    closedAt !== undefined &&
    !row.additional.open &&
    state !== 'running' &&
    state !== 'attention' &&
    (threadTurn(row).startedAt ?? 0) <= closedAt
  )
}

/** Bot and delegated chats that handed work to a listed one but were never listed here themselves. */
function contextRows(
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
            paneKeys: [paneKey]
          }
        },
        worktree,
        store.repos
      )
    ]
  })
}

export function useThreadTree(
  history: ReturnType<typeof useThreadHistory>,
  additional: readonly AdditionalRow[],
  { memory, loaded, rows: remembered, closes }: ReturnType<typeof useThreadTreeMemory>,
  store: Store,
  options: Pick<AdditionalThreadOptions, 'bots' | 'delegated' | 'ownerOf' | 'labels'>,
  isBotWorkspace: (worktree: Worktree) => boolean
) {
  const [filter, setFilterState] = useState<ThreadTreeFilter>('all')
  // A filter opens every branch that leads to a match; folding one then lasts as long as the filter.
  const [foldedInFilter, setFoldedInFilter] = useState<ReadonlySet<string>>(() => new Set())
  const collapsedGroups = useAppStoreKey('collapsedGroups')
  const setFilter = useCallback((next: ThreadTreeFilter) => {
    setFilterState(next)
    setFoldedInFilter(new Set())
  }, [])

  useEffect(() => {
    if (loaded) {
      memory.remember(
        additional.flatMap((row) => rememberThread(row, remembered.get(row.additional.key)) ?? [])
      )
      memory.reopen(
        additional.flatMap((row) => {
          const closedAt = closes.get(contentOf(row))
          return row.additional.open && closedAt && Date.now() - closedAt > CLOSE_SETTLES_MS
            ? [contentOf(row)]
            : []
        })
      )
    }
  }, [additional, closes, loaded, memory, remembered])

  const { threads, doneThreads, closed: past } = history
  const listed = useMemo(() => {
    const own = (closed: boolean) => (item: SidebarThread) => ({
      item,
      closed,
      ids: delegationIds(item)
    })
    return [
      ...threads.map(own(false)),
      ...past.threads.map(own(false)),
      ...doneThreads.map(own(true)),
      ...past.doneThreads.map(own(true)),
      ...additional.map((item) => ({
        item,
        closed: isUserClosed(item, closes),
        ids: delegationIds(item)
      }))
    ]
  }, [threads, past.threads, doneThreads, past.doneThreads, additional, closes])
  const ids = useMemo(() => listed.flatMap((row) => row.ids), [listed])
  const revision = useMemo(
    () =>
      additional
        .map((row) => `${row.additional.key}:${threadTurn(row).startedAt ?? 0}`)
        .toSorted()
        .join(),
    [additional]
  )
  const { parents, chats } = useThreadDelegations(ids, revision)

  const inputs = useMemo((): ThreadTreeInput<SidebarThread>[] => {
    const context = contextRows(chats, new Set(ids), store, options, isBotWorkspace).map(
      (item) => ({ item, closed: true, ids: delegationIds(item) })
    )
    return [...listed, ...context].map((row) => ({
      ...row,
      key: threadRowKey(row.item),
      state: threadOwnState(row.item),
      at: row.item.latestTimestamp
    }))
  }, [chats, ids, store, options, isBotWorkspace, listed])
  const tree = useMemo(
    () =>
      buildThreadTree(inputs, parents, {
        filter,
        isCollapsed: (key) =>
          filter === 'all' ? collapsedGroups.has(foldKey(key)) : foldedInFilter.has(key)
      }),
    [inputs, parents, filter, collapsedGroups, foldedInFilter]
  )
  const toggle = useCallback(
    (key: string) => {
      if (filter === 'all') {
        appStoreActions.toggleCollapsedGroup(foldKey(key))
        return
      }
      setFoldedInFilter((folded) => folded.symmetricDifference(new Set([key])))
    },
    [filter]
  )
  /** Moves a bot or delegated chat with no tab to Done, or back; null where neither applies. */
  const doneToggle = (row: AdditionalRow, done: boolean): (() => void) | null => {
    const content = contentOf(row)
    if (done) {
      return closes.has(content) ? () => memory.reopen([content]) : null
    }
    const state = threadOwnState(row)
    const moves =
      !row.additional.open &&
      state !== 'running' &&
      state !== 'attention' &&
      remembered.has(row.additional.key) &&
      !isUserClosed(row, closes)
    return moves ? () => memory.close(content) : null
  }
  return { ...tree, filter, setFilter, toggle, doneToggle }
}

const foldKey = (key: string) => `thread:${key}`
