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
  RawUrl,
  RepairUrlFn,
  ResolvedUrl,
  ResolveUrlFn,
  UrlHookThrowInfo,
} from './types/hooks.js'
import { collapseSlashRuns } from './urls.js'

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
    const { repairAndResolveUrl } = composeUrlHooks({})

    expect<string | undefined>(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should resolve a relative link against the base', () => {
    const value = 'feed.xml'
    const expected = 'https://example.org/blog/feed.xml'
    const { repairAndResolveUrl } = composeUrlHooks({})

    expect<string | undefined>(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should resolve a protocol-relative link over https', () => {
    const value = '//cdn.example.com/a.png'
    const expected = 'https://cdn.example.com/a.png'
    const { repairAndResolveUrl } = composeUrlHooks({})

    expect<string | undefined>(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop a link of another scheme', () => {
    const value = 'mailto:editor@example.com'
    const expected = undefined
    const { repairAndResolveUrl } = composeUrlHooks({})

    expect<string | undefined>(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop an empty link', () => {
    const value = ''
    const expected = undefined
    const { repairAndResolveUrl } = composeUrlHooks({})

    expect<string | undefined>(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop a blank link', () => {
    const value = '  '
    const expected = undefined
    const { repairAndResolveUrl } = composeUrlHooks({})

    expect<string | undefined>(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should repair a link once', () => {
    const value = 'https://example.com/a'
    const expected = 'https://example.com/a/repaired'
    const appendingRepairUrlFn: RepairUrlFn = (url) => `${url}/repaired`
    const { repairAndResolveUrl } = composeUrlHooks({ repairUrlFn: appendingRepairUrlFn })

    expect<string | undefined>(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should resolve the input of a throwing repairUrlFn', () => {
    const value = 'https://example.com/a?b=1&amp;c=2'
    const expected = 'https://example.com/a?b=1&amp;c=2'
    const { repairAndResolveUrl } = composeUrlHooks({ repairUrlFn: throwingHook, onThrow: ignore })

    expect<string | undefined>(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should keep an absolute url a throwing resolveUrlFn was handed', () => {
    const value = 'https://example.com/feed.xml'
    const expected = 'https://example.com/feed.xml'
    const { repairAndResolveUrl } = composeUrlHooks({ resolveUrlFn: throwingHook, onThrow: ignore })

    expect<string | undefined>(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop a relative url a throwing resolveUrlFn was handed', () => {
    const value = '/feed.xml'
    const expected = undefined
    const { repairAndResolveUrl } = composeUrlHooks({ resolveUrlFn: throwingHook, onThrow: ignore })

    expect<string | undefined>(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop a resolveUrlFn answer of another scheme', () => {
    const value = '/feed.xml'
    const expected = undefined
    const { repairAndResolveUrl } = composeUrlHooks({ resolveUrlFn: () => 'javascript:alert(1)' })

    expect<string | undefined>(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should report a throwing repairUrlFn with the url it was handed', () => {
    const value = 'https://example.com/feed.xml'
    const reports: Array<UrlHookThrowInfo> = []
    const { repairAndResolveUrl } = composeUrlHooks({
      repairUrlFn: throwingHook,
      onThrow: (_error, info) => reports.push(info),
    })
    const expected: Array<UrlHookThrowInfo> = [{ hook: 'repairUrlFn', url: value }]

    repairAndResolveUrl(value, baseUrl)

    expect(reports).toEqual(expected)
  })

  it('should report a throwing resolveUrlFn with the repaired url', () => {
    const value = 'httpss://example.com/feed.xml'
    const reports: Array<UrlHookThrowInfo> = []
    const { repairAndResolveUrl } = composeUrlHooks({
      resolveUrlFn: throwingHook,
      onThrow: (_error, info) => reports.push(info),
    })
    const expected: Array<UrlHookThrowInfo> = [
      { hook: 'resolveUrlFn', url: 'https://example.com/feed.xml' },
    ]

    repairAndResolveUrl(value, baseUrl)

    expect(reports).toEqual(expected)
  })

  it('should resolve the input of an async repairUrlFn', () => {
    const value = '/feed.xml'
    const { repairAndResolveUrl } = composeUrlHooks({
      repairUrlFn: asyncRepairUrlFn,
      onThrow: ignore,
    })
    const expected = 'https://example.org/feed.xml'

    expect<string | undefined>(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop the answer of an async resolveUrlFn', () => {
    const value = 'https://example.com/feed.xml'
    const { repairAndResolveUrl } = composeUrlHooks({
      resolveUrlFn: asyncResolveUrlFn,
      onThrow: ignore,
    })

    expect(repairAndResolveUrl(value, baseUrl)).toBeUndefined()
  })

  it('should report an async resolveUrlFn that fulfills', () => {
    const value = 'https://example.com/feed.xml'
    const reports: Array<UrlHookThrowInfo> = []
    const { repairAndResolveUrl } = composeUrlHooks({
      resolveUrlFn: asyncResolveUrlFn,
      onThrow: (_error, info) => reports.push(info),
    })
    const expected: Array<UrlHookThrowInfo> = [{ hook: 'resolveUrlFn', url: value }]

    repairAndResolveUrl(value, baseUrl)

    expect(reports).toEqual(expected)
  })

  it('should report an async repairUrlFn that rejects once', async () => {
    const value = 'https://example.com/feed.xml'
    const reports: Array<UrlHookThrowInfo> = []
    const { repairAndResolveUrl } = composeUrlHooks({
      repairUrlFn: rejectingRepairUrlFn,
      onThrow: (_error, info) => reports.push(info),
    })
    const expected: Array<UrlHookThrowInfo> = [{ hook: 'repairUrlFn', url: value }]

    repairAndResolveUrl(value, baseUrl)
    await sleep(0)

    expect(reports).toEqual(expected)
  })

  it('should report a thenable repairUrlFn answer', async () => {
    const value = 'https://example.com/feed.xml'
    const reports: Array<UrlHookThrowInfo> = []
    const { repairAndResolveUrl } = composeUrlHooks({
      repairUrlFn: thenableRepairUrlFn,
      onThrow: (_error, info) => reports.push(info),
    })
    const expected: Array<UrlHookThrowInfo> = [{ hook: 'repairUrlFn', url: value }]

    repairAndResolveUrl(value, baseUrl)
    await sleep(0)

    expect(reports).toEqual(expected)
  })

  it('should let a sync throw reach the caller when no onThrow is set', () => {
    const value = 'https://example.com/feed.xml'
    const { repairAndResolveUrl } = composeUrlHooks({ repairUrlFn: throwingHook })
    const throwing = () => repairAndResolveUrl(value, baseUrl)

    expect(throwing).toThrow('The url hook failed')
  })

  it('should let a promise answer reach the caller when no onThrow is set', () => {
    const value = 'https://example.com/feed.xml'
    const { repairAndResolveUrl } = composeUrlHooks({ repairUrlFn: asyncRepairUrlFn })
    const throwing = () => repairAndResolveUrl(value, baseUrl)

    expect(throwing).toThrow('repairUrlFn returned a promise')
  })

  it('should let a rethrowing onThrow reach the caller on a promise answer', () => {
    const value = 'https://example.com/feed.xml'
    const { repairAndResolveUrl } = composeUrlHooks({
      repairUrlFn: rejectingRepairUrlFn,
      onThrow: rethrow,
    })
    const throwing = () => repairAndResolveUrl(value, baseUrl)

    expect(throwing).toThrow('repairUrlFn returned a promise')
  })

  it('should call a rethrowing onThrow once on a promise answer', () => {
    const value = 'https://example.com/feed.xml'
    const reports: Array<UrlHookThrowInfo> = []
    const { repairAndResolveUrl } = composeUrlHooks({
      repairUrlFn: asyncRepairUrlFn,
      onThrow: (error, info) => {
        reports.push(info)
        throw error
      },
    })
    const expected: Array<UrlHookThrowInfo> = [{ hook: 'repairUrlFn', url: value }]

    try {
      repairAndResolveUrl(value, baseUrl)
    } catch {}

    expect(reports).toEqual(expected)
  })

  it('should drop the link repairUrlFn answers with an empty string', () => {
    const value = 'https://example.com/feed.xml'
    const { repairAndResolveUrl } = composeUrlHooks({ repairUrlFn: () => '' })

    expect(repairAndResolveUrl(value, baseUrl)).toBeUndefined()
  })

  it('should drop a link that repairs to a blank string', () => {
    const value = '&#32;'
    const { repairAndResolveUrl } = composeUrlHooks({})

    expect(repairAndResolveUrl(value, baseUrl)).toBeUndefined()
  })

  it('should drop a link that repairs to a blank string before a custom resolveUrlFn', () => {
    const value = '&#32;'
    const { repairAndResolveUrl } = composeUrlHooks({
      resolveUrlFn: (url, baseUrl) => new URL(url, baseUrl).href,
    })

    expect(repairAndResolveUrl(value, baseUrl)).toBeUndefined()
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
    const { repairAndResolveUrl } = composeUrlHooks({})

    expect(repairAndResolveUrl(value, baseUrl)).toBeUndefined()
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
    const { repairAndResolveUrl } = composeUrlHooks({})
    const expected = 'https://example.org/blog/feed.xml'

    expect<string | undefined>(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should answer with the blank string matchUrlFn returns', () => {
    const value = 'https://example.com/feed.xml'
    const { matchUrl } = composeUrlHooks({ matchUrlFn: () => '' })
    const expected = ''

    expect<string>(matchUrl(value)).toBe(expected)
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

  it('should answer with a cleanUrlFn result that has blank edges as written', () => {
    const value = 'https://example.com/feed.xml?utm_source=feed'
    const { cleanUrl } = composeUrlHooks({ cleanUrlFn: () => ' https://example.com/feed.xml ' })
    const expected = ' https://example.com/feed.xml '

    expect<string | undefined>(cleanUrl(value)).toBe(expected)
  })

  it('should compose the default hooks when called without any', () => {
    const value = 'feed.xml'
    const { repairAndResolveUrl } = composeUrlHooks()
    const expected = 'https://example.org/blog/feed.xml'

    expect<string | undefined>(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should not repair a url resolveUrl is handed', () => {
    const value = 'https://example.com/a?q=&lt;b'
    const { resolveUrl } = composeUrlHooks({})
    const expected = 'https://example.com/a?q=&lt;b'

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

  it('should refuse a repaired url as repair input', () => {
    const value = 'https://example.com/a?q=&amp;lt;b' as RawUrl
    const { repairUrl } = composeUrlHooks()
    const repaired = repairUrl(value)
    // @ts-expect-error A repaired url is never repaired again.
    const twice = repairUrl(repaired)
    const expected = 'https://example.com/a?q=<b'

    expect<string>(twice).toBe(expected)
  })

  it('should refuse a resolved url as repair input', () => {
    const value = 'https://example.com/feed.xml' as RawUrl
    const { repairAndResolveUrl } = composeUrlHooks()
    const resolved = repairAndResolveUrl(value) ?? ''
    // @ts-expect-error A resolved url is never repaired again.
    const twice = repairAndResolveUrl(resolved)
    const expected = 'https://example.com/feed.xml'

    expect<string | undefined>(twice).toBe(expected)
  })

  it('should refuse a resolved url as repairUrl input', () => {
    const value = 'https://example.com/feed.xml' as RawUrl
    const { repairAndResolveUrl, repairUrl } = composeUrlHooks()
    const resolved = repairAndResolveUrl(value) ?? ''
    // @ts-expect-error A resolved url is never repaired again.
    const twice = repairUrl(resolved)
    const expected = 'https://example.com/feed.xml'

    expect<string>(twice).toBe(expected)
  })

  it('should refuse a raw url as resolveUrl input', () => {
    const value = 'feed.xml' as RawUrl
    const { resolveUrl } = composeUrlHooks()
    // @ts-expect-error A raw url is repaired before it is resolved.
    const resolved = resolveUrl(value, baseUrl)
    const expected = 'https://example.org/blog/feed.xml'

    expect<string | undefined>(resolved).toBe(expected)
  })

  it('should refuse a raw url as matchUrl input', () => {
    const value = 'https://example.com/feed.xml' as RawUrl
    const { matchUrl } = composeUrlHooks()
    // @ts-expect-error A raw url never reaches a compare without the hooks.
    const matched = matchUrl(value)
    const expected = 'https://example.com/feed.xml'

    expect<string>(matched).toBe(expected)
  })

  it('should refuse a raw url as cleanUrl input', () => {
    const value = 'https://example.com/feed.xml' as RawUrl
    const { cleanUrl } = composeUrlHooks()
    // @ts-expect-error A raw url never reaches the output without the hooks.
    const cleaned = cleanUrl(value)
    const expected = 'https://example.com/feed.xml'

    expect<string | undefined>(cleaned).toBe(expected)
  })

  it('should take a repaired url as matchUrl input', () => {
    const value = '/feed.xml' as RawUrl
    const { matchUrl, repairUrl } = composeUrlHooks()
    const repaired = repairUrl(value)
    const expected = '/feed.xml'

    expect<string>(matchUrl(repaired)).toBe(expected)
  })

  it('should take a resolved or a repaired url as matchUrl input', () => {
    const value = '/feed.xml' as RawUrl
    const { matchUrl, repairUrl, resolveUrl } = composeUrlHooks()
    const repaired = repairUrl(value)
    const resolved = resolveUrl(repaired)
    const expected = '/feed.xml'

    expect<string>(matchUrl(resolved ?? repaired)).toBe(expected)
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
    const { repairAndResolveUrl } = composeUrlHooks()
    const resolved = repairAndResolveUrl(value) ?? ''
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
    const { repairAndResolveUrl } = composeUrlHooks()
    const resolved = repairAndResolveUrl(value)
    // @ts-expect-error A resolved url is never marked raw again.
    const raw = toRawUrl(resolved)
    const expected = 'https://example.com/feed.xml'

    expect<string | undefined>(raw).toBe(expected)
  })
})

describe('toBuiltUrl', () => {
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
    const { repairAndResolveUrl } = composeUrlHooks()
    const resolved = repairAndResolveUrl(value) ?? ''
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
