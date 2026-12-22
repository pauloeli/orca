import type { ReactNode } from 'react'
import { Check, Mail, MailOpen, RotateCcw, Trash2 } from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { useTranslate } from '@/i18n/use-translate'

export function ThreadMenu({
  disabled,
  children,
  done,
  action,
  onToggle,
  unread,
  onRead,
  onDelete
}: {
  disabled?: boolean
  children: ReactNode
  done: boolean
  action: string
  /** Absent while the row cannot be marked done or reopened. */
  onToggle?: () => void
  unread: boolean
  /** Switches between read and unread; absent when there is no answer to read. */
  onRead?: () => void
  /** Only the user's own threads can be deleted here. */
  onDelete?: () => void
}) {
  const t = useTranslate()
  const Icon = done ? RotateCcw : Check
  const ReadIcon = unread ? MailOpen : Mail
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div>{children}</div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem disabled={!onToggle} onSelect={onToggle}>
          <Icon />
          {action}
        </ContextMenuItem>
        {onRead && (
          <ContextMenuItem onSelect={onRead}>
            <ReadIcon />
            {unread
              ? t('threads.markRead', 'Mark as read')
              : t('threads.markUnread', 'Mark as unread')}
          </ContextMenuItem>
        )}
        {onDelete && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem disabled={disabled} variant="destructive" onSelect={onDelete}>
              <Trash2 />
              {t('threads.delete', 'Delete thread')}
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  )
}
