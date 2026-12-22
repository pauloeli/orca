import type { RefObject } from 'react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import type { Bot } from '../../../../../shared/bot-types'
import { projectGroupIdFromRepoId } from '../../../../../shared/folder-workspaces/folder-workspace-worktree'
import { THREAD_HOME_GROUP_PREFIX } from '../../../../../shared/folder-workspaces/thread-home'
import { isAdditionalRow } from './remembered-thread'
import { canMarkUnread } from './thread-unread'
import { canChangeDone } from './use-mark-thread-done'
import { ThreadCard, ThreadDoneButton } from './ThreadCard'
import { ThreadMenu } from './ThreadMenu'
import type { useThreadHistory } from './thread-history'
import type { SidebarThread } from './thread-record'
import type { ThreadTreeRow } from './thread-tree'
import type { useThreadTree } from './use-thread-tree'

/** A row with its Done action, on the row and in its menu. */
export function ThreadRow({
  row,
  listedDone,
  bot,
  selected,
  history,
  tree,
  open,
  markDone,
  deleting,
  onDelete,
  focusAfterMove
}: {
  row: ThreadTreeRow<SidebarThread>
  listedDone: boolean
  bot?: Bot
  selected: boolean
  history: ReturnType<typeof useThreadHistory>
  tree: ReturnType<typeof useThreadTree>
  open: (thread: SidebarThread) => void
  /** Marks the thread and every one below it done. */
  markDone: (thread: SidebarThread) => void
  deleting: string | null
  onDelete: (thread: SidebarThread) => Promise<void>
  /** The button a keyboard press moves away, so focus can follow. */
  focusAfterMove: RefObject<HTMLButtonElement | null>
}) {
  const t = useTranslate()
  const { item: thread } = row
  const record = thread.additional ? undefined : history.records.get(thread.paneKey)
  const done = record ? Boolean(record.done || record.archived) : listedDone
  const action = done
    ? t('threads.reopen', 'Reopen thread')
    : row.openBelow
      ? t('threads.moveToDoneBelow', 'Move to Done with its child threads')
      : t('threads.moveToDone', 'Move to Done')
  const editable = Boolean(record && history.canEdit(record.key) && deleting !== record.key)
  const canToggle =
    isAdditionalRow(thread) ||
    (canChangeDone(thread, history) && (!record || deleting !== record.key))

  const reopen = () => {
    if (isAdditionalRow(thread)) {
      tree.markDone(thread, false)
      return
    }
    void history
      .setDone(thread.paneKey, false)
      .catch(() => toast.error(t('threads.doneError', 'Could not save the thread status.')))
  }
  const toggleDone = () => (done ? reopen() : markDone(thread))
  return (
    <ThreadMenu
      done={done}
      action={action}
      onToggle={canToggle ? toggleDone : undefined}
      disabled={!!deleting}
      unread={row.unread}
      onRead={
        row.unread || canMarkUnread(thread) ? () => tree.setRead(thread, row.unread) : undefined
      }
      onDelete={editable ? () => void onDelete(thread) : undefined}
    >
      <ThreadCard
        row={row}
        bot={bot}
        home={projectGroupIdFromRepoId(thread.worktree.repoId)?.startsWith(
          THREAD_HOME_GROUP_PREFIX
        )}
        selected={selected}
        open={open}
        toggle={tree.toggle}
        found={row.matched ? tree.search.found?.get(row.key) : undefined}
        action={
          canToggle && (
            <ThreadDoneButton
              done={done}
              label={action}
              title={thread.paneTitle.trim()}
              onClick={(event) => {
                if (event.detail === 0 && document.activeElement === event.currentTarget) {
                  focusAfterMove.current = event.currentTarget
                }
                toggleDone()
              }}
            />
          )
        }
      />
    </ThreadMenu>
  )
}
