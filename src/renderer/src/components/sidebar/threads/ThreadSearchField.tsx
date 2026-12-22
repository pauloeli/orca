import { useRef } from 'react'
import { CircleX, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'

export function ThreadSearchField({
  query,
  onChange,
  results,
  pending,
  unreadable
}: {
  query: string
  onChange: (query: string) => void
  /** Null when nothing is searched. */
  results: number | null
  pending: boolean
  /** Chats whose conversation could not be read. */
  unreadable: number
}) {
  const t = useTranslate()
  const input = useRef<HTMLInputElement>(null)
  const label = t('threads.searchThreads', 'Search threads')
  return (
    <div className="shrink-0 px-2 pb-1.5" data-thread-search="">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={input}
          type="search"
          value={query}
          aria-label={label}
          placeholder={label}
          density="compact"
          inset="leadingIcon"
          adornment={query ? 'trailing' : 'none'}
          className="focus-visible:border-blue-600 focus-visible:ring-1 focus-visible:ring-blue-600/40 dark:focus-visible:border-blue-400 dark:focus-visible:ring-blue-400/40 [&::-webkit-search-cancel-button]:hidden"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && query && !isImeOwnedKeyboardEvent(event)) {
              event.preventDefault()
              event.stopPropagation()
              onChange('')
            }
          }}
        />
        {query && (
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            aria-label={t('threads.clearSearch', 'Clear search')}
            className="absolute top-1/2 right-1 -translate-y-1/2"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onChange('')
              input.current?.focus()
            }}
          >
            <CircleX className="size-4 fill-muted-foreground stroke-worktree-sidebar" />
          </Button>
        )}
      </div>
      {results !== null && (
        <div className="px-0.5 pt-1.5 text-2xs text-muted-foreground" role="status">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate">
              {t('threads.searchFields', 'Title, description and content')}
            </span>
            <span className="shrink-0 tabular-nums">
              {pending
                ? t('threads.searching', 'Searching…')
                : t('threads.resultCount', '{{count}} results', {
                    count: results,
                    defaultValue_one: '{{count}} result'
                  })}
            </span>
          </div>
          {unreadable > 0 && !pending && (
            <p className="pt-0.5">
              {t(
                'threads.searchUnreadable',
                'The content of {{count}} conversations could not be read.',
                {
                  count: unreadable,
                  defaultValue_one: 'The content of {{count}} conversation could not be read.'
                }
              )}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
