import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react'
import { useComposedRefs } from 'radix-ui/internal'
import { VirtualizedList } from '@/components/ui/virtualized-list'
import { useShallow } from '@/store/shallow'
import { DoneHeader } from './ThreadCard'
import type { SidebarThread } from './thread-record'
import type { ThreadTreeRow } from './thread-tree'
import { cn } from '@/lib/class-names'

const DONE_HEADER_HEIGHT_PX = 36 // h-7 plus pt-2
type Row = ThreadTreeRow<SidebarThread>
const empty: readonly Row[] = []

// Keep virtualizer keys and measurements stable when a ping changes content but not order.
function useStableRows(rows: readonly Row[]) {
  const keys = useShallow((list: readonly Row[]) => list.map((row) => row.key))(rows)
  const current = useMemo(() => new Map(rows.map((row) => [row.key, row])), [rows])
  return { keys, current }
}

export function ThreadList({
  threads,
  doneThreads,
  selectedKey,
  renderRow,
  listRef,
  emptyLabel
}: {
  threads: readonly Row[]
  doneThreads: readonly Row[]
  selectedKey?: string
  renderRow: (row: Row, done: boolean) => ReactNode
  listRef?: Ref<HTMLDivElement>
  /** Shown instead of rows, when a filter leaves none. */
  emptyLabel?: string
}) {
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null)
  const ref = useComposedRefs(setScroller, listRef)
  const active = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = useState(false)
  const savedTop = useRef<number | null>(null)
  const count = doneThreads.length
  const hasDone = count > 0
  const openRows = useStableRows(threads)
  const doneRows = useStableRows(expanded ? doneThreads : empty)
  if (!hasDone && expanded) {
    setExpanded(false)
  }
  useLayoutEffect(() => {
    if (!scroller || !active.current) {
      return
    }
    if (expanded && hasDone) {
      scroller.scrollTo({ top: active.current.offsetHeight })
    } else if (savedTop.current !== null) {
      scroller.scrollTo({ top: savedTop.current })
      savedTop.current = null
    }
  }, [expanded, hasDone, scroller])

  const list = ({ keys, current }: ReturnType<typeof useStableRows>, done = false) => (
    <VirtualizedList
      rows={keys}
      getRowKey={(key) => key}
      activeRowKey={selectedKey}
      revealActiveRowOnKeyChangeOnly
      scrollElement={scroller}
      scrollPaddingStart={done ? DONE_HEADER_HEIGHT_PX : 0}
      scrollPaddingEnd={done ? 0 : DONE_HEADER_HEIGHT_PX}
      estimateRowHeightPx={50}
      renderRow={(key) => {
        const row = current.get(key)
        return row ? renderRow(row, done) : null
      }}
    />
  )
  return (
    <div ref={ref} className="worktree-sidebar-scrollbar min-h-0 scroll-py-9 overflow-y-auto pl-1">
      <div ref={active}>
        {threads.length === 0 && emptyLabel ? (
          <p className="px-3 py-2 text-xs text-muted-foreground">{emptyLabel}</p>
        ) : (
          list(openRows)
        )}
      </div>
      <div
        className={cn(
          'sticky top-0 bottom-0 z-10 pt-2',
          expanded && hasDone
            ? 'bg-worktree-sidebar'
            : 'bg-linear-to-b from-transparent to-worktree-sidebar to-[0.5rem]'
        )}
      >
        <DoneHeader
          count={count}
          expanded={expanded && hasDone}
          onToggle={() => {
            if (!expanded) {
              savedTop.current = scroller?.scrollTop ?? 0
            }
            setExpanded(!expanded)
          }}
        />
      </div>
      {expanded && hasDone && list(doneRows, true)}
    </div>
  )
}
