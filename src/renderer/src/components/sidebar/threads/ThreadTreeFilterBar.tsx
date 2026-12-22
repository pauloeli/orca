import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useTranslate } from '@/i18n/use-translate'
import type { ThreadTreeFilter } from './thread-tree'

const isFilter = (value: string): value is ThreadTreeFilter =>
  value === 'all' || value === 'running' || value === 'attention' || value === 'failed'

export function ThreadTreeFilterBar({
  filter,
  onChange
}: {
  filter: ThreadTreeFilter
  onChange: (filter: ThreadTreeFilter) => void
}) {
  const t = useTranslate()
  const options = [
    ['all', t('threads.filterAll', 'All')],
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
        className="w-full"
      >
        {options.map(([value, label]) => (
          <ToggleGroupItem
            key={value}
            value={value}
            title={label}
            className="h-6 flex-auto px-1 text-2xs data-[state=on]:font-medium"
          >
            <span className="truncate">{label}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}
