import { useMemo, useSyncExternalStore } from 'react'
import {
  layoutFrameWorkspace,
  subscribeLayoutFrameWorkspaces
} from '@/runtime/workspace-layout/frames/layout-frame-workspaces'
import { useAppStore } from '@/store'
import { useShallow } from '@/store/shallow'
import type { AppState } from '@/store/types'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'

export type RoomTab = Pick<Tab, 'id' | 'entityId' | 'worktreeId' | 'executionHostId' | 'createdAt'>
type DrawnTabs = Pick<AppState, 'unifiedTabsByWorktree' | 'groupsByWorktree'>

export function selectRoomTabs({
  unifiedTabsByWorktree
}: Pick<AppState, 'unifiedTabsByWorktree'>): RoomTab[] {
  return Object.values(unifiedTabsByWorktree).flatMap((tabs) =>
    tabs.filter((tab) => tab.contentType === 'room')
  )
}

/** Rooms opened from another device; this window draws a workspace's tabs only once visited. */
export function unvisitedRoomTabs(
  groups: readonly Pick<BotGroup, 'hostId' | 'folderWorkspaceId'>[],
  { unifiedTabsByWorktree, groupsByWorktree }: DrawnTabs
): RoomTab[] {
  return groups.flatMap((group) => {
    const worktreeId = folderWorkspaceKey(group.folderWorkspaceId)
    if (
      group.hostId !== LOCAL_EXECUTION_HOST_ID ||
      worktreeId in unifiedTabsByWorktree ||
      worktreeId in groupsByWorktree
    ) {
      return []
    }
    return (layoutFrameWorkspace(worktreeId)?.tabs ?? [])
      .filter((tab) => tab.kind === 'room')
      .map(({ id, entityId, createdAt }) => ({
        id,
        entityId,
        worktreeId,
        executionHostId: LOCAL_EXECUTION_HOST_ID,
        createdAt
      }))
  })
}

export function useRoomTabs(groups: readonly BotGroup[]): RoomTab[] {
  const drawn = useAppStoreFields(['unifiedTabsByWorktree'], useShallow(selectRoomTabs))
  const readUnvisited = useMemo(() => {
    let key = '[]'
    let tabs: RoomTab[] = []
    // Frames that leave these tabs alone must not re-render the list.
    return () => {
      const next = unvisitedRoomTabs(groups, useAppStore.getState())
      const nextKey = JSON.stringify(next)
      if (nextKey !== key) {
        key = nextKey
        tabs = next
      }
      return tabs
    }
  }, [groups])
  const unvisited = useSyncExternalStore(subscribeLayoutFrameWorkspaces, readUnvisited)
  return useMemo(() => [...drawn, ...unvisited], [drawn, unvisited])
}
