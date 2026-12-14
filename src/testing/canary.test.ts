import { describe, expect, it } from 'bun:test'
import { composeUrlHooks } from '../hooks.js'
import type { UrlCanaryFinding } from '../types.js'
import { resolveUrl } from '../urls.js'
import { createUrlCanary } from './canary.js'

const baseUrl = 'https://example.org/blog/'

describe('createUrlCanary', () => {
  describe('happy paths', () => {
    it('should report nothing for a url the hooks resolved', () => {
      const canary = createUrlCanary()
      const { repairAndResolveUrl } = composeUrlHooks(canary.hooks)
      const value = { link: repairAndResolveUrl('feed.xml', baseUrl) }

      expect(canary.check(value)).toHaveLength(0)
    })

    it('should report a url resolved around the hooks', () => {
      const canary = createUrlCanary()
      const value = { items: [{ link: resolveUrl('post.html', baseUrl) }] }
      const expected: Array<UrlCanaryFinding> = [
        { kind: 'bypass', url: 'https://example.org/blog/post.html', path: 'output.items[0].link' },
      ]

      expect(canary.check(value)).toEqual(expected)
    })

    it('should report nothing for a hooked url written into markup', () => {
      const canary = createUrlCanary()
      const { repairAndResolveUrl } = composeUrlHooks(canary.hooks)
      const src = repairAndResolveUrl('/a.png?w=1&h=2', baseUrl)
      const value = `<p>See <img src="${src?.replace('&', '&amp;')}">.</p>`

      expect(canary.check(value)).toHaveLength(0)
    })

    it('should report a url written into markup around the hooks', () => {
      const canary = createUrlCanary()
      const value = '<p><a href="https://example.com/post">Post</a></p>'
      const expected: Array<UrlCanaryFinding> = [
        { kind: 'bypass', url: 'https://example.com/post', path: 'output' },
      ]

      expect(canary.check(value)).toEqual(expected)
    })

    it('should report a url the repair hook is handed twice with the raw url', () => {
      const canary = createUrlCanary()
      const { repairUrl: repair } = composeUrlHooks(canary.hooks)
      const value = 'https://example.com/a?q=&amp;lt;b'
      const expected: Array<UrlCanaryFinding> = [
        {
          kind: 'doubleRepair',
          url: 'https://example.com/a?q=&lt;b',
          path: 'repairUrlFn',
          input: 'https://example.com/a?q=&amp;lt;b',
        },
      ]

      // @ts-expect-error A package that drops the brand repairs twice.
      repair(repair(value))

      expect(canary.check(undefined)).toEqual(expected)
    })

    it('should report a resolved url the repair hook is handed with the raw url', () => {
      const canary = createUrlCanary()
      const { repairAndResolveUrl, repairUrl: repair } = composeUrlHooks(canary.hooks)
      const value = 'feed.xml'
      const expected: Array<UrlCanaryFinding> = [
        {
          kind: 'doubleRepair',
          url: 'https://example.org/blog/feed.xml',
          path: 'repairUrlFn',
          input: 'feed.xml',
        },
      ]

      // @ts-expect-error A package that drops the brand repairs a resolved url.
      repair(repairAndResolveUrl(value, baseUrl) ?? '')

      expect(canary.check(undefined)).toEqual(expected)
    })

    it('should run the caller hooks under the canary', () => {
      const canary = createUrlCanary()
      const hooks = canary.wrapHooks({ cleanUrlFn: (url) => url.replace('?utm_source=feed', '') })
      const { cleanUrl, repairAndResolveUrl } = composeUrlHooks(hooks)
      const value = cleanUrl(repairAndResolveUrl('/post?utm_source=feed', baseUrl) ?? '')
      const expected = 'https://example.org/post'

      expect<string>(value).toBe(expected)
    })

    it('should report nothing for a url the caller clean hook answered with', () => {
      const canary = createUrlCanary()
      const hooks = canary.wrapHooks({ cleanUrlFn: (url) => url.replace('?utm_source=feed', '') })
      const { cleanUrl, repairAndResolveUrl } = composeUrlHooks(hooks)
      const value = [cleanUrl(repairAndResolveUrl('/post?utm_source=feed', baseUrl) ?? '')]

      expect(canary.check(value)).toHaveLength(0)
    })

    it('should report a compared value no hook answered with', () => {
      const canary = createUrlCanary()
      const value = ['https://example.com/feed']
      const expected: Array<UrlCanaryFinding> = [
        { kind: 'bypass', url: 'https://example.com/feed', path: 'seen[0]' },
      ]

      expect(canary.check(undefined, { seen: value })).toEqual(expected)
    })

    it('should report nothing for a compared value the match hook answered with', () => {
      const canary = createUrlCanary()
      const hooks = canary.wrapHooks({ matchUrlFn: (url) => url.replace('https://', '') })
      const { matchUrl, repairAndResolveUrl } = composeUrlHooks(hooks)
      const value = [matchUrl(repairAndResolveUrl('https://example.com/feed') ?? '')]

      expect(canary.check(undefined, { seen: value })).toHaveLength(0)
    })
  })

  describe('marker', () => {
    it('should add the marker to every url the hooks resolve', () => {
      const canary = createUrlCanary({ hasMarker: true })
      const { repairAndResolveUrl } = composeUrlHooks(canary.hooks)
      const expected = 'https://example.org/blog/feed.xml?trousse-canary=0#top'

      expect<string | undefined>(repairAndResolveUrl('feed.xml#top', baseUrl)).toBe(expected)
    })

    it('should report a bypass spelled the same as a hooked url', () => {
      const canary = createUrlCanary({ hasMarker: true })
      const { repairAndResolveUrl } = composeUrlHooks(canary.hooks)
      const value = [repairAndResolveUrl('feed.xml', baseUrl), resolveUrl('feed.xml', baseUrl)]
      const expected: Array<UrlCanaryFinding> = [
        { kind: 'bypass', url: 'https://example.org/blog/feed.xml', path: 'output[1]' },
      ]

      expect(canary.check(value)).toEqual(expected)
    })

    it('should miss that bypass without the marker', () => {
      const canary = createUrlCanary()
      const { repairAndResolveUrl } = composeUrlHooks(canary.hooks)
      const value = [repairAndResolveUrl('feed.xml', baseUrl), resolveUrl('feed.xml', baseUrl)]

      expect(canary.check(value)).toHaveLength(0)
    })
  })

  describe('edge cases', () => {
    it('should report nothing for a url the repair hook was handed twice as written', () => {
      const canary = createUrlCanary()
      const { repairAndResolveUrl } = composeUrlHooks(canary.hooks)
      const value = 'https://example.com/feed'

      repairAndResolveUrl(value)
      repairAndResolveUrl(value)

      expect(canary.check(undefined)).toHaveLength(0)
    })

    it('should report nothing for a url the package mints', () => {
      const canary = createUrlCanary({
        isMinted: (url) => url.startsWith('https://www.youtube.com/embed/'),
      })
      const value = { src: 'https://www.youtube.com/embed/dQw4w9WgXcQ' }

      expect(canary.check(value)).toHaveLength(0)
    })

    it('should show the input around a bypassed url', () => {
      const canary = createUrlCanary()
      const markup = '<item><link>/posts/1</link></item>'
      const value = { link: resolveUrl('/posts/1', baseUrl) }
      const expected: Array<UrlCanaryFinding> = [
        {
          kind: 'bypass',
          url: 'https://example.org/posts/1',
          path: 'output.link',
          input: '<item><link>/posts/1</link></item>',
        },
      ]

      expect(canary.check(value, { input: markup })).toEqual(expected)
    })

    it('should forget every answer on reset', () => {
      const canary = createUrlCanary()
      const { repairAndResolveUrl } = composeUrlHooks(canary.hooks)
      const value = [repairAndResolveUrl('https://example.com/feed')]
      const expected: Array<UrlCanaryFinding> = [
        { kind: 'bypass', url: 'https://example.com/feed', path: 'output[0]' },
      ]

      canary.reset()

      expect(canary.check(value)).toEqual(expected)
    })

    it('should drop the trailing punctuation of a url ending a sentence', () => {
      const canary = createUrlCanary()
      const { repairAndResolveUrl } = composeUrlHooks(canary.hooks)
      const value = `Read it at ${repairAndResolveUrl('https://example.com/post')}.`

      expect(canary.check(value)).toHaveLength(0)
    })

    it('should check a url holding a long run of colons', () => {
      const canary = createUrlCanary()
      const value = { link: `https://example.org/wiki/${':'.repeat(140_000)}/wiki/File:Clip.webm` }

      expect(canary.check(value)).toHaveLength(1)
    })

    it('should check a page of many bypassed urls against a long input', () => {
      const canary = createUrlCanary()
      const links = Array.from({ length: 50_000 }, (_, index) => `/item/${index}`)
      const markup = links.map((link) => `<audio src="${link}.mp3"></audio>`).join('')
      const value = links.map((link) => `https://example.org${link}`)

      expect(canary.check(value, { input: markup })).toHaveLength(50_000)
    })
  })
})
