import { describe, expect, it } from 'bun:test'
import { composeUrlHooks } from './hooks.js'
import { sleep } from './timers.js'
import type { RepairUrlFn, ResolveUrlFn, UrlHookThrowInfo } from './types.js'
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

    expect(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should resolve a relative link against the base', () => {
    const value = 'feed.xml'
    const expected = 'https://example.org/blog/feed.xml'
    const { repairAndResolveUrl } = composeUrlHooks({})

    expect(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should resolve a protocol-relative link over https', () => {
    const value = '//cdn.example.com/a.png'
    const expected = 'https://cdn.example.com/a.png'
    const { repairAndResolveUrl } = composeUrlHooks({})

    expect(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop a link of another scheme', () => {
    const value = 'mailto:editor@example.com'
    const expected = undefined
    const { repairAndResolveUrl } = composeUrlHooks({})

    expect(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop an empty link', () => {
    const value = ''
    const expected = undefined
    const { repairAndResolveUrl } = composeUrlHooks({})

    expect(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop a blank link', () => {
    const value = '  '
    const expected = undefined
    const { repairAndResolveUrl } = composeUrlHooks({})

    expect(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should repair a link once', () => {
    const value = 'https://example.com/a?q=&amp;lt;b'
    const expected = 'https://example.com/a?q=&lt;b'
    const { repairAndResolveUrl } = composeUrlHooks({})

    expect(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should resolve the input of a throwing repairUrlFn', () => {
    const value = 'https://example.com/a?b=1&amp;c=2'
    const expected = 'https://example.com/a?b=1&amp;c=2'
    const { repairAndResolveUrl } = composeUrlHooks({ repairUrlFn: throwingHook, onThrow: ignore })

    expect(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should keep an absolute url a throwing resolveUrlFn was handed', () => {
    const value = 'https://example.com/feed.xml'
    const expected = 'https://example.com/feed.xml'
    const { repairAndResolveUrl } = composeUrlHooks({ resolveUrlFn: throwingHook, onThrow: ignore })

    expect(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop a relative url a throwing resolveUrlFn was handed', () => {
    const value = '/feed.xml'
    const expected = undefined
    const { repairAndResolveUrl } = composeUrlHooks({ resolveUrlFn: throwingHook, onThrow: ignore })

    expect(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop a resolveUrlFn answer of another scheme', () => {
    const value = '/feed.xml'
    const expected = undefined
    const { repairAndResolveUrl } = composeUrlHooks({ resolveUrlFn: () => 'javascript:alert(1)' })

    expect(repairAndResolveUrl(value, baseUrl)).toBe(expected)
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

    expect(repairAndResolveUrl(value, baseUrl)).toBe(expected)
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

  it('should answer with the blank string matchUrlFn returns', () => {
    const value = 'https://example.com/feed.xml'
    const { matchUrl } = composeUrlHooks({ matchUrlFn: () => '' })
    const expected = ''

    expect(matchUrl(value)).toBe(expected)
  })

  it('should answer with the blank string cleanUrlFn returns', () => {
    const value = 'https://example.com/feed.xml'
    const { cleanUrl } = composeUrlHooks({ cleanUrlFn: () => '' })
    const expected = ''

    expect(cleanUrl(value)).toBe(expected)
  })

  it('should compose the default hooks when called without any', () => {
    const value = 'feed.xml'
    const { repairAndResolveUrl } = composeUrlHooks()
    const expected = 'https://example.org/blog/feed.xml'

    expect(repairAndResolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should not repair a url resolveUrl is handed', () => {
    const value = 'https://example.com/a?q=&lt;b'
    const { resolveUrl } = composeUrlHooks({})
    const expected = 'https://example.com/a?q=&lt;b'

    expect(resolveUrl(value, baseUrl)).toBe(expected)
  })

  it('should keep the url when no matchUrlFn is set', () => {
    const value = 'https://example.com//feed.xml'
    const { matchUrl } = composeUrlHooks({})
    const expected = 'https://example.com//feed.xml'

    expect(matchUrl(value)).toBe(expected)
  })

  it('should answer with the matchUrlFn result', () => {
    const value = 'https://example.com//feed.xml'
    const { matchUrl } = composeUrlHooks({ matchUrlFn: collapseSlashRuns })
    const expected = 'https://example.com/feed.xml'

    expect(matchUrl(value)).toBe(expected)
  })

  it('should keep the url a throwing matchUrlFn was handed', () => {
    const value = 'https://example.com//feed.xml'
    const { matchUrl } = composeUrlHooks({ matchUrlFn: throwingHook, onThrow: ignore })
    const expected = 'https://example.com//feed.xml'

    expect(matchUrl(value)).toBe(expected)
  })

  it('should answer with the cleanUrlFn result', () => {
    const value = 'https://example.com/feed.xml?utm_source=feed'
    const { cleanUrl } = composeUrlHooks({ cleanUrlFn: (url) => url.split('?')[0] })
    const expected = 'https://example.com/feed.xml'

    expect(cleanUrl(value)).toBe(expected)
  })

  it('should keep the url a throwing cleanUrlFn was handed', () => {
    const value = 'https://example.com/feed.xml?utm_source=feed'
    const { cleanUrl } = composeUrlHooks({ cleanUrlFn: throwingHook, onThrow: ignore })
    const expected = 'https://example.com/feed.xml?utm_source=feed'

    expect(cleanUrl(value)).toBe(expected)
  })

  it('should keep the url when no cleanUrlFn is set', () => {
    const value = 'https://example.com/feed.xml?utm_source=feed'
    const { cleanUrl } = composeUrlHooks({})
    const expected = 'https://example.com/feed.xml?utm_source=feed'

    expect(cleanUrl(value)).toBe(expected)
  })
})
