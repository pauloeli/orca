import { useCallback, useMemo } from 'react'
import { useBots } from '@/lib/bot-catalog'
import { useBotGroups } from '@/lib/bot-group-list'
import { useRuntimeStatusByEnvironmentId } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import type { Bot } from '../../../../../shared/bot-types'
import { physicalWorkspaceOf } from '../../../../../shared/workspace/identity/person-workspace-key'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { getWorktreeHostIdentity } from '../../../../../shared/worktree/host-qualified-identity'
import type { Worktree } from '../../../../../shared/worktree/types'
import { findBotByWorkspace } from '../../bots/bot-workspace'
import {
  botOfFolders,
  selectFolderAncestorsByIdentity,
  useBotOwnerMatcher
} from '../../bots/use-worktree-bot'

/** Which bot each workspace belongs to, by its home, its parent folders or its owner stamp. */
export function useThreadBots() {
  const bots = useBots()
  const groups = useBotGroups()
  const statuses = useRuntimeStatusByEnvironmentId()
  const matchOwner = useBotOwnerMatcher(true)
  const ancestors = useAppStoreFields(
    [
      'worktreesByRepo',
      'worktreeLineageById',
      'crossStoreLineageByStoreKey',
      'ownLineageInstallationId',
      'removedRuntimeEnvironmentIds',
      'workspaceLineageByChildKey',
      'folderWorkspaces'
    ],
    (state) => selectFolderAncestorsByIdentity(state, statuses)
  )
  const groupHomes = useMemo(
    () => new Set<string>(groups.map((group) => folderWorkspaceKey(group.folderWorkspaceId))),
    [groups]
  )
  const placedBot = useCallback(
    (workspace: Worktree): { bot: Bot; home: boolean } | null => {
      const homeBot = findBotByWorkspace(bots, workspace.id, workspace.hostId)
      if (homeBot) {
        return { bot: homeBot, home: true }
      }
      const parents = bots.length > 0 && ancestors.get(getWorktreeHostIdentity(workspace))
      const bot = parents ? botOfFolders(parents, bots) : null
      return bot && { bot, home: false }
    },
    [bots, ancestors]
  )
  const isBotWorkspace = useCallback(
    (workspace: Worktree) =>
      groupHomes.has(physicalWorkspaceOf(workspace.id)) || placedBot(workspace) !== null,
    [groupHomes, placedBot]
  )
  const ownerOf = useCallback(
    (workspace: Worktree) => {
      const placed = placedBot(workspace)
      if (placed) {
        return placed
      }
      const stamp = matchOwner?.(workspace)
      const bot = stamp && bots.find((b) => b.id === stamp.botId && b.hostId === stamp.hostId)
      return bot ? { bot, home: false } : null
    },
    [placedBot, matchOwner, bots]
  )
  return { groups, isBotWorkspace, ownerOf }
}
