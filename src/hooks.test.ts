import { describe, expect, it } from 'bun:test'
import {
  composeUrlHooks,
  parseBuiltUrl,
  parseMatchedUrl,
  parseResolvedUrl,
  toBuiltUrl,
  toRawUrl,
} from './hooks.js'
import { sleep } from './timers.js'
import type {
  BuiltUrl,
  MatchedUrl,
  MatchUrlFn,
  RawUrl,
  RepairUrlFn,
  ResolvedUrl,
  ResolveUrlFn,
  UrlHookThrowInfo,
} from './types/hooks.js'
import { collapseSlashRuns } from './urls.js'

type ReadMissingKeyFn = (url: string | undefined) => MatchedUrl
type ReadKeyTwiceFn = (url: MatchedUrl) => MatchedUrl

const schemeRelativeRegex = /^\/\//

describe('composeUrlHooks', () => {
  const baseUrl = 'https://example.org/blog/'

  const throwingHook = (): never => {
    throw new Error('The url hook failed')
  }

  // biome-ignore lint/plugin/noDoubleCast: A caller can pass an async hook the sync type allows.
  const asyncRepairUrlFn = ((url: string) => Promise.resolve(url)) as unknown as RepairUrlFn
  // biome-ignore lint/plugin/noDoubleCast: A caller can pass an async hook the sync type allows.
  const asyncResolveUrlFn = ((url: string) => Promise.resolve(url)) as unknown as ResolveUrlFn
  // biome-ignore lint/plugin/noDoubleCast: A caller can pass an async hook the sync type allows.
  const rejectingRepairUrlFn = (() => {
    return Promise.reject(new Error('The url hook failed'))
  }) as unknown as RepairUrlFn
  // biome-ignore lint/plugin/noDoubleCast: A caller can pass a hook answering a non-native promise.
  const thenableRepairUrlFn = (() => {
    // biome-ignore lint/suspicious/noThenProperty: The hook answers a non-native promise.
    return { then: (_resolve: unknown, reject: (error: Error) => void) => reject(new Error('x')) }
  }) as unknown as RepairUrlFn

  const rethrow = (error: unknown): never => {
    throw error
  }

  const ignore = (): void => {}

  it('should repair a missing scheme colon before resolving', () => {
    const value = 'http//example.com/feed.xml'
    const expected = 'http://example.com/feed.xml'
    const { resolveUrl } = composeUrlHooks({})

    expect<string | undefined>(resolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should resolve a relative link against the base', () => {
    const value = 'feed.xml'
    const expected = 'https://example.org/blog/feed.xml'
    const { resolveUrl } = composeUrlHooks({})

    expect<string | undefined>(resolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should resolve a protocol-relative link over https', () => {
    const value = '//cdn.example.com/a.png'
    const expected = 'https://cdn.example.com/a.png'
    const { resolveUrl } = composeUrlHooks({})

    expect<string | undefined>(resolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop a link of another scheme', () => {
    const value = 'mailto:editor@example.com'
    const expected = undefined
    const { resolveUrl } = composeUrlHooks({})

    expect<string | undefined>(resolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop an empty link', () => {
    const value = ''
    const expected = undefined
    const { resolveUrl } = composeUrlHooks({})

    expect<string | undefined>(resolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop a blank link', () => {
    const value = '  '
    const expected = undefined
    const { resolveUrl } = composeUrlHooks({})

    expect<string | undefined>(resolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should repair a link once', () => {
    const value = 'https://example.com/a'
    const expected = 'https://example.com/a/repaired'
    const appendingRepairUrlFn: RepairUrlFn = (url) => `${url}/repaired`
    const { resolveUrl } = composeUrlHooks({ repairUrlFn: appendingRepairUrlFn })

    expect<string | undefined>(resolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should resolve the input of a throwing repairUrlFn', () => {
    const value = 'https://example.com/a?b=1&amp;c=2'
    const expected = 'https://example.com/a?b=1&amp;c=2'
    const { resolveUrl } = composeUrlHooks({ repairUrlFn: throwingHook, onThrow: ignore })

    expect<string | undefined>(resolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should keep an absolute url a throwing resolveUrlFn was handed', () => {
    const value = 'https://example.com/feed.xml'
    const expected = 'https://example.com/feed.xml'
    const { resolveUrl } = composeUrlHooks({ resolveUrlFn: throwingHook, onThrow: ignore })

    expect<string | undefined>(resolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop a relative url a throwing resolveUrlFn was handed', () => {
    const value = '/feed.xml'
    const expected = undefined
    const { resolveUrl } = composeUrlHooks({ resolveUrlFn: throwingHook, onThrow: ignore })

    expect<string | undefined>(resolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop a resolveUrlFn answer of another scheme', () => {
    const value = '/feed.xml'
    const expected = undefined
    const { resolveUrl } = composeUrlHooks({ resolveUrlFn: () => 'javascript:alert(1)' })

    expect<string | undefined>(resolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should report a throwing repairUrlFn with the url it was handed', () => {
    const value = 'https://example.com/feed.xml'
    const reports: Array<UrlHookThrowInfo> = []
    const { resolveUrl } = composeUrlHooks({
      repairUrlFn: throwingHook,
      onThrow: (_error, info) => reports.push(info),
    })
    const expected: Array<UrlHookThrowInfo> = [{ hook: 'repairUrlFn', url: value }]

    resolveUrl(value, baseUrl)

    expect(reports).toEqual(expected)
  })

  it('should report a throwing resolveUrlFn with the repaired url', () => {
    const value = 'httpss://example.com/feed.xml'
    const reports: Array<UrlHookThrowInfo> = []
    const { resolveUrl } = composeUrlHooks({
      resolveUrlFn: throwingHook,
      onThrow: (_error, info) => reports.push(info),
    })
    const expected: Array<UrlHookThrowInfo> = [
      { hook: 'resolveUrlFn', url: 'https://example.com/feed.xml' },
    ]

    resolveUrl(value, baseUrl)

    expect(reports).toEqual(expected)
  })

  it('should resolve the input of an async repairUrlFn', () => {
    const value = '/feed.xml'
    const { resolveUrl } = composeUrlHooks({
      repairUrlFn: asyncRepairUrlFn,
      onThrow: ignore,
    })
    const expected = 'https://example.org/feed.xml'

    expect<string | undefined>(resolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop the answer of an async resolveUrlFn', () => {
    const value = 'https://example.com/feed.xml'
    const { resolveUrl } = composeUrlHooks({
      resolveUrlFn: asyncResolveUrlFn,
      onThrow: ignore,
    })

    expect(resolveUrl(value, baseUrl)).toBeUndefined()
  })

  it('should report an async resolveUrlFn that fulfills', () => {
    const value = 'https://example.com/feed.xml'
    const reports: Array<UrlHookThrowInfo> = []
    const { resolveUrl } = composeUrlHooks({
      resolveUrlFn: asyncResolveUrlFn,
      onThrow: (_error, info) => reports.push(info),
    })
    const expected: Array<UrlHookThrowInfo> = [{ hook: 'resolveUrlFn', url: value }]

    resolveUrl(value, baseUrl)

    expect(reports).toEqual(expected)
  })

  it('should report an async repairUrlFn that rejects once', async () => {
    const value = 'https://example.com/feed.xml'
    const reports: Array<UrlHookThrowInfo> = []
    const { resolveUrl } = composeUrlHooks({
      repairUrlFn: rejectingRepairUrlFn,
      onThrow: (_error, info) => reports.push(info),
    })
    const expected: Array<UrlHookThrowInfo> = [{ hook: 'repairUrlFn', url: value }]

    resolveUrl(value, baseUrl)
    await sleep(0)

    expect(reports).toEqual(expected)
  })

  it('should report a thenable repairUrlFn answer', async () => {
    const value = 'https://example.com/feed.xml'
    const reports: Array<UrlHookThrowInfo> = []
    const { resolveUrl } = composeUrlHooks({
      repairUrlFn: thenableRepairUrlFn,
      onThrow: (_error, info) => reports.push(info),
    })
    const expected: Array<UrlHookThrowInfo> = [{ hook: 'repairUrlFn', url: value }]

    resolveUrl(value, baseUrl)
    await sleep(0)

    expect(reports).toEqual(expected)
  })

  it('should let a sync throw reach the caller when no onThrow is set', () => {
    const value = 'https://example.com/feed.xml'
    const { resolveUrl } = composeUrlHooks({ repairUrlFn: throwingHook })
    const throwing = () => resolveUrl(value, baseUrl)

    expect(throwing).toThrow('The url hook failed')
  })

  it('should let a promise answer reach the caller when no onThrow is set', () => {
    const value = 'https://example.com/feed.xml'
    const { resolveUrl } = composeUrlHooks({ repairUrlFn: asyncRepairUrlFn })
    const throwing = () => resolveUrl(value, baseUrl)

    expect(throwing).toThrow('repairUrlFn returned a promise')
  })

  it('should let a rethrowing onThrow reach the caller on a promise answer', () => {
    const value = 'https://example.com/feed.xml'
    const { resolveUrl } = composeUrlHooks({
      repairUrlFn: rejectingRepairUrlFn,
      onThrow: rethrow,
    })
    const throwing = () => resolveUrl(value, baseUrl)

    expect(throwing).toThrow('repairUrlFn returned a promise')
  })

  it('should call a rethrowing onThrow once on a promise answer', () => {
    const value = 'https://example.com/feed.xml'
    const reports: Array<UrlHookThrowInfo> = []
    const { resolveUrl } = composeUrlHooks({
      repairUrlFn: asyncRepairUrlFn,
      onThrow: (error, info) => {
        reports.push(info)
        throw error
      },
    })
    const expected: Array<UrlHookThrowInfo> = [{ hook: 'repairUrlFn', url: value }]

    try {
      resolveUrl(value, baseUrl)
    } catch {}

    expect(reports).toEqual(expected)
  })

  it('should drop the link repairUrlFn answers with an empty string', () => {
    const value = 'https://example.com/feed.xml'
    const { resolveUrl } = composeUrlHooks({ repairUrlFn: () => '' })

    expect(resolveUrl(value, baseUrl)).toBeUndefined()
  })

  it('should drop a link that repairs to a blank string', () => {
    const value = '&#32;'
    const { resolveUrl } = composeUrlHooks({})

    expect(resolveUrl(value, baseUrl)).toBeUndefined()
  })

  it('should drop a link that repairs to a blank string before a custom resolveUrlFn', () => {
    const value = '&#32;'
    const { resolveUrl } = composeUrlHooks({
      resolveUrlFn: (url, baseUrl) => new URL(url, baseUrl).href,
    })

    expect(resolveUrl(value, baseUrl)).toBeUndefined()
  })

  it('should drop an empty url before a custom resolveUrlFn', () => {
    const value = ''
    const { resolveUrl } = composeUrlHooks({
      resolveUrlFn: (url, baseUrl) => new URL(url, baseUrl).href,
    })

    expect(resolveUrl(value, baseUrl)).toBeUndefined()
  })

  it('should drop a blank url before a custom resolveUrlFn', () => {
    const value = '  '
    const { resolveUrl } = composeUrlHooks({
      resolveUrlFn: (url, baseUrl) => new URL(url, baseUrl).href,
    })

    expect(resolveUrl(value, baseUrl)).toBeUndefined()
  })

  it('should drop a link made only of C0 controls', () => {
    const value = '\x01\x02'
    const { resolveUrl } = composeUrlHooks({})

    expect(resolveUrl(value, baseUrl)).toBeUndefined()
  })

  it('should drop a url made only of C0 controls before a custom resolveUrlFn', () => {
    const value = '\x01\x02'
    const { resolveUrl } = composeUrlHooks({
      resolveUrlFn: (url, baseUrl) => new URL(url, baseUrl).href,
    })

    expect(resolveUrl(value, baseUrl)).toBeUndefined()
  })

  it('should keep a link whose C0 controls surround a path', () => {
    const value = '\x01feed.xml\x02'
    const { resolveUrl } = composeUrlHooks({})
    const expected = 'https://example.org/blog/feed.xml'

    expect<string | undefined>(resolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should compare the url as it is when matchUrlFn answers with a blank string', () => {
    const value = '/feed.xml'
    const { matchUrl } = composeUrlHooks({ matchUrlFn: () => ' ' })
    const expected = 'https://example.org/feed.xml'

    expect<string>(matchUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop the url when cleanUrlFn answers with an empty string', () => {
    const value = 'https://example.com/feed.xml'
    const { cleanUrl } = composeUrlHooks({ cleanUrlFn: () => '' })
    const expected = undefined

    expect<string | undefined>(cleanUrl(value)).toBe(expected)
  })

  it('should drop the url when cleanUrlFn answers with undefined', () => {
    const value = 'https://example.com/feed.xml'
    const { cleanUrl } = composeUrlHooks({ cleanUrlFn: () => undefined })
    const expected = undefined

    expect<string | undefined>(cleanUrl(value)).toBe(expected)
  })

  it('should drop the url when cleanUrlFn answers with only blank characters', () => {
    const value = 'https://example.com/feed.xml'
    const { cleanUrl } = composeUrlHooks({ cleanUrlFn: () => ' \t\u00a0\ufeff' })
    const expected = undefined

    expect<string | undefined>(cleanUrl(value)).toBe(expected)
  })

  it('should drop the url when cleanUrlFn answers with only control characters', () => {
    const value = 'https://example.com/feed.xml'
    const { cleanUrl } = composeUrlHooks({ cleanUrlFn: () => '\u0000\u0001' })
    const expected = undefined

    expect<string | undefined>(cleanUrl(value)).toBe(expected)
  })

  it('should answer with a cleanUrlFn result that has blank edges as written', () => {
    const value = 'https://example.com/feed.xml?utm_source=feed'
    const { cleanUrl } = composeUrlHooks({ cleanUrlFn: () => ' https://example.com/feed.xml ' })
    const expected = ' https://example.com/feed.xml '

    expect<string | undefined>(cleanUrl(value)).toBe(expected)
  })

  it('should compose the default hooks when called without any', () => {
    const value = 'feed.xml'
    const { resolveUrl } = composeUrlHooks()
    const expected = 'https://example.org/blog/feed.xml'

    expect<string | undefined>(resolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should keep the url when no matchUrlFn is set', () => {
    const value = 'https://example.com//feed.xml'
    const { matchUrl } = composeUrlHooks({})
    const expected = 'https://example.com//feed.xml'

    expect<string>(matchUrl(value)).toBe(expected)
  })

  it('should answer with the matchUrlFn result', () => {
    const value = 'https://example.com//feed.xml'
    const { matchUrl } = composeUrlHooks({ matchUrlFn: collapseSlashRuns })
    const expected = 'https://example.com/feed.xml'

    expect<string>(matchUrl(value)).toBe(expected)
  })

  it('should keep the url a throwing matchUrlFn was handed', () => {
    const value = 'https://example.com//feed.xml'
    const { matchUrl } = composeUrlHooks({ matchUrlFn: throwingHook, onThrow: ignore })
    const expected = 'https://example.com//feed.xml'

    expect<string>(matchUrl(value)).toBe(expected)
  })

  it('should answer with the cleanUrlFn result', () => {
    const value = 'https://example.com/feed.xml?utm_source=feed'
    const { cleanUrl } = composeUrlHooks({ cleanUrlFn: (url) => url.split('?')[0] })
    const expected = 'https://example.com/feed.xml'

    expect<string | undefined>(cleanUrl(value)).toBe(expected)
  })

  it('should keep the url a throwing cleanUrlFn was handed', () => {
    const value = 'https://example.com/feed.xml?utm_source=feed'
    const { cleanUrl } = composeUrlHooks({ cleanUrlFn: throwingHook, onThrow: ignore })
    const expected = 'https://example.com/feed.xml?utm_source=feed'

    expect<string | undefined>(cleanUrl(value)).toBe(expected)
  })

  it('should keep the url when no cleanUrlFn is set', () => {
    const value = 'https://example.com/feed.xml?utm_source=feed'
    const { cleanUrl } = composeUrlHooks({})
    const expected = 'https://example.com/feed.xml?utm_source=feed'

    expect<string | undefined>(cleanUrl(value)).toBe(expected)
  })

  it('should clean a relative url repaired and resolved', () => {
    const value = 'feed.xml?a=1&amp;b=2'
    const { cleanUrl } = composeUrlHooks({ cleanUrlFn: (url) => `${url}#cleaned` })
    const expected = 'https://example.org/blog/feed.xml?a=1&b=2#cleaned'

    expect<string | undefined>(cleanUrl(value, baseUrl)).toBe(expected)
  })

  it('should answer cleanUrl with the resolved url when no cleanUrlFn is set', () => {
    const value = 'feed.xml?a=1&amp;b=2'
    const { cleanUrl } = composeUrlHooks()
    const expected = 'https://example.org/blog/feed.xml?a=1&b=2'

    expect<string | undefined>(cleanUrl(value, baseUrl)).toBe(expected)
  })

  it('should clean a link resolveUrlFn refuses as published', () => {
    const value = 'mailto:editor@example.com?subject=a&amp;body=b'
    const { cleanUrl } = composeUrlHooks({ cleanUrlFn: (url) => `${url}#cleaned` })
    const expected = 'mailto:editor@example.com?subject=a&amp;body=b#cleaned'

    expect<string | undefined>(cleanUrl(value, baseUrl)).toBe(expected)
  })

  it('should repair a link within the page before it is cleaned', () => {
    const value = '&#35;note'
    const { cleanUrl } = composeUrlHooks({ cleanUrlFn: (url) => `${url}-cleaned` })
    const expected = '#note-cleaned'

    expect<string | undefined>(cleanUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop the space in front of a link within the page', () => {
    const value = ' #note'
    const { cleanUrl } = composeUrlHooks()
    const expected = '#note'

    expect<string | undefined>(cleanUrl(value, baseUrl)).toBe(expected)
  })

  it('should clean a link within the page behind a control character', () => {
    const value = '\u0001#note'
    const { cleanUrl } = composeUrlHooks()
    const expected = '#note'

    expect<string | undefined>(cleanUrl(value, baseUrl)).toBe(expected)
  })

  it('should clean a link within the page behind a space no repair trims', () => {
    const value = ' #note'
    const { unrepaired } = composeUrlHooks()
    const expected = '#note'

    expect<string | undefined>(unrepaired.cleanUrl(value, baseUrl)).toBe(expected)
  })

  it('should answer a string with no missing url when passed on as a function', () => {
    const values = ['https://example.com/feed.xml']
    const { matchUrl } = composeUrlHooks()
    const readKeys = <TKey>(read: (url: string) => TKey): Array<TKey> => {
      return values.map((url) => read(url))
    }
    const keys: Array<MatchedUrl> = readKeys(matchUrl)

    expect<Array<string>>(keys).toEqual(values)
  })

  it('should refuse a composed hook as a function that never answers undefined', () => {
    const value: string | undefined = undefined
    // @ts-expect-error A missing url answers undefined.
    const readKey: ReadMissingKeyFn = composeUrlHooks().matchUrl

    expect(readKey(value)).toBeUndefined()
  })

  it('should refuse a composed hook as a function that reads a compare key', () => {
    const value = 'https://example.com/feed.xml' as MatchedUrl
    // @ts-expect-error A compare key is never matched again.
    const readKey: ReadKeyTwiceFn = composeUrlHooks().matchUrl

    expect(readKey(value)).toBe(value)
  })

  it('should clean a link within the page without resolving it', () => {
    const value = '#note'
    const { cleanUrl } = composeUrlHooks({ cleanUrlFn: (url) => `${url}-cleaned` })
    const expected = '#note-cleaned'

    expect<string | undefined>(cleanUrl(value, baseUrl)).toBe(expected)
  })

  it('should clean a link within the page when resolveUrlFn throws without a base', () => {
    const value = '#note'
    const { cleanUrl } = composeUrlHooks({
      resolveUrlFn: (url, base) => new URL(url, base).href,
    })

    expect<string | undefined>(cleanUrl(value)).toBe(value)
  })

  it('should resolve a relative url that ends in a fragment', () => {
    const value = 'post#note'
    const { cleanUrl } = composeUrlHooks()
    const expected = 'https://example.org/blog/post#note'

    expect<string | undefined>(cleanUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop a url from the output when repairUrlFn answers with an empty string', () => {
    const value = 'https://example.com/feed.xml'
    const { cleanUrl } = composeUrlHooks({ repairUrlFn: () => '' })
    const expected = undefined

    expect<string | undefined>(cleanUrl(value, baseUrl)).toBe(expected)
  })

  it('should match a relative url repaired and resolved', () => {
    const value = 'feed.xml?a=1&amp;b=2'
    const { matchUrl } = composeUrlHooks({ matchUrlFn: (url) => `${url}#matched` })
    const expected = 'https://example.org/blog/feed.xml?a=1&b=2#matched'

    expect<string>(matchUrl(value, baseUrl)).toBe(expected)
  })

  it('should match a link resolveUrlFn refuses as repaired', () => {
    const value = 'mailto:editor@example.com?subject=a&amp;body=b'
    const { matchUrl } = composeUrlHooks({ matchUrlFn: (url) => `${url}#matched` })
    const expected = 'mailto:editor@example.com?subject=a&body=b#matched'

    expect<string>(matchUrl(value, baseUrl)).toBe(expected)
  })

  it('should give a url repairUrlFn answers blank an empty compare key', () => {
    const value = 'https://example.com/feed.xml'
    const { matchUrl } = composeUrlHooks({ repairUrlFn: () => ' ', matchUrlFn: () => 'matched' })
    const expected = ''

    expect<string>(matchUrl(value, baseUrl)).toBe(expected)
  })

  it('should match through cleanUrlFn when no matchUrlFn is set', () => {
    const value = 'https://example.com/feed.xml?utm_source=feed'
    const { matchUrl } = composeUrlHooks({ cleanUrlFn: (url) => url.split('?')[0] })
    const expected = 'https://example.com/feed.xml'

    expect<string>(matchUrl(value)).toBe(expected)
  })

  it('should leave cleanUrlFn out of matching when matchUrlFn is set', () => {
    const value = 'https://example.com//feed.xml?utm_source=feed'
    const { matchUrl } = composeUrlHooks({
      matchUrlFn: collapseSlashRuns,
      cleanUrlFn: (url) => url.split('?')[0],
    })
    const expected = 'https://example.com/feed.xml?utm_source=feed'

    expect<string>(matchUrl(value)).toBe(expected)
  })

  it('should compare the url as it is when the cleanUrlFn it falls back to drops it', () => {
    const value = 'https://example.com/feed.xml'
    const { matchUrl } = composeUrlHooks({ cleanUrlFn: () => undefined })
    const expected = 'https://example.com/feed.xml'

    expect<string>(matchUrl(value)).toBe(expected)
  })

  it('should report a cleanUrlFn that throws while matching as cleanUrlFn', () => {
    const value = 'https://example.com/feed.xml'
    const reports: Array<UrlHookThrowInfo> = []
    const { matchUrl } = composeUrlHooks({
      cleanUrlFn: throwingHook,
      onThrow: (_error, info) => reports.push(info),
    })
    const expected: Array<UrlHookThrowInfo> = [{ hook: 'cleanUrlFn', url: value }]

    matchUrl(value)

    expect(reports).toEqual(expected)
  })

  it('should compare the url as it is when matchUrlFn answers with no string', () => {
    const value = 'https://example.com/feed.xml'
    // biome-ignore lint/plugin/noDoubleCast: A caller without types can answer with anything.
    const matchUrlFn = (() => undefined) as unknown as MatchUrlFn
    const { matchUrl } = composeUrlHooks({ matchUrlFn })
    const expected = 'https://example.com/feed.xml'

    expect<string>(matchUrl(value)).toBe(expected)
  })

  it('should drop the url when resolveUrlFn answers with no string', () => {
    const value = 'https://example.com/feed.xml'
    // biome-ignore lint/plugin/noDoubleCast: A caller without types can answer with anything.
    const resolveUrlFn = (() => 5) as unknown as ResolveUrlFn
    const { resolveUrl } = composeUrlHooks({ resolveUrlFn })

    expect(resolveUrl(value)).toBeUndefined()
  })

  it('should drop the url when repairUrlFn answers with no string', () => {
    const value = 'https://example.com/feed.xml'
    // biome-ignore lint/plugin/noDoubleCast: A caller without types can answer with anything.
    const repairUrlFn = (() => undefined) as unknown as RepairUrlFn
    const { resolveUrl } = composeUrlHooks({ repairUrlFn })

    expect(resolveUrl(value)).toBeUndefined()
  })

  describe('a missing url', () => {
    it('should answer repairUrl with undefined', () => {
      const value = undefined
      const { repairUrl } = composeUrlHooks()

      expect(repairUrl(value, baseUrl)).toBeUndefined()
    })

    it('should answer resolveUrl with undefined', () => {
      const value = undefined
      const { resolveUrl } = composeUrlHooks()

      expect(resolveUrl(value, baseUrl)).toBeUndefined()
    })

    it('should answer matchUrl with undefined', () => {
      const value = undefined
      const { matchUrl } = composeUrlHooks()

      expect(matchUrl(value, baseUrl)).toBeUndefined()
    })

    it('should answer cleanUrl with undefined', () => {
      const value = undefined
      const { cleanUrl } = composeUrlHooks()

      expect(cleanUrl(value, baseUrl)).toBeUndefined()
    })

    it('should answer undefined for null', () => {
      const value = null
      const { matchUrl } = composeUrlHooks()

      expect(matchUrl(value, baseUrl)).toBeUndefined()
    })

    it('should call no hook', () => {
      const value: string | undefined = undefined
      const { cleanUrl } = composeUrlHooks({ repairUrlFn: throwingHook })

      expect(cleanUrl(value)).toBeUndefined()
    })
  })

  describe('resolveTypedUrl', () => {
    const { resolveTypedUrl } = composeUrlHooks()

    it('should add https to a bare host', () => {
      const value = 'example.com/feed'
      const expected = 'https://example.com/feed'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should add the given scheme to a bare host', () => {
      const value = 'example.com/feed'
      const expected = 'http://example.com/feed'

      expect<string | undefined>(resolveTypedUrl(value, 'http')).toBe(expected)
    })

    it('should keep the scheme a url names over the given one', () => {
      const value = 'https://example.com/feed'
      const expected = 'https://example.com/feed'

      expect<string | undefined>(resolveTypedUrl(value, 'http')).toBe(expected)
    })

    it('should repair a broken scheme before adding one', () => {
      const value = 'http//example.com/feed'
      const expected = 'http://example.com/feed'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should read a feed scheme as https', () => {
      const value = 'feed://example.com/rss'
      const expected = 'https://example.com/rss'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should read a feed scheme as the given scheme', () => {
      const value = 'feed://example.com/rss'
      const expected = 'http://example.com/rss'

      expect<string | undefined>(resolveTypedUrl(value, 'http')).toBe(expected)
    })

    it('should read a scheme-relative url as the given scheme', () => {
      const value = '//example.com/feed'
      const expected = 'http://example.com/feed'

      expect<string | undefined>(resolveTypedUrl(value, 'http')).toBe(expected)
    })

    it('should keep the scheme repairUrlFn picks for a scheme-relative url', () => {
      const value = '//example.com/feed'
      const expected = 'http://example.com/feed'
      const hooks = composeUrlHooks({
        repairUrlFn: (url) => url.replace(schemeRelativeRegex, 'http://'),
      })

      expect<string | undefined>(hooks.resolveTypedUrl(value)).toBe(expected)
    })

    it('should add https to a host whose query holds a url', () => {
      const value = 'www.example.com?url=https://example.org/post'
      const expected = 'https://www.example.com?url=https://example.org/post'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should add https to a host behind a stray dot', () => {
      const value = '.www.example.com/episode.mp3'
      const expected = 'https://www.example.com/episode.mp3'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should drop a mail address', () => {
      const value = 'editor@example.com'

      expect(resolveTypedUrl(value)).toBeUndefined()
    })

    it('should keep the user a url with a scheme names', () => {
      const value = 'https://user:password@example.com/feed'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(value)
    })

    it('should drop a path relative to the parent directory', () => {
      const value = '../example.com/feed'

      expect(resolveTypedUrl(value)).toBeUndefined()
    })

    const hiddenSchemeUrls = [
      '&#32;feed://example.com/rss',
      '\u0085feed://example.com/rss',
      '.feed://example.com/rss',
      '&#47;&#47;example.com/rss',
    ]

    it.each(hiddenSchemeUrls)('should read %s as the given scheme', (value) => {
      const expected = 'http://example.com/rss'

      expect<string | undefined>(resolveTypedUrl(value, 'http')).toBe(expected)
    })

    it('should keep the port of a scheme-relative url read as http', () => {
      const value = '//example.com:443/feed'
      const expected = 'http://example.com:443/feed'

      expect<string | undefined>(resolveTypedUrl(value, 'http')).toBe(expected)
    })

    it('should drop a url of another scheme behind an encoded space', () => {
      const value = '%20mailto:editor@example.com'

      expect(resolveTypedUrl(value)).toBeUndefined()
    })

    it('should read a feed scheme behind an encoded space', () => {
      const value = '%20feed://example.com/rss'
      const expected = 'https://example.com/rss'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should read a feed scheme behind a dot and a space', () => {
      const value = '. feed://example.com/rss'
      const expected = 'http://example.com/rss'

      expect<string | undefined>(resolveTypedUrl(value, 'http')).toBe(expected)
    })

    it('should read a feed scheme behind a dot and an encoded space', () => {
      const value = '.%20feed://example.com/rss'
      const expected = 'https://example.com/rss'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should add the given scheme to a scheme-relative url behind a dot and a space', () => {
      const value = '. //example.com/rss'
      const expected = 'http://example.com/rss'

      expect<string | undefined>(resolveTypedUrl(value, 'http')).toBe(expected)
    })

    it('should read a feed scheme with no slashes', () => {
      const value = 'feed:example.com/rss'
      const expected = 'https://example.com/rss'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should read a podcast scheme with no slashes', () => {
      const value = 'pcast:example.com/rss'
      const expected = 'https://example.com/rss'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should give a feed scheme with no slashes the given scheme', () => {
      const value = 'feed:example.com/rss'
      const expected = 'http://example.com/rss'

      expect<string | undefined>(resolveTypedUrl(value, 'http')).toBe(expected)
    })

    it('should keep the port behind a feed scheme with no slashes', () => {
      const value = 'feed:example.com:8080/rss'
      const expected = 'https://example.com:8080/rss'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should unwrap an escaped url behind a feed scheme', () => {
      const value = 'feed:https%3A%2F%2Fexample.com%2Frss'
      const expected = 'https://example.com/rss'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should drop a url of another scheme behind a feed scheme', () => {
      const value = 'feed:mailto:editor@example.com'

      expect(resolveTypedUrl(value)).toBeUndefined()
    })

    it('should leave a reference behind the host to the repair of the caller', () => {
      const value = 'https://example.com/?a=1&amp;b=2'
      const { resolveTypedUrl } = composeUrlHooks({ repairUrlFn: (url) => url })

      expect<string | undefined>(resolveTypedUrl(value)).toBe(value)
    })

    it('should drop a zero-width space in front of a url', () => {
      const value = '\u200bhttps://example.com/feed'
      const expected = 'https://example.com/feed'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should drop an encoded zero-width space in front of a url', () => {
      const value = '%E2%80%8Bhttps://example.com/feed'
      const expected = 'https://example.com/feed'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should drop a control character in front of a url', () => {
      const value = '\u0000feed://example.com/rss'
      const expected = 'https://example.com/rss'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should drop a word joiner in front of a bare host', () => {
      const value = '\u2060example.com/feed'
      const expected = 'https://example.com/feed'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should drop the direction marks around a url', () => {
      const value = '\u202Ahttps://example.com/feed\u202C'
      const expected = 'https://example.com/feed'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should drop a direction isolate in front of a bare host', () => {
      const value = '\u2066example.com/feed'
      const expected = 'https://example.com/feed'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should drop an encoded direction mark in front of a url', () => {
      const value = '%E2%80%AAhttps://example.com/feed'
      const expected = 'https://example.com/feed'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should drop a soft hyphen in front of a url', () => {
      const value = '\u00ADhttps://example.com/feed'
      const expected = 'https://example.com/feed'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should drop a zero-width space behind a url', () => {
      const value = 'https://example.com/feed\u200b'
      const expected = 'https://example.com/feed'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    const invisibleTails = ['&#8203;', '&#x200B;', '&amp;#8203;', '&nbsp;', '&#8203;\u200b&nbsp;']

    it.each(invisibleTails)(
      'should drop a reference to an invisible character behind a url: %s',
      (tail) => {
        const value = `https://example.com/feed${tail}`
        const expected = 'https://example.com/feed'

        expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
      },
    )

    const visibleTails = ['&amp;', '&copy;', '%C3%A9', '%2F', '%09', '%3D%0A', '%E2%80%8C']

    it.each(visibleTails)(
      'should leave a tail that can be data to the repair of the caller: %s',
      (tail) => {
        const value = `https://example.com/?page=1${tail}`
        const { resolveTypedUrl } = composeUrlHooks({ repairUrlFn: (url) => url })

        expect<string | undefined>(resolveTypedUrl(value)).toBe(value)
      },
    )

    it('should drop an invisible character at the end of a url escaped whole', () => {
      const value = 'https%3A%2F%2Fexample.com%2Ffeed%E2%80%8B'
      const expected = 'https://example.com/feed'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should keep a percent escape at the end of a url escaped whole', () => {
      const value = 'https%3A%2F%2Fexample.com%2F%3Fdelimiter%3D%2509'
      const expected = 'https://example.com/?delimiter=%09'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should drop a long run of escaped zero-width spaces behind a url', () => {
      const value = `https://example.com/feed${'&#8203;'.repeat(100_000)}`
      const expected = 'https://example.com/feed'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should read a url with a long run of escaped zero-width spaces inside', () => {
      const value = `https://example.com/${'%E2%80%8B'.repeat(100_000)}x`

      expect(resolveTypedUrl(value)).toBeDefined()
    })

    it('should add the given scheme to a scheme-relative url with a reference in its host', () => {
      const value = '//www&#46;example.com/feed'
      const expected = 'http://www.example.com/feed'

      expect<string | undefined>(resolveTypedUrl(value, 'http')).toBe(expected)
    })

    it('should read a reference to a slash behind a scheme-relative host', () => {
      const value = '//example.com&#47;feed'
      const expected = 'http://example.com/feed'

      expect<string | undefined>(resolveTypedUrl(value, 'http')).toBe(expected)
    })

    it('should read a url with a long run of zero-width spaces inside', () => {
      const value = `https://example.com/${'\u200b'.repeat(200_000)}x`

      expect(resolveTypedUrl(value)).toBeDefined()
    })

    it('should add https to a host behind an encoded space', () => {
      const value = '%20www.example.com/episode.mp3'
      const expected = 'https://www.example.com/episode.mp3'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should add https to a url escaped behind its host', () => {
      const value = 'example.com%2Fshow%2Fepisode.mp3'
      const expected = 'https://example.com/show/episode.mp3'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should ignore the blank characters around a url', () => {
      const value = ' feed://example.com/rss\n'
      const expected = 'https://example.com/rss'

      expect<string | undefined>(resolveTypedUrl(value)).toBe(expected)
    })

    it('should drop a url of another scheme', () => {
      const value = 'mailto:editor@example.com'

      expect(resolveTypedUrl(value)).toBeUndefined()
    })

    it('should drop a path', () => {
      const value = '/feed.xml'

      expect(resolveTypedUrl(value)).toBeUndefined()
    })

    it('should drop a blank url', () => {
      const value = ' '

      expect(resolveTypedUrl(value)).toBeUndefined()
    })

    it('should drop a missing url', () => {
      const value = undefined

      expect(resolveTypedUrl(value)).toBeUndefined()
    })

    it('should drop a url repairUrlFn answers blank for', () => {
      const value = 'example.com/feed'
      const hooks = composeUrlHooks({ repairUrlFn: () => '' })

      expect(hooks.resolveTypedUrl(value)).toBeUndefined()
    })

    it('should drop a url resolveUrlFn refuses', () => {
      const value = 'example.com/feed'
      const hooks = composeUrlHooks({ resolveUrlFn: () => undefined })

      expect(hooks.resolveTypedUrl(value)).toBeUndefined()
    })
  })

  describe('unrepaired', () => {
    it('should resolve a url without repairing it', () => {
      const value = '/feed.xml?a=1&amp;b=2'
      const { unrepaired } = composeUrlHooks()
      const expected = 'https://example.org/feed.xml?a=1&amp;b=2'

      expect<string | undefined>(unrepaired.resolveUrl(value, baseUrl)).toBe(expected)
    })

    it('should match a url without repairing it', () => {
      const value = 'https://example.com//feed.xml?a=1&amp;b=2'
      const { unrepaired } = composeUrlHooks({ matchUrlFn: collapseSlashRuns })
      const expected = 'https://example.com/feed.xml?a=1&amp;b=2'

      expect<string>(unrepaired.matchUrl(value)).toBe(expected)
    })

    it('should drop a url resolveUrlFn refuses', () => {
      const value = 'https://example.com/feed.xml'
      const { unrepaired } = composeUrlHooks({ resolveUrlFn: () => undefined })

      expect(unrepaired.resolveUrl(value)).toBeUndefined()
    })

    it('should not call the repairUrlFn of the caller', () => {
      const value = 'https://example.com/feed.xml'
      const { unrepaired } = composeUrlHooks({ repairUrlFn: throwingHook })
      const expected = 'https://example.com/feed.xml'

      expect<string | undefined>(unrepaired.cleanUrl(value)).toBe(expected)
    })
  })

  it('should report a throwing repairUrlFn every time a hook runs it', () => {
    const value = 'https://example.com/feed.xml'
    const reports: Array<UrlHookThrowInfo> = []
    const { cleanUrl, matchUrl } = composeUrlHooks({
      repairUrlFn: throwingHook,
      onThrow: (_error, info) => reports.push(info),
    })
    const expected: Array<UrlHookThrowInfo> = [
      { hook: 'repairUrlFn', url: value },
      { hook: 'repairUrlFn', url: value },
    ]

    cleanUrl(value)
    matchUrl(value)

    expect(reports).toEqual(expected)
  })

  it('should keep a server answer as written when repairUrlFn returns its input', () => {
    const value = 'https://example.com/feed.xml?a=1&amp;b=2'
    const { cleanUrl } = composeUrlHooks({ repairUrlFn: (url) => url })
    const expected = 'https://example.com/feed.xml?a=1&amp;b=2'

    expect<string | undefined>(cleanUrl(value)).toBe(expected)
  })

  it('should take a resolved url again and answer with the same url', () => {
    const value = 'http//example.com/a?q=&amp;lt;b' as RawUrl
    const { cleanUrl, resolveUrl } = composeUrlHooks()
    const resolved = resolveUrl(value, baseUrl) ?? ''
    const expected = 'http://example.com/a?q=<b'

    expect<string | undefined>(cleanUrl(resolved, baseUrl)).toBe(expected)
  })

  it('should take a repaired url as matchUrl input', () => {
    const value = '/feed.xml' as RawUrl
    const { matchUrl, repairUrl } = composeUrlHooks()
    const repaired = repairUrl(value, baseUrl)
    const expected = 'https://example.org/feed.xml'

    expect<string>(matchUrl(repaired, baseUrl)).toBe(expected)
  })

  it('should take a built url as resolveUrl input', () => {
    const value = toBuiltUrl('https://example.com/embed/abc')
    const { resolveUrl } = composeUrlHooks()
    const expected = 'https://example.com/embed/abc'

    expect<string | undefined>(resolveUrl(value)).toBe(expected)
  })

  it('should refuse a matched url as matchUrl input', () => {
    const value = 'https://example.com//feed.xml'
    const { matchUrl } = composeUrlHooks({ matchUrlFn: collapseSlashRuns })
    const matched = matchUrl(value)
    // @ts-expect-error A compare key is never matched again.
    const twice = matchUrl(matched)
    const expected = 'https://example.com/feed.xml'

    expect<string>(twice).toBe(expected)
  })

  it('should answer cleanUrl with a plain string, since cleanUrlFn can answer anything', () => {
    const value = 'https://example.com/feed.xml?utm_source=feed'
    const { cleanUrl } = composeUrlHooks({ cleanUrlFn: () => 'feed.xml' })
    const cleaned = cleanUrl(value)
    // @ts-expect-error A cleaned url is no resolved url.
    const pathname = parseResolvedUrl(cleaned)?.pathname
    const expected = undefined

    expect(pathname).toBe(expected)
  })

  it('should take a plain string as matchUrl input', () => {
    const value = 'https://example.com//feed.xml'
    const { matchUrl } = composeUrlHooks({ matchUrlFn: collapseSlashRuns })
    const expected = 'https://example.com/feed.xml'

    expect<string>(matchUrl(value)).toBe(expected)
  })

  it('should refuse a matched url as cleanUrl input', () => {
    const value = 'https://example.com/feed.xml?utm_source=feed'
    const { cleanUrl, matchUrl } = composeUrlHooks()
    const matched = matchUrl(value)
    // @ts-expect-error A compare key is never written out.
    const cleaned = cleanUrl(matched)
    const expected = 'https://example.com/feed.xml?utm_source=feed'

    expect<string | undefined>(cleaned).toBe(expected)
  })
})

describe('parseResolvedUrl', () => {
  it('should parse a resolved url', () => {
    const value = 'https://example.com/feed.xml' as ResolvedUrl
    const hostname = parseResolvedUrl(value)?.hostname
    const expected = 'example.com'

    expect(hostname).toBe(expected)
  })

  it('should return undefined for undefined', () => {
    const value = undefined
    const expected = undefined

    expect(parseResolvedUrl(value)).toBe(expected)
  })

  it('should refuse a string no hook resolved', () => {
    const value = 'https://example.com/feed.xml'
    // @ts-expect-error A raw string never reaches a parse without the url hooks.
    const hostname = parseResolvedUrl(value)?.hostname
    const expected = 'example.com'

    expect(hostname).toBe(expected)
  })
})

describe('parseMatchedUrl', () => {
  it('should parse a matched url', () => {
    const value = 'https://example.com/feed.xml' as MatchedUrl
    const hostname = parseMatchedUrl(value)?.hostname
    const expected = 'example.com'

    expect(hostname).toBe(expected)
  })

  it('should parse a relative matched url against the base', () => {
    const value = 'feed.xml' as MatchedUrl
    const href = parseMatchedUrl(value, 'https://example.com/blog/')?.href
    const expected = 'https://example.com/blog/feed.xml'

    expect(href).toBe(expected)
  })

  it('should return undefined for a blank matched url with a base', () => {
    const value = '' as MatchedUrl
    const expected = undefined

    expect(parseMatchedUrl(value, 'https://example.com/blog/')).toBe(expected)
  })

  it('should return undefined for undefined', () => {
    const value = undefined
    const expected = undefined

    expect(parseMatchedUrl(value)).toBe(expected)
  })

  it('should refuse a resolved url', () => {
    const value = 'https://example.com/feed.xml' as ResolvedUrl
    // @ts-expect-error A resolved url is matched before it is compared.
    const hostname = parseMatchedUrl(value)?.hostname
    const expected = 'example.com'

    expect(hostname).toBe(expected)
  })

  it('should refuse a string no hook matched', () => {
    const value = 'https://example.com/feed.xml'
    // @ts-expect-error A raw string never reaches a compare without the url hooks.
    const hostname = parseMatchedUrl(value)?.hostname
    const expected = 'example.com'

    expect(hostname).toBe(expected)
  })
})

describe('toRawUrl', () => {
  it('should answer a list that can miss a url with one that can', () => {
    const values: Array<string | undefined> = ['https://example.com/feed.xml', undefined]
    // @ts-expect-error A missing string answers with no raw url.
    const urls: Array<RawUrl> = values.map(toRawUrl)

    expect<Array<string | undefined>>(urls).toEqual(values)
  })

  it('should mark a string as a raw url', () => {
    const value = 'https://example.com/feed.xml'
    const raw: RawUrl = toRawUrl(value)
    const expected = 'https://example.com/feed.xml'

    expect<string>(raw).toBe(expected)
  })

  it('should keep a blank string', () => {
    const value = ''
    const raw: RawUrl = toRawUrl(value)
    const expected = ''

    expect<string>(raw).toBe(expected)
  })

  it('should return undefined for undefined', () => {
    const value = undefined
    const expected = undefined

    expect<RawUrl | undefined>(toRawUrl(value)).toBe(expected)
  })

  it('should return undefined for null', () => {
    const value = null
    const expected = undefined

    expect<RawUrl | undefined>(toRawUrl(value)).toBe(expected)
  })

  it('should answer a possibly missing string with an optional raw url', () => {
    const values: Array<string> = ['https://example.com/feed.xml']
    const raw = toRawUrl(values.at(0))
    // @ts-expect-error A missing string answers with no raw url.
    const definite: RawUrl = raw
    const expected = 'https://example.com/feed.xml'

    expect<string | undefined>(definite).toBe(expected)
  })

  it('should refuse a repaired url', () => {
    const value = 'https://example.com/a?q=&amp;amp;lt;b' as RawUrl
    const { repairUrl } = composeUrlHooks()
    const repaired = repairUrl(value)
    // @ts-expect-error A repaired url is never marked raw again.
    const raw = toRawUrl(repaired)
    const expected = 'https://example.com/a?q=<b'

    expect<string>(raw).toBe(expected)
  })

  it('should refuse a resolved url', () => {
    const value = 'https://example.com/feed.xml' as RawUrl
    const { resolveUrl } = composeUrlHooks()
    const resolved = resolveUrl(value) ?? ''
    // @ts-expect-error A resolved url is never marked raw again.
    const raw = toRawUrl(resolved)
    const expected = 'https://example.com/feed.xml'

    expect<string>(raw).toBe(expected)
  })

  it('should refuse a matched url', () => {
    const value = 'https://example.com/feed.xml' as ResolvedUrl
    const { matchUrl } = composeUrlHooks()
    const matched = matchUrl(value)
    // @ts-expect-error A matched url is never marked raw again.
    const raw = toRawUrl(matched)
    const expected = 'https://example.com/feed.xml'

    expect<string>(raw).toBe(expected)
  })

  it('should refuse a built url', () => {
    const value = 'https://www.youtube.com/embed/dQw4w9WgXcQ'
    const built = toBuiltUrl(value)
    // @ts-expect-error A built url needs none of the url hooks.
    const raw = toRawUrl(built)
    const expected = 'https://www.youtube.com/embed/dQw4w9WgXcQ'

    expect<string>(raw).toBe(expected)
  })

  it('should refuse a possibly missing resolved url', () => {
    const value = 'https://example.com/feed.xml' as RawUrl
    const { resolveUrl } = composeUrlHooks()
    const resolved = resolveUrl(value)
    // @ts-expect-error A resolved url is never marked raw again.
    const raw = toRawUrl(resolved)
    const expected = 'https://example.com/feed.xml'

    expect<string | undefined>(raw).toBe(expected)
  })
})

describe('toBuiltUrl', () => {
  it('should answer a list that can miss a url with one that can', () => {
    const values: Array<string | undefined> = ['https://example.com/feed.xml', undefined]
    // @ts-expect-error A missing string answers with no built url.
    const urls: Array<BuiltUrl> = values.map(toBuiltUrl)

    expect<Array<string | undefined>>(urls).toEqual(values)
  })

  it('should mark a string as a built url', () => {
    const value = 'https://www.youtube.com/embed/dQw4w9WgXcQ'
    const built: BuiltUrl = toBuiltUrl(value)
    const expected = 'https://www.youtube.com/embed/dQw4w9WgXcQ'

    expect<string>(built).toBe(expected)
  })

  it('should return undefined for undefined', () => {
    const value = undefined
    const expected = undefined

    expect<BuiltUrl | undefined>(toBuiltUrl(value)).toBe(expected)
  })

  it('should return undefined for null', () => {
    const value = null
    const expected = undefined

    expect<BuiltUrl | undefined>(toBuiltUrl(value)).toBe(expected)
  })

  it('should answer a possibly missing string with an optional built url', () => {
    const values: Array<string> = ['https://www.youtube.com/embed/dQw4w9WgXcQ']
    const built = toBuiltUrl(values.at(0))
    // @ts-expect-error A missing string answers with no built url.
    const definite: BuiltUrl = built
    const expected = 'https://www.youtube.com/embed/dQw4w9WgXcQ'

    expect<string | undefined>(definite).toBe(expected)
  })

  it('should not answer with a resolved url', () => {
    const value = 'https://www.youtube.com/embed/dQw4w9WgXcQ'
    // @ts-expect-error A built url never passed the url hooks.
    const resolved: ResolvedUrl = toBuiltUrl(value)
    const expected = 'https://www.youtube.com/embed/dQw4w9WgXcQ'

    expect<string>(resolved).toBe(expected)
  })

  it('should refuse a raw url, since a url read from input needs the url hooks', () => {
    const value = toRawUrl('https://www.youtube.com/embed/dQw4w9WgXcQ')
    // @ts-expect-error A raw url is never marked built.
    const built = toBuiltUrl(value)
    const expected = 'https://www.youtube.com/embed/dQw4w9WgXcQ'

    expect<string>(built).toBe(expected)
  })

  it('should refuse a repaired url', () => {
    const value = 'https://example.com/a?q=&amp;amp;lt;b' as RawUrl
    const { repairUrl } = composeUrlHooks()
    const repaired = repairUrl(value)
    // @ts-expect-error A repaired url is never marked built.
    const built = toBuiltUrl(repaired)
    const expected = 'https://example.com/a?q=<b'

    expect<string>(built).toBe(expected)
  })

  it('should refuse a resolved url', () => {
    const value = 'https://example.com/feed.xml' as RawUrl
    const { resolveUrl } = composeUrlHooks()
    const resolved = resolveUrl(value) ?? ''
    // @ts-expect-error A resolved url is never marked built.
    const built = toBuiltUrl(resolved)
    const expected = 'https://example.com/feed.xml'

    expect<string>(built).toBe(expected)
  })

  it('should refuse a matched url', () => {
    const value = 'https://example.com/feed.xml' as ResolvedUrl
    const { matchUrl } = composeUrlHooks()
    const matched = matchUrl(value)
    // @ts-expect-error A matched url is never marked built.
    const built = toBuiltUrl(matched)
    const expected = 'https://example.com/feed.xml'

    expect<string>(built).toBe(expected)
  })

  it('should refuse a possibly missing raw url', () => {
    const values: Array<string> = ['https://www.youtube.com/embed/dQw4w9WgXcQ']
    const raw = toRawUrl(values.at(0))
    // @ts-expect-error A raw url is never marked built.
    const built = toBuiltUrl(raw)
    const expected = 'https://www.youtube.com/embed/dQw4w9WgXcQ'

    expect<string | undefined>(built).toBe(expected)
  })
})

describe('parseBuiltUrl', () => {
  it('should parse a built url', () => {
    const value = toBuiltUrl('https://www.youtube.com/embed/dQw4w9WgXcQ')
    const hostname = parseBuiltUrl(value)?.hostname
    const expected = 'www.youtube.com'

    expect(hostname).toBe(expected)
  })

  it('should parse a relative built url against the base', () => {
    const value = toBuiltUrl('/embed/dQw4w9WgXcQ')
    const href = parseBuiltUrl(value, 'https://www.youtube.com')?.href
    const expected = 'https://www.youtube.com/embed/dQw4w9WgXcQ'

    expect(href).toBe(expected)
  })

  it('should return undefined for a blank built url with a base', () => {
    const value = toBuiltUrl('')
    const expected = undefined

    expect(parseBuiltUrl(value, 'https://www.youtube.com')).toBe(expected)
  })

  it('should return undefined for undefined', () => {
    const value = undefined
    const expected = undefined

    expect(parseBuiltUrl(value)).toBe(expected)
  })

  it('should refuse a plain string', () => {
    const value = 'https://www.youtube.com/embed/dQw4w9WgXcQ'
    // @ts-expect-error A string read from input never parses as a built url.
    const hostname = parseBuiltUrl(value)?.hostname
    const expected = 'www.youtube.com'

    expect(hostname).toBe(expected)
  })

  it('should refuse a raw url', () => {
    const value = toRawUrl('https://www.youtube.com/embed/dQw4w9WgXcQ')
    // @ts-expect-error A raw url reaches the url hooks, not a built url parse.
    const hostname = parseBuiltUrl(value)?.hostname
    const expected = 'www.youtube.com'

    expect(hostname).toBe(expected)
  })

  it('should refuse a matched url', () => {
    const value = 'https://www.youtube.com/embed/dQw4w9WgXcQ' as MatchedUrl
    // @ts-expect-error A matched url is a compare key, not a built url.
    const hostname = parseBuiltUrl(value)?.hostname
    const expected = 'www.youtube.com'

    expect(hostname).toBe(expected)
  })
})
