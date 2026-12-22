import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useTranslate } from '@/i18n/use-translate'
import type { ThreadTreeFilter } from './thread-tree'
import { UnreadCount } from './ThreadTreeMarks'

const isFilter = (value: string): value is ThreadTreeFilter =>
  value === 'all' ||
  value === 'unread' ||
  value === 'running' ||
  value === 'attention' ||
  value === 'failed'

export function ThreadTreeFilterBar({
  filter,
  unread,
  onChange
}: {
  filter: ThreadTreeFilter
  unread: number
  onChange: (filter: ThreadTreeFilter) => void
}) {
  const t = useTranslate()
  const options = [
    ['all', t('threads.filterAll', 'All')],
    ['unread', t('threads.filterUnread', 'Unread')],
    ['running', t('threads.filterRunning', 'Running')],
    ['attention', t('threads.filterAttention', 'Attention')],
    ['failed', t('threads.filterFailed', 'Failures')]
  ] as const
  return (
    <div className="shrink-0 px-2 pb-1.5">
      <ToggleGroup
        type="single"
        variant="segmented-pill"
        density="compact"
        size="xs"
        value={filter}
        aria-label={t('threads.filter', 'Filter threads')}
        // Clicking the chosen one again reports no value.
        onValueChange={(next) => isFilter(next) && onChange(next)}
        // Long labels take a second line in a narrow sidebar rather than lose their ends.
        className="w-full flex-wrap"
      >
        {options.map(([value, label]) => (
          <ToggleGroupItem
            key={value}
            value={value}
            title={label}
            aria-label={value === 'unread' && unread > 0 ? `${label}, ${unread}` : label}
            className="h-6 min-w-fit flex-auto gap-1 px-1 text-2xs data-[state=on]:font-medium"
          >
            {label}
            {value === 'unread' && unread > 0 && <UnreadCount count={unread} />}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}
