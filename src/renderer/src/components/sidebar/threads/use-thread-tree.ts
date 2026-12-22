import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { Worktree } from '../../../../../shared/worktree/types'
import type { ActivityThreadSnapshot } from '../../activity/threads/activity-thread-projection'
import type { AdditionalThreadOptions } from './additional-threads'
import { isAdditionalRow, rememberThread, type AdditionalRow } from './remembered-thread'
import { contextRows, delegationIds } from './thread-delegation-rows'
import { isMarkedDone, outdatedDoneMarks, setThreadDone } from './thread-done-marks'
import type { useThreadHistory } from './thread-history'
import { threadRowKey, type SidebarThread } from './thread-record'
import {
  buildThreadTree,
  openThreadsBelow,
  type ThreadTreeFilter,
  type ThreadTreeInput
} from './thread-tree'
import { threadTreeMemory } from './thread-tree-memory'
import { threadOwnState, threadTurn } from './thread-tree-state'
import { readDelegationsBelow, useThreadDelegations } from './use-thread-delegations'
import { isThreadUnread, setThreadRead } from './thread-unread'
import { useKeptUnreadRow, useThreadReads } from './use-thread-reads'
import { useHeldThreadOrder } from './use-held-thread-order'
import { useThreadSearch } from './use-thread-search'

type Store = ActivityThreadSnapshot['storeData']

export function useThreadTreeMemory() {
  const profile = useAppStoreKey('activeOrcaProfileId')
  const memory = threadTreeMemory(profile)
  useEffect(() => void memory.load(), [memory])
  return { memory, ...useSyncExternalStore(memory.subscribe, memory.getSnapshot) }
}

