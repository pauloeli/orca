import { ThreadMenu } from './ThreadMenu'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { THREADS } from '../../activity/sidebar/activity-inbox-v1-data-fixture'
import { SidebarSectionHeader } from '../SidebarSectionHeader'
import { ThreadDisplayMenu } from './ThreadDisplayMenu'
import { NewThreadButton, ThreadDestinationPicker } from './ThreadDestinationPicker'
import { ThreadList } from './ThreadList'
import { buildThreadTree, type ThreadTreeInput, type ThreadTreeRow } from './thread-tree'
import { threadOwnState, type ThreadTreeState } from './thread-tree-state'
import { ThreadTreeFilterBar } from './ThreadTreeFilterBar'
import type { SidebarThread } from './thread-record'
import type { Bot } from '../../../../../shared/bot-types'
import { mascotAvatar } from '../../../../../shared/bot-avatar'
import { fixtureCos } from '../../../component-fixtures/fixture-bot-panel'
import { ThreadDoneButton, ThreadCard } from './ThreadCard'

const [first, ...rest] = THREADS.filter((thread) => thread.repo)
const home = {
  ...first,
  paneKey: 'home',
  repo: null,
  worktree: { ...first.worktree, displayName: 'Home' },
  paneTitle: 'New thread',
  latestEvent: null,
  currentAgentState: null,
  currentAgentEntry: null,
  paneEntry: undefined,
  responsePreview: '',
  unread: false,
  latestTimestamp: Date.now()
}

const completed = Array.from({ length: 128 }, (_, index) => ({
  ...rest[index % rest.length],
  paneTitle: [
    'Review the release notes',
    'Update onboarding copy',
    'Check the mobile layout',
    'Verify the lockfile'
  ][index % 4],
  paneKey: `done-${index}`,
  unread: false
}))

type Sample = (typeof THREADS)[number]

const samples = (
  threads: readonly Sample[],
  parents: Parameters<typeof buildThreadTree>[1] = {},
  folded?: string
) =>
  buildThreadTree(
    threads.map((item): ThreadTreeInput<SidebarThread> => ({
      item,
      key: item.paneKey,
      ids: [item.paneKey],
      state: threadOwnState(item),
      closed: false,
      at: item.latestTimestamp
    })),
    parents,
    { filter: 'all', isCollapsed: (key) => key === folded }
  ).open

const bots: Bot[] = (
  [
    ['Assistant', 'A1'],
    ['Implementer', 'B1'],
    ['Reviewer', 'D1'],
    ['Tester', 'E1'],
    ['Data', 'F1']
  ] as const
).map(([name, mascot]) => ({ ...fixtureCos, id: name, name, avatar: mascotAvatar(mascot) }))

function delegated(
  id: string,
  title: string,
  owner: string,
  state: ThreadTreeState,
  minutesAgo: number,
  seconds: number
): SidebarThread {
  const at = Date.now() - minutesAgo * 60_000
  const endedAt = state === 'running' ? undefined : at
  return {
    ...home,
    paneKey: id,
    paneTitle: title,
    latestTimestamp: at,
    remembered: { state, turn: { startedAt: (endedAt ?? Date.now()) - seconds * 1000, endedAt } },
    additional: {
      key: id,
      origin: 'bot',
      host: 'local',
      owner,
      ownsWorkspace: true,
      open: true,
      paneKeys: [id]
    }
  }
}

const by = (parent: string, at: number) => ({ parent, at, via: 'handoff' as const })

function treeFixture(folded?: string) {
  return defineFixture({
    width: 350,
    render: () => (
      <div className="flex h-110 flex-col bg-worktree-sidebar pb-2">
        <SidebarSectionHeader
          title="Threads"
          sectionId="threads"
          actions={
            <>
              <NewThreadButton busy={false} launch={() => {}} />
              <SamplePicker />
              <ThreadDisplayMenu />
            </>
          }
        />
        <ThreadTreeFilterBar unread={2} filter="all" onChange={() => {}} />
        <ThreadList
          threads={samples(
            [
              delegated('a', '32. Finished Orca threads stay visible', 'Assistant', 'done', 0, 9),
              delegated('b', 'Look into the Threads filter', 'Implementer', 'running', 2, 154),
              delegated('c', 'Authorize the code review', 'Reviewer', 'attention', 1, 20),
              delegated('d', 'Reproduce the problem', 'Tester', 'done', 3, 72),
              delegated('e', 'Build the local .dmg', 'Implementer', 'done', 16, 80),
              delegated('f', 'Compile', 'Implementer', 'running', 17, 80),
              delegated('g', 'Sign', 'Tester', 'attention', 18, 80),
              delegated('h', 'Package', 'Tester', 'done', 19, 80),
              delegated('i', '28. Next step of issue #13', 'Data', 'failed', 43, 5)
            ],
            {
              b: by('a', 3),
              c: by('b', 1),
              d: by('a', 2),
              f: by('e', 3),
              g: by('e', 2),
              h: by('g', 1)
            },
            folded
          )}
          doneThreads={[]}
          selectedKey="a"
          renderRow={(row) => sampleRow(row, row.key === 'a')}
        />
      </div>
    )
  })
}
export const tree = treeFixture('e')
export const treeOpen = treeFixture()

