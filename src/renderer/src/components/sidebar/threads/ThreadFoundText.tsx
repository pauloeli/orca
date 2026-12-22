import { useTranslate } from '@/i18n/use-translate'
import { threadSearchRanges } from '../../../../../shared/threads/thread-search'
import { splitBotSearchText } from '../../../../../shared/bots/bot-sidebar-search'
import type { ThreadFound } from './use-thread-search'

/** The text with every place the search found it marked. */
export function ThreadFoundText({ text, phrase }: { text: string; phrase?: string }) {
  if (!phrase) {
    return text
  }
  return splitBotSearchText(text, threadSearchRanges(text, phrase)).map((part, index) =>
    part.marked ? (
      <mark
        key={index}
        className="rounded-[3px] bg-search-match/45 px-0.5 text-foreground dark:bg-search-match/25"
      >
        {part.text}
      </mark>
    ) : (
      part.text
    )
  )
}

/** Where the search found the row when its title alone does not say. */
export function ThreadFoundLine({ found }: { found: ThreadFound }) {
  const t = useTranslate()
  if (!found.line) {
    return null
  }
  const { field, text } = found.line
  return (
    <span
      aria-hidden
      data-thread-found={field}
      className="mt-0.5 flex min-h-4 items-center gap-1 text-2xs text-muted-foreground"
    >
      <span className="shrink-0">
        {field === 'description'
          ? t('threads.foundDescription', 'Description')
          : t('threads.foundContent', 'Content')}
      </span>
      <span>·</span>
      <span className="min-w-0 truncate">
        <ThreadFoundText text={text} phrase={found.phrase} />
      </span>
    </span>
  )
}
