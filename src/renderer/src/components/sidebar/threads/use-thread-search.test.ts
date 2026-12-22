import { expect, it } from 'vitest'
import type { SidebarThread } from './thread-record'
import { foundThreads } from './use-thread-search'

const row = (key: string, paneTitle: string) => ({ key, item: { paneTitle } as SidebarThread })

it('says where each row was found: its title first, then its description, then its content', () => {
  const rows = [
    row('title', 'Configuração do Orca'),
    row('description', 'Montar a lista'),
    row('content', 'Persistência'),
    row('nowhere', 'Anotações')
  ]
  const answer = {
    phrase: 'configuracao',
    matches: {
      title: { content: 'a configuração' },
      description: { description: 'rever a Configuração' },
      content: { content: '…a configuração continua' }
    }
  }
  expect([...foundThreads('configuracao', rows, answer)]).toEqual([
    ['title', { phrase: 'configuracao' }],
    [
      'description',
      { phrase: 'configuracao', line: { field: 'description', text: 'rever a Configuração' } }
    ],
    [
      'content',
      { phrase: 'configuracao', line: { field: 'content', text: '…a configuração continua' } }
    ]
  ])
  // The lines still on screen drop out as soon as the words typed since no longer fit them.
  expect([...foundThreads('configuracao x', rows, answer)]).toEqual([])
})
