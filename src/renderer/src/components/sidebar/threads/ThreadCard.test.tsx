// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { THREADS } from '../../activity/sidebar/activity-inbox-v1-data-fixture'
import { buildThreadTree } from './thread-tree'
import { threadOwnState } from './thread-tree-state'
import { ThreadCard, ThreadDoneButton } from './ThreadCard'

afterEach(cleanup)

it('names the thread, its action and its state for screen readers', () => {
  const { open: rows } = buildThreadTree(
    THREADS.map((item) => ({
      item,
      key: item.paneKey,
      ids: [item.paneKey],
      state: threadOwnState(item),
      closed: false,
      unread: item.unread,
      at: item.latestTimestamp
    })),
    {},
    { filter: 'all', isCollapsed: () => false }
  )
  render(
    <TooltipProvider>
      {rows.map((row) => (
        <ThreadCard
          key={row.key}
          row={row}
          selected={false}
          open={() => {}}
          toggle={() => {}}
          action={
            <ThreadDoneButton
              done={false}
              label="Move to Done"
              title={row.item.paneTitle}
              onClick={() => {}}
            />
          }
        />
      ))}
    </TooltipProvider>
  )
  const names = screen.getAllByRole('button').map((button) => button.getAttribute('aria-label'))
  expect(names).toEqual(
    expect.arrayContaining([
      'Flaky terminal resize test, Claude, orca · terminal-resize, Agent finished · Unread',
      'Settings copy to sentence case, Gemini, orca · ui-polish, Agent finished',
      'Mobile tabs package, Codex, orca · mobile-tabs, Needs approval',
      'Audit the lockfile, Codex, orca · lockfile-audit, Unread, Failed',
      'Move to Done: Flaky terminal resize test'
    ])
  )
})
