import { describe, expect, it } from 'bun:test'
import type { UncoveredUrlLine } from '../types.js'
import { listUncoveredUrlLines } from './coverage.js'

const source = `import type { RawUrl, ReadUrl } from 'trousse'
import { hooks } from './hooks.js'

export const readLink = (element: Element): RawUrl | undefined => {
  return element.getAttribute('href') as RawUrl
}

export const readImage = (src: string, baseUrl: string) => {
  return hooks.repairAndResolveUrl(src, baseUrl)
}

export const isFeed = (
  url: ReadUrl,
) => {
  return url.endsWith('.xml')
}
`

const sources = { 'src/links.ts': source }

describe('listUncoveredUrlLines', () => {
  it('should list a hook call no test ran', () => {
    const lcov =
      'SF:src/links.ts\nDA:4,1\nDA:5,1\nDA:8,1\nDA:9,0\nDA:12,1\nDA:15,1\nend_of_record\n'
    const expected: Array<UncoveredUrlLine> = [
      { file: 'src/links.ts', line: 9, text: 'return hooks.repairAndResolveUrl(src, baseUrl)' },
    ]

    expect(listUncoveredUrlLines({ lcov, sources })).toEqual(expected)
  })

  it('should list a RawUrl reader whose body no test ran', () => {
    const lcov =
      'SF:src/links.ts\nDA:4,1\nDA:5,0\nDA:8,1\nDA:9,1\nDA:12,1\nDA:15,1\nend_of_record\n'
    const expected: Array<UncoveredUrlLine> = [
      {
        file: 'src/links.ts',
        line: 4,
        text: 'export const readLink = (element: Element): RawUrl | undefined => {',
      },
      { file: 'src/links.ts', line: 5, text: `return element.getAttribute('href') as RawUrl` },
    ]

    expect(listUncoveredUrlLines({ lcov, sources })).toEqual(expected)
  })

  it('should judge a wrapped parameter by the first line it runs', () => {
    const lcov =
      'SF:src/links.ts\nDA:4,1\nDA:5,1\nDA:8,1\nDA:9,1\nDA:12,1\nDA:15,0\nend_of_record\n'
    const expected: Array<UncoveredUrlLine> = [
      { file: 'src/links.ts', line: 13, text: 'url: ReadUrl,' },
    ]

    expect(listUncoveredUrlLines({ lcov, sources })).toEqual(expected)
  })

  it('should list nothing when every url line ran', () => {
    const lcov =
      'SF:src/links.ts\nDA:4,1\nDA:5,1\nDA:8,1\nDA:9,1\nDA:12,1\nDA:15,1\nend_of_record\n'

    expect(listUncoveredUrlLines({ lcov, sources })).toHaveLength(0)
  })

  it('should skip a file the sources leave out', () => {
    const lcov = 'SF:src/other.ts\nDA:1,0\nend_of_record\n'

    expect(listUncoveredUrlLines({ lcov, sources })).toHaveLength(0)
  })
})
