import { describe, expect, it } from 'bun:test'
import { parseLinkHeader } from './headers.js'
import type { HeaderLink } from './types/headers.js'

describe('parseLinkHeader', () => {
  it('should return target, rel and type of a link', () => {
    const value = '<https://example.com/feed.xml>; rel="alternate"; type="application/rss+xml"'
    const expected: Array<HeaderLink> = [
      {
        target: 'https://example.com/feed.xml',
        rel: 'alternate',
        type: 'application/rss+xml',
      },
    ]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should return every link in order', () => {
    const value = '</hub>; rel="hub", </feed.xml>; rel="self"'
    const expected: Array<HeaderLink> = [
      { target: '/hub', rel: 'hub' },
      { target: '/feed.xml', rel: 'self' },
    ]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should return every link with no space after the comma', () => {
    const value = '</hub>; rel="hub",</feed.xml>; rel="self"'
    const expected: Array<HeaderLink> = [
      { target: '/hub', rel: 'hub' },
      { target: '/feed.xml', rel: 'self' },
    ]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should return a link with no parameters', () => {
    const value = '</feed.xml>'
    const expected: Array<HeaderLink> = [{ target: '/feed.xml' }]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should read unquoted values', () => {
    const value = '</feed.xml>; rel=alternate; type=application/rss+xml'
    const expected: Array<HeaderLink> = [
      {
        target: '/feed.xml',
        rel: 'alternate',
        type: 'application/rss+xml',
      },
    ]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should read parameter names in any case', () => {
    const value = '</feed.xml>; REL="self"; Type="text/xml"'
    const expected: Array<HeaderLink> = [
      {
        target: '/feed.xml',
        rel: 'self',
        type: 'text/xml',
      },
    ]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should keep letter case of values', () => {
    const value = '</feed.xml>; rel="Self"; type="Text/XML"'
    const expected: Array<HeaderLink> = [
      {
        target: '/feed.xml',
        rel: 'Self',
        type: 'Text/XML',
      },
    ]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should allow spaces around separators', () => {
    const value = ' </feed.xml>  ;  rel = "self"  ;  type = text/xml  '
    const expected: Array<HeaderLink> = [
      {
        target: '/feed.xml',
        rel: 'self',
        type: 'text/xml',
      },
    ]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should keep several rel words in one string', () => {
    const value = '</feed.xml>; rel="alternate self"'
    const expected: Array<HeaderLink> = [{ target: '/feed.xml', rel: 'alternate self' }]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should read the first of several rel parameters', () => {
    const value = '</feed.xml>; rel="self"; rel="alternate"'
    const expected: Array<HeaderLink> = [{ target: '/feed.xml', rel: 'self' }]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should return the link after a parameter with no value', () => {
    const value = '</a.js>; rel=preload; crossorigin, </feed>; rel=alternate'
    const expected: Array<HeaderLink> = [
      { target: '/a.js', rel: 'preload' },
      { target: '/feed', rel: 'alternate' },
    ]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should return the link after a trailing semicolon', () => {
    const value = '<https://example.com>; rel=preconnect;, </feed>; rel=alternate'
    const expected: Array<HeaderLink> = [
      { target: 'https://example.com', rel: 'preconnect' },
      { target: '/feed', rel: 'alternate' },
    ]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should keep a comma in the target', () => {
    const value = '</feed?tags=a,b>; rel="self"'
    const expected: Array<HeaderLink> = [{ target: '/feed?tags=a,b', rel: 'self' }]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should keep a semicolon in the target', () => {
    const value = '</feed;rel=hub>; rel="self"'
    const expected: Array<HeaderLink> = [{ target: '/feed;rel=hub', rel: 'self' }]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should ignore a link inside a quoted value', () => {
    const value = '</feed>; title="News, </other>; rel=hub"; rel="self"'
    const expected: Array<HeaderLink> = [{ target: '/feed', rel: 'self' }]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should ignore a rel inside a quoted value', () => {
    const value = '</feed>; title="News; rel=hub"; rel="self"'
    const expected: Array<HeaderLink> = [{ target: '/feed', rel: 'self' }]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should ignore a rel after an escaped quote', () => {
    const value = '</feed>; title="News \\"; rel=hub \\""; rel="self"'
    const expected: Array<HeaderLink> = [{ target: '/feed', rel: 'self' }]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should unescape a quoted value', () => {
    const value = '</feed>; rel="se\\lf"'
    const expected: Array<HeaderLink> = [{ target: '/feed', rel: 'self' }]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should ignore a parameter whose name ends in rel', () => {
    const value = '</feed>; data-rel="hub"; rel="self"'
    const expected: Array<HeaderLink> = [{ target: '/feed', rel: 'self' }]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should leave out an empty rel', () => {
    const value = '</feed>; rel=""'
    const expected: Array<HeaderLink> = [{ target: '/feed' }]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should trim the target', () => {
    const value = '< /feed >; rel="self"'
    const expected: Array<HeaderLink> = [{ target: '/feed', rel: 'self' }]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should keep an empty target', () => {
    const value = '<>; rel="self"'
    const expected: Array<HeaderLink> = [{ target: '', rel: 'self' }]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should read an unclosed quoted value to the end', () => {
    const value = '</feed>; rel="self'
    const expected: Array<HeaderLink> = [{ target: '/feed', rel: 'self' }]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should return the link after a quote inside an unquoted value', () => {
    const value = '</feed>; title=5"; rel=self, </hub>; rel=hub'
    const expected: Array<HeaderLink> = [
      { target: '/feed', rel: 'self' },
      { target: '/hub', rel: 'hub' },
    ]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should skip a target with no closing bracket', () => {
    const value = '</broken; rel="hub", </feed>; rel="self"'
    const expected: Array<HeaderLink> = [{ target: '/feed', rel: 'self' }]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should skip a target with no brackets', () => {
    const value = 'https://example.com/feed, </feed>; rel="self"'
    const expected: Array<HeaderLink> = [{ target: '/feed', rel: 'self' }]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should handle a long run of unclosed targets', () => {
    const value = ',<'.repeat(200_000)

    expect(parseLinkHeader(value)).toHaveLength(0)
  })

  it('should return no links for an empty string', () => {
    const value = ''

    expect(parseLinkHeader(value)).toHaveLength(0)
  })

  it('should return no links for a missing header', () => {
    expect(parseLinkHeader(null)).toHaveLength(0)
    expect(parseLinkHeader(undefined)).toHaveLength(0)
  })
})
