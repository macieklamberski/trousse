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
    const { readUrl } = composeUrlHooks({})

    expect(readUrl(value, baseUrl)).toBe(expected)
  })

  it('should resolve a relative link against the base', () => {
    const value = 'feed.xml'
    const expected = 'https://example.org/blog/feed.xml'
    const { readUrl } = composeUrlHooks({})

    expect(readUrl(value, baseUrl)).toBe(expected)
  })

  it('should resolve a protocol-relative link over https', () => {
    const value = '//cdn.example.com/a.png'
    const expected = 'https://cdn.example.com/a.png'
    const { readUrl } = composeUrlHooks({})

    expect(readUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop a link of another scheme', () => {
    const value = 'mailto:editor@example.com'
    const expected = undefined
    const { readUrl } = composeUrlHooks({})

    expect(readUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop an empty link', () => {
    const value = ''
    const expected = undefined
    const { readUrl } = composeUrlHooks({})

    expect(readUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop a blank link', () => {
    const value = '  '
    const expected = undefined
    const { readUrl } = composeUrlHooks({})

    expect(readUrl(value, baseUrl)).toBe(expected)
  })

  it('should repair a link once', () => {
    const value = 'https://example.com/a?q=&amp;lt;b'
    const expected = 'https://example.com/a?q=&lt;b'
    const { readUrl } = composeUrlHooks({})

    expect(readUrl(value, baseUrl)).toBe(expected)
  })

  it('should resolve the input of a throwing repairUrlFn', () => {
    const value = 'https://example.com/a?b=1&amp;c=2'
    const expected = 'https://example.com/a?b=1&amp;c=2'
    const { readUrl } = composeUrlHooks({ repairUrlFn: throwingHook, onThrow: ignore })

    expect(readUrl(value, baseUrl)).toBe(expected)
  })

  it('should keep an absolute url a throwing resolveUrlFn was handed', () => {
    const value = 'https://example.com/feed.xml'
    const expected = 'https://example.com/feed.xml'
    const { readUrl } = composeUrlHooks({ resolveUrlFn: throwingHook, onThrow: ignore })

    expect(readUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop a relative url a throwing resolveUrlFn was handed', () => {
    const value = '/feed.xml'
    const expected = undefined
    const { readUrl } = composeUrlHooks({ resolveUrlFn: throwingHook, onThrow: ignore })

    expect(readUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop a resolveUrlFn answer of another scheme', () => {
    const value = '/feed.xml'
    const expected = undefined
    const { readUrl } = composeUrlHooks({ resolveUrlFn: () => 'javascript:alert(1)' })

    expect(readUrl(value, baseUrl)).toBe(expected)
  })

  it('should report a throwing repairUrlFn with the url it was handed', () => {
    const value = 'https://example.com/feed.xml'
    const reports: Array<UrlHookThrowInfo> = []
    const { readUrl } = composeUrlHooks({
      repairUrlFn: throwingHook,
      onThrow: (_error, info) => reports.push(info),
    })
    const expected: Array<UrlHookThrowInfo> = [{ hook: 'repairUrlFn', url: value }]

    readUrl(value, baseUrl)

    expect(reports).toEqual(expected)
  })

  it('should report a throwing resolveUrlFn with the repaired url', () => {
    const value = 'httpss://example.com/feed.xml'
    const reports: Array<UrlHookThrowInfo> = []
    const { readUrl } = composeUrlHooks({
      resolveUrlFn: throwingHook,
      onThrow: (_error, info) => reports.push(info),
    })
    const expected: Array<UrlHookThrowInfo> = [
      { hook: 'resolveUrlFn', url: 'https://example.com/feed.xml' },
    ]

    readUrl(value, baseUrl)

    expect(reports).toEqual(expected)
  })

  it('should resolve the input of an async repairUrlFn', () => {
    const value = '/feed.xml'
    const { readUrl } = composeUrlHooks({ repairUrlFn: asyncRepairUrlFn })
    const expected = 'https://example.org/feed.xml'

    expect(readUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop the answer of an async resolveUrlFn', () => {
    const value = 'https://example.com/feed.xml'
    const { readUrl } = composeUrlHooks({ resolveUrlFn: asyncResolveUrlFn })

    expect(readUrl(value, baseUrl)).toBeUndefined()
  })

  it('should report the rejection of an async repairUrlFn', async () => {
    const value = 'https://example.com/feed.xml'
    const reports: Array<UrlHookThrowInfo> = []
    const { readUrl } = composeUrlHooks({
      repairUrlFn: rejectingRepairUrlFn,
      onThrow: (_error, info) => reports.push(info),
    })
    const expected: Array<UrlHookThrowInfo> = [{ hook: 'repairUrlFn', url: value }]

    readUrl(value, baseUrl)
    await sleep(0)

    expect(reports).toEqual(expected)
  })

  it('should report the rejection of a thenable repairUrlFn answer', async () => {
    const value = 'https://example.com/feed.xml'
    const reports: Array<UrlHookThrowInfo> = []
    const { readUrl } = composeUrlHooks({
      repairUrlFn: thenableRepairUrlFn,
      onThrow: (_error, info) => reports.push(info),
    })
    const expected: Array<UrlHookThrowInfo> = [{ hook: 'repairUrlFn', url: value }]

    readUrl(value, baseUrl)
    await sleep(0)

    expect(reports).toEqual(expected)
  })

  it('should let a sync throw reach the caller when no onThrow is set', () => {
    const value = 'https://example.com/feed.xml'
    const { readUrl } = composeUrlHooks({ repairUrlFn: throwingHook })
    const throwing = () => readUrl(value, baseUrl)

    expect(throwing).toThrow('The url hook failed')
  })

  it('should keep the url of a rejecting repairUrlFn when no onThrow is set', async () => {
    const value = 'https://example.com/feed.xml'
    const { readUrl } = composeUrlHooks({ repairUrlFn: rejectingRepairUrlFn })
    const expected = 'https://example.com/feed.xml'

    const resolved = readUrl(value, baseUrl)
    await sleep(0)

    expect(resolved).toBe(expected)
  })

  it('should keep a rejection from a rethrowing onThrow inside the helper', async () => {
    const value = 'https://example.com/feed.xml'
    const { readUrl } = composeUrlHooks({ repairUrlFn: rejectingRepairUrlFn, onThrow: rethrow })
    const expected = 'https://example.com/feed.xml'

    const resolved = readUrl(value, baseUrl)
    await sleep(0)

    expect(resolved).toBe(expected)
  })

  it('should drop the link repairUrlFn answers with an empty string', () => {
    const value = 'https://example.com/feed.xml'
    const { readUrl } = composeUrlHooks({ repairUrlFn: () => '' })

    expect(readUrl(value, baseUrl)).toBeUndefined()
  })

  it('should drop a link that repairs to a blank string', () => {
    const value = '&#32;'
    const { readUrl } = composeUrlHooks({})

    expect(readUrl(value, baseUrl)).toBeUndefined()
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
    const { readUrl } = composeUrlHooks()
    const expected = 'https://example.org/blog/feed.xml'

    expect(readUrl(value, baseUrl)).toBe(expected)
  })

  it('should not repair a url resolveRepaired is handed', () => {
    const value = 'https://example.com/a?q=&lt;b'
    const { resolveRepaired } = composeUrlHooks({})
    const expected = 'https://example.com/a?q=&lt;b'

    expect(resolveRepaired(value, baseUrl)).toBe(expected)
  })

  it('should read every link of a reader against its base', () => {
    const value = 'feed.xml'
    const reader = composeUrlHooks({}).createReader(baseUrl)
    const expected = 'https://example.org/blog/feed.xml'

    expect(reader(value)).toBe(expected)
  })

  it('should carry the base on the reader', () => {
    const reader = composeUrlHooks({}).createReader(baseUrl)

    expect(reader.baseUrl).toBe(baseUrl)
  })

  it('should read a missing link as nothing', () => {
    const reader = composeUrlHooks({}).createReader(baseUrl)

    expect(reader(undefined)).toBeUndefined()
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