function sampleRow(row: ThreadTreeRow<SidebarThread>, selected: boolean = row.item === home) {
  const thread = row.item
  const done = thread.paneKey.startsWith('done-')
  return (
    <ThreadCard
      key={thread.paneKey}
      row={row}
      bot={thread.additional && bots.find((bot) => bot.name === thread.additional?.owner)}
      toggle={() => {}}
      home={thread === home}
      selected={selected}
      open={() => {}}
      action={
        <ThreadDoneButton
          done={done}
          label={done ? 'Reopen thread' : 'Move to Done'}
          title={thread.paneTitle}
          onClick={() => {}}
        />
      }
    />
  )
}

export const rows = defineFixture({
  width: 280,
  // Keyboard focus reveals the same action as hover.
  interact: (frame) =>
    frame.querySelectorAll<HTMLElement>('button[data-thread-target]')[1]?.focus(),
  render: () => (
    <div className="flex h-90 flex-col bg-worktree-sidebar pb-2">
      <SidebarSectionHeader
        title="Threads"
        sectionId="threads"
        actions={
          <>
            <NewThreadButton busy={false} launch={() => {}} />
            <SamplePicker />
            <ThreadDisplayMenu />
          </>
        }
      />
      <ThreadList
        threads={samples([home, first, ...rest])}
        doneThreads={samples(completed)}
        renderRow={(row) => sampleRow(row)}
      />
    </div>
  )
})

const longList = completed.map((_, i) => ({ ...rest[i % rest.length], paneKey: `active-${i}` }))
function limitedHeight(count: number) {
  return defineFixture({
    width: 280,
    render: () => (
      <div className="flex h-60 flex-col bg-worktree-sidebar pb-2">
        <SidebarSectionHeader title="Threads" sectionId="threads" actions={null} />
        <ThreadList
          threads={samples(longList)}
          doneThreads={samples(completed.slice(0, count))}
          renderRow={(row) => sampleRow(row)}
        />
      </div>
    )
  })
}
export const long = limitedHeight(128)
export const emptyDone = limitedHeight(0)

function singleThread(doneCount: number, expand = false) {
  return defineFixture({
    width: 280,
    interact: expand
      ? (frame) => frame.querySelector<HTMLElement>('button[aria-expanded]')?.click()
      : undefined,
    render: () => (
      <div className="flex h-60 flex-col bg-worktree-sidebar pb-2">
        <SidebarSectionHeader title="Threads" sectionId="threads" actions={null} />
        <ThreadList
          threads={samples([home])}
          doneThreads={samples(completed.slice(0, doneCount))}
          renderRow={(row) => sampleRow(row)}
        />
      </div>
    )
  })
}
export const single = singleThread(0)
export const expandedDone = singleThread(12, true)

const repos = [...new Set(THREADS.flatMap((thread) => thread.repo ?? []))]
const worktrees = [...new Set([first, ...rest].map((thread) => thread.worktree))]

function SamplePicker() {
  return (
    <ThreadDestinationPicker
      store={{
        repos,
        repoMap: new Map(repos.map((repo) => [repo.id, repo])),
        worktreesByRepo: Object.fromEntries(
          repos.map((repo) => [repo.id, worktrees.filter((tree) => tree.repoId === repo.id)])
        ),
        folderWorkspaces: [],
        projectGroups: []
      }}
      busy={false}
      isBot={() => false}
      launch={() => {}}
    />
  )
}

export const destinations = defineFixture({
  width: 360,
  interact: (frame) => frame.querySelector('button')?.click(),
  render: () => (
    <div className="flex h-80 justify-end bg-worktree-sidebar p-2">
      <SamplePicker />
    </div>
  )
})

export const threadMenu = defineFixture({
  width: 300,
  interact: (frame) => {
    const target = frame.querySelector('[data-thread-target]')
    target?.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 65,
        clientY: 34,
        button: 2
      })
    )
  },
  render: () => (
    <div className="h-48 bg-worktree-sidebar p-2">
      <ThreadMenu
        unread={false}
        done={false}
        action="Move to Done"
        onToggle={() => {}}
        onDelete={() => {}}
      >
        {samples([first]).map((row) => sampleRow(row))}
      </ThreadMenu>
    </div>
  )
})
