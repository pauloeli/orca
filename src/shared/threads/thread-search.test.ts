import { describe, expect, it } from 'vitest'
import { threadSearchExcerpt, threadSearchPhrase, threadSearchRanges } from './thread-search'

const marked = (text: string, query: string) =>
  threadSearchRanges(text, threadSearchPhrase(query)).map(({ start, end }) =>
    text.slice(start, end)
  )

describe('thread search', () => {
  it('ignores case and accents on either side, in composed or decomposed text', () => {
    expect(marked('Execução e EXECUCAO', 'execução')).toEqual(['Execução', 'EXECUCAO'])
    const decomposed = 'Revisa\u0303o'
    expect(marked(decomposed, 'revisao')).toEqual([decomposed])
    expect(threadSearchPhrase('  Ação \n nova ')).toBe('acao nova')
  })

  it('cuts one line around the first match and says where it was cut', () => {
    const text = `${'antes '.repeat(20)}ao reiniciar o\n\nÓrca, a lista${' depois'.repeat(60)}`
    const excerpt = threadSearchExcerpt(text, 'orca')
    expect(excerpt).toMatch(/^…(antes )?ao reiniciar o Órca, a lista depois.*…$/)
    expect(threadSearchExcerpt('Revisar filtros do Orca', 'orca')).toBe('Revisar filtros do Orca')
  })

  it('finds nothing for an empty phrase or a text without it', () => {
    expect(threadSearchExcerpt('Orca', '')).toBeNull()
    expect(threadSearchExcerpt('Orca', 'baleia')).toBeNull()
  })
})