export function useThreadTree(
  history: ReturnType<typeof useThreadHistory>,
  additional: readonly AdditionalRow[],
  { memory, loaded, rows: remembered, closes, unreadSince }: ReturnType<typeof useThreadTreeMemory>,
  store: Store,
  options: Pick<AdditionalThreadOptions, 'bots' | 'delegated' | 'ownerOf' | 'labels'>,
  isBotWorkspace: (worktree: Worktree) => boolean,
  selectedKey: string | undefined,
  /** The bot and delegated rows, with those the display options hide. */
  listHidden: () => readonly AdditionalRow[]
) {
  const [filter, setFilterState] = useState<ThreadTreeFilter>('all')
  // A filter opens every branch that leads to a match; folding one then lasts as long as the filter.
  const [foldedInFilter, setFoldedInFilter] = useState<ReadonlySet<string>>(() => new Set())
  const reads = useThreadReads(unreadSince)
  const collapsedGroups = useAppStoreKey('collapsedGroups')

  useEffect(() => {
    if (loaded) {
      memory.remember(
        additional.flatMap(
          (row) =>
            rememberThread(row, remembered.get(row.additional.key), isThreadUnread(row, reads)) ??
            []
        )
      )
    }
  }, [additional, loaded, memory, remembered, reads])

  const { threads, doneThreads, closed: past } = history
  const own = useMemo(() => {
    const as = (closed: boolean) => (item: SidebarThread) => ({
      item,
      closed,
      ids: delegationIds(item)
    })
    return [
      ...threads.map(as(false)),
      ...past.threads.map(as(false)),
      ...doneThreads.map(as(true)),
      ...past.doneThreads.map(as(true))
    ]
  }, [threads, past.threads, doneThreads, past.doneThreads])
  const ids = useMemo(
    () => [...own.flatMap((row) => row.ids), ...additional.flatMap(delegationIds)],
    [own, additional]
  )
  const revision = useMemo(
    () =>
      additional
        .map((row) => `${row.additional.key}:${threadTurn(row).startedAt ?? 0}`)
        .toSorted()
        .join(),
    [additional]
  )
  const { parents, chats } = useThreadDelegations(ids, revision)

  useEffect(() => {
    if (loaded) {
      memory.reopen(outdatedDoneMarks(additional, closes, parents, remembered))
    }
  }, [additional, closes, loaded, memory, parents, remembered])

  const inputs = useMemo((): ThreadTreeInput<SidebarThread>[] => {
    const managed = (item: AdditionalRow) => ({
      item,
      closed: isMarkedDone(item, closes, parents),
      ids: delegationIds(item)
    })
    const context = contextRows(chats, new Set(ids), store, options, isBotWorkspace)
    return [
      ...own,
      ...additional.map(managed),
      ...context.map((item) => ({ ...managed(item), onlyParent: true }))
    ].map((row) => {
      const unread = isThreadUnread(row.item, reads)
      return {
        ...row,
        item: row.item.unread === unread ? row.item : { ...row.item, unread },
        key: threadRowKey(row.item),
        state: threadOwnState(row.item),
        unread,
        at: row.item.latestTimestamp
      }
    })
  }, [chats, ids, store, options, isBotWorkspace, own, additional, closes, parents, reads])
  const { kept, keepRow, dropRow } = useKeptUnreadRow(filter === 'unread', inputs, selectedKey)
  const setFilter = useCallback(
    (next: ThreadTreeFilter) => {
      setFilterState(next)
      dropRow()
      setFoldedInFilter(new Set())
    },
    [dropRow]
  )
  const { found, setQuery: searchFor, ...search } = useThreadSearch(inputs, history.records.get)
  const searching = found !== null
  // A search opens every branch that leads to a result; clearing it brings the folds back.
  const [foldedInSearch, setFoldedInSearch] = useState<ReadonlySet<string>>(() => new Set())
  const setQuery = useCallback(
    (query: string) => {
      searchFor(query)
      setFoldedInSearch(new Set())
    },
    [searchFor]
  )
  const order = useHeldThreadOrder(
    selectedKey === undefined ? null : JSON.stringify([selectedKey, filter, search.query])
  )
  const { held } = order
  const tree = useMemo(
    () =>
      buildThreadTree(inputs, parents, {
        filter,
        isCollapsed: (key) =>
          searching
            ? foldedInSearch.has(key)
            : filter === 'all'
              ? collapsedGroups.has(foldKey(key))
              : foldedInFilter.has(key),
        kept,
        held,
        ...(found && { isFound: (key: string) => found.has(key) })
      }),
    [
      inputs,
      parents,
      filter,
      collapsedGroups,
      foldedInFilter,
      found,
      searching,
      foldedInSearch,
      kept,
      held
    ]
  )
  order.keep(tree.order)
  useEffect(() => {
    if (loaded) {
      // Once listed as a parent it is a row like the others, so only the user moves it to Done.
      memory.remember(
        tree.open.flatMap(({ key, item }) =>
          isAdditionalRow(item) && !remembered.has(key)
            ? (rememberThread(item, undefined, false) ?? [])
            : []
        )
      )
    }
  }, [loaded, memory, remembered, tree.open])
  const toggle = useCallback(
    (key: string) => {
      const flip = (folded: ReadonlySet<string>) => folded.symmetricDifference(new Set([key]))
      if (searching) {
        setFoldedInSearch(flip)
        return
      }
      if (filter === 'all') {
        appStoreActions.toggleCollapsedGroup(foldKey(key))
        return
      }
      setFoldedInFilter(flip)
    },
    [filter, searching]
  )
  /**
   * Every chat below this one that is not done yet, whatever the list hides or never listed.
   * `complete` is false when only what the list knows could be read.
   */
  const openBelow = async (top: SidebarThread) => {
    const hidden = listHidden()
    const rowIds = [...own.flatMap((row) => row.ids), ...hidden.flatMap(delegationIds)]
    const tops = delegationIds(top)
    const read =
      tops.length > 0
        ? await readDelegationsBelow(tops, rowIds).catch((error) => {
            console.warn('Could not read the delegated chats', error)
            return null
          })
        : { parents, chats: {} }
    const known = read ?? { parents, chats }
    const every = { ...options, bots: true, delegated: true }
    const unlisted = contextRows(known.chats, new Set(rowIds), store, every, isBotWorkspace)
    const managed = [...hidden, ...unlisted].map((item) => ({
      item,
      closed: isMarkedDone(item, closes, known.parents),
      ids: delegationIds(item)
    }))
    const rows = [...own, ...managed].map((row) => ({
      ...row,
      item: { ...row.item, unread: isThreadUnread(row.item, reads) },
      key: threadRowKey(row.item),
      state: threadOwnState(row.item),
      at: row.item.latestTimestamp
    }))
    return {
      threads: openThreadsBelow<SidebarThread>(rows, known.parents, threadRowKey(top)),
      complete: read !== null
    }
  }
  return {
    ...tree,
    openBelow,
    filter,
    setFilter,
    toggle,
    search: { ...search, found, setQuery },
    keepRow,
    setRead: (row: SidebarThread, read: boolean) => {
      setThreadRead(row, read)
      const saved = row.additional && remembered.get(row.additional.key)
      if (saved) {
        memory.remember([{ ...saved, unread: !read }])
      }
    },
    /** Notes that the user is done with a bot or delegated chat, or wants it back. */
    markDone: (row: AdditionalRow, done: boolean) => {
      // The mark of a chat never listed would be dropped as a closed tab's.
      const unlisted = done && !remembered.has(row.additional.key)
      const saved = unlisted ? rememberThread(row, undefined, false) : null
      memory.remember(saved ? [saved] : [])
      setThreadDone(memory, row, done, additional)
    }
  }
}

const foldKey = (key: string) => `thread:${key}`
