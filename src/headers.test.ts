import { describe, expect, it } from 'bun:test'
import {
  parseCacheControl,
  parseCacheMaxAge,
  parseContentTypeCharset,
  parseLinkHeader,
  parseLocation,
  parseRateLimitRemaining,
  parseRateLimitReset,
  parseRetryAfter,
} from './headers.js'
import type { CacheControl, HeaderLink } from './types/headers.js'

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

  it('should return both links when the comma between them is missing', () => {
    const value = '</hub> </feed>; rel="self"'
    const expected: Array<HeaderLink> = [{ target: '/hub' }, { target: '/feed', rel: 'self' }]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should return the link after a parameter with no comma behind it', () => {
    const value = '</hub>; rel="hub" </feed>; rel="self"'
    const expected: Array<HeaderLink> = [
      { target: '/hub', rel: 'hub' },
      { target: '/feed', rel: 'self' },
    ]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should ignore angle brackets inside a quoted value', () => {
    const value = '</feed>; title="a <b> c"; rel="self"'
    const expected: Array<HeaderLink> = [{ target: '/feed', rel: 'self' }]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should read the rel after an angle bracket in an unquoted value', () => {
    const value = '</feed>; title=I <3 RSS; rel="alternate"'
    const expected: Array<HeaderLink> = [{ target: '/feed', rel: 'alternate' }]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should read the rel after a tag in a value with single quotes', () => {
    const value = `</feed>; title='a <b> c'; rel="self"`
    const expected: Array<HeaderLink> = [{ target: '/feed', rel: 'self' }]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should skip a target with angle brackets in it', () => {
    const value = '<https://example.com/<slug>/feed>; rel="self"'

    expect(parseLinkHeader(value)).toHaveLength(0)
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

  it('should drop a closing quote that has no opening one', () => {
    const value = '</feed>; rel=alternate"; type="application/rss+xml"'
    const expected: Array<HeaderLink> = [
      { target: '/feed', rel: 'alternate', type: 'application/rss+xml' },
    ]

    expect(parseLinkHeader(value)).toEqual(expected)
  })

  it('should keep a quote in the middle of an unquoted value', () => {
    const value = '</feed>; rel=alter"nate'
    const expected: Array<HeaderLink> = [{ target: '/feed', rel: 'alter"nate' }]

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

describe('parseLocation', () => {
  const requestUrl = 'https://example.com/blog/feed'

  it('should return an absolute location', () => {
    const value = 'http://example.org/feed.xml'
    const expected = 'http://example.org/feed.xml'
    const location = parseLocation(value, requestUrl)

    expect(location?.href).toBe(expected)
  })

  it('should resolve a relative location against the request url', () => {
    const value = 'rss.xml'
    const expected = 'https://example.com/blog/rss.xml'
    const location = parseLocation(value, requestUrl)

    expect(location?.href).toBe(expected)
  })

  it('should escape raw UTF-8 bytes as they were sent', () => {
    // The bytes of /अ/feed/, each read as one character.
    const value = '/\u00e0\u00a4\u0085/feed/'
    const expected = 'https://example.com/%E0%A4%85/feed/'
    const location = parseLocation(value, requestUrl)

    expect(location?.href).toBe(expected)
  })

  it('should keep the bytes of a location that is not UTF-8', () => {
    const value = '/\u00fcber/feed'
    const expected = 'https://example.com/%FCber/feed'
    const location = parseLocation(value, requestUrl)

    expect(location?.href).toBe(expected)
  })

  it('should encode a location the runtime already decoded', () => {
    const value = '/\u0905/feed/'
    const expected = 'https://example.com/%E0%A4%85/feed/'
    const location = parseLocation(value, requestUrl)

    expect(location?.href).toBe(expected)
  })

  it('should keep an escaped location as written', () => {
    const value = '/%E0%A4%85/feed/'
    const expected = 'https://example.com/%E0%A4%85/feed/'
    const location = parseLocation(value, requestUrl)

    expect(location?.href).toBe(expected)
  })

  it('should return undefined for a location that is not http or https', () => {
    const value = 'data:text/plain,feed'

    expect(parseLocation(value, requestUrl)).toBeUndefined()
  })

  it('should return undefined for a location that is not a url', () => {
    const value = 'https://'

    expect(parseLocation(value, requestUrl)).toBeUndefined()
  })

  it('should return undefined for a missing header', () => {
    expect(parseLocation(null, requestUrl)).toBeUndefined()
    expect(parseLocation(undefined, requestUrl)).toBeUndefined()
  })
})

describe('parseRetryAfter', () => {
  const now = new Date('2026-12-27T12:00:00Z')

  it('should return seconds', () => {
    const value = '300'
    const expected = 300

    expect(parseRetryAfter(value, now)).toBe(expected)
  })

  it('should return seconds until an HTTP date', () => {
    const value = 'Sun, 27 Dec 2026 12:05:00 GMT'
    const expected = 300

    expect(parseRetryAfter(value, now)).toBe(expected)
  })

  it('should return seconds until an ISO date', () => {
    const value = '2026-12-27T12:05:00Z'
    const expected = 300

    expect(parseRetryAfter(value, now)).toBe(expected)
  })

  it('should return seconds until a date that starts with the day', () => {
    const value = '27 Dec 2026 12:05:00 GMT'
    const expected = 300

    expect(parseRetryAfter(value, now)).toBe(expected)
  })

  it('should return seconds of a number with a unit', () => {
    const value = '120s'
    const expected = 120

    expect(parseRetryAfter(value, now)).toBe(expected)
  })

  it('should return 0 for a past date', () => {
    const value = 'Sun, 27 Dec 2026 11:55:00 GMT'
    const expected = 0

    expect(parseRetryAfter(value, now)).toBe(expected)
  })

  it('should return 0 for zero', () => {
    const value = '0'
    const expected = 0

    expect(parseRetryAfter(value, now)).toBe(expected)
  })

  it('should return 0 for a negative number', () => {
    const value = '-100'
    const expected = 0

    expect(parseRetryAfter(value, now)).toBe(expected)
  })

  it('should return whole seconds of a fraction', () => {
    const value = '58.5'
    const expected = 58

    expect(parseRetryAfter(value, now)).toBe(expected)
  })

  it('should not limit a long delay', () => {
    const value = '999999'
    const expected = 999999

    expect(parseRetryAfter(value, now)).toBe(expected)
  })

  it('should read the first number of a header sent twice', () => {
    const value = '60, 120'
    const expected = 60

    expect(parseRetryAfter(value, now)).toBe(expected)
  })

  it('should read a number with spaces around it', () => {
    const value = ' 60 '
    const expected = 60

    expect(parseRetryAfter(value, now)).toBe(expected)
  })

  it('should read a number before a word', () => {
    const value = '120 seconds'
    const expected = 120

    expect(parseRetryAfter(value, now)).toBe(expected)
  })

  it('should read a number before a semicolon', () => {
    const value = '60;'
    const expected = 60

    expect(parseRetryAfter(value, now)).toBe(expected)
  })

  it('should read a number with a plus sign', () => {
    const value = '+60'
    const expected = 60

    expect(parseRetryAfter(value, now)).toBe(expected)
  })

  it('should read a number before a comment', () => {
    const value = '3600 (1 hour)'
    const expected = 3600

    expect(parseRetryAfter(value, now)).toBe(expected)
  })

  it('should read a number before a date', () => {
    const value = '60, Sun, 27 Dec 2026 20:30:00 GMT'
    const expected = 60

    expect(parseRetryAfter(value, now)).toBe(expected)
  })

  it('should read a number before a clock time in a comment', () => {
    const value = '60 (until 20:30)'
    const expected = 60

    expect(parseRetryAfter(value, now)).toBe(expected)
  })

  it('should return undefined for a word', () => {
    const value = 'invalid'

    expect(parseRetryAfter(value, now)).toBeUndefined()
  })

  it('should return undefined for a number past the largest one', () => {
    const value = '9'.repeat(400)

    expect(parseRetryAfter(value, now)).toBeUndefined()
  })

  it('should count from the current time by default', () => {
    const value = '2001-01-01T00:00:00Z'
    const expected = 0

    expect(parseRetryAfter(value)).toBe(expected)
  })

  it('should return undefined for a missing header', () => {
    expect(parseRetryAfter(null, now)).toBeUndefined()
    expect(parseRetryAfter(undefined, now)).toBeUndefined()
    expect(parseRetryAfter('', now)).toBeUndefined()
  })
})

describe('parseCacheControl', () => {
  it('should return both ages', () => {
    const value = 'max-age=60, s-maxage=0'
    const expected: CacheControl = {
      maxAge: 60,
      sharedMaxAge: 0,
      isNoStore: false,
      isNoCache: false,
      isPrivate: false,
    }

    expect(parseCacheControl(value)).toEqual(expected)
  })

  it('should keep the age beside no-cache', () => {
    const value = 'no-cache, max-age=3600'
    const expected: CacheControl = {
      maxAge: 3600,
      isNoStore: false,
      isNoCache: true,
      isPrivate: false,
    }

    expect(parseCacheControl(value)).toEqual(expected)
  })

  it('should keep the age beside no-store', () => {
    const value = 'no-store, max-age=3600'
    const expected: CacheControl = {
      maxAge: 3600,
      isNoStore: true,
      isNoCache: false,
      isPrivate: false,
    }

    expect(parseCacheControl(value)).toEqual(expected)
  })

  it('should keep the age beside private', () => {
    const value = 'private, max-age=3600'
    const expected: CacheControl = {
      maxAge: 3600,
      isNoStore: false,
      isNoCache: false,
      isPrivate: true,
    }

    expect(parseCacheControl(value)).toEqual(expected)
  })

  it('should leave out the flags of directives that name fields', () => {
    const value = 'no-cache="Set-Cookie", private="X-User", max-age=3600'
    const expected: CacheControl = {
      maxAge: 3600,
      isNoStore: false,
      isNoCache: false,
      isPrivate: false,
    }

    expect(parseCacheControl(value)).toEqual(expected)
  })

  it('should read a plain no-cache after one that names fields', () => {
    const value = 'no-cache="Set-Cookie", no-cache'
    const expected: CacheControl = {
      isNoStore: false,
      isNoCache: true,
      isPrivate: false,
    }

    expect(parseCacheControl(value)).toEqual(expected)
  })

  it('should leave out a number with a unit', () => {
    const value = 'max-age=604800s'
    const expected: CacheControl = {
      isNoStore: false,
      isNoCache: false,
      isPrivate: false,
    }

    expect(parseCacheControl(value)).toEqual(expected)
  })

  it('should return no age for a header without one', () => {
    const value = 'public'
    const expected: CacheControl = {
      isNoStore: false,
      isNoCache: false,
      isPrivate: false,
    }

    expect(parseCacheControl(value)).toEqual(expected)
  })

  it('should return undefined for a missing header', () => {
    expect(parseCacheControl(null)).toBeUndefined()
    expect(parseCacheControl(undefined)).toBeUndefined()
    expect(parseCacheControl('')).toBeUndefined()
  })
})

describe('parseCacheMaxAge', () => {
  it('should return max-age', () => {
    const value = 'max-age=3600'
    const expected = 3600

    expect(parseCacheMaxAge(value)).toBe(expected)
  })

  it('should return max-age among other directives', () => {
    const value = 'public, max-age=1800, must-revalidate'
    const expected = 1800

    expect(parseCacheMaxAge(value)).toBe(expected)
  })

  it('should return s-maxage', () => {
    const value = 's-maxage=3600'
    const expected = 3600

    expect(parseCacheMaxAge(value)).toBe(expected)
  })

  it('should prefer s-maxage over a longer max-age', () => {
    const value = 'max-age=86400, s-maxage=1800'
    const expected = 1800

    expect(parseCacheMaxAge(value)).toBe(expected)
  })

  it('should return zero when s-maxage is zero', () => {
    const value = 's-maxage=0, max-age=3600'
    const expected = 0

    expect(parseCacheMaxAge(value)).toBe(expected)
  })

  it('should return max-age when s-maxage is no number', () => {
    const value = 's-maxage=invalid, max-age=3600'
    const expected = 3600

    expect(parseCacheMaxAge(value)).toBe(expected)
  })

  it('should read a directive in any case', () => {
    const value = 'Max-Age=3600'
    const expected = 3600

    expect(parseCacheMaxAge(value)).toBe(expected)
  })

  it('should read a quoted number', () => {
    const value = 'max-age="3600"'
    const expected = 3600

    expect(parseCacheMaxAge(value)).toBe(expected)
  })

  it('should allow spaces around the equals sign', () => {
    const value = 'max-age = 3600'
    const expected = 3600

    expect(parseCacheMaxAge(value)).toBe(expected)
  })

  it('should read a directive after a semicolon', () => {
    const value = 'public; max-age=3600'
    const expected = 3600

    expect(parseCacheMaxAge(value)).toBe(expected)
  })

  it('should return undefined for a header wholly in quotes', () => {
    const value = '"max-age=3600"'

    expect(parseCacheMaxAge(value)).toBeUndefined()
  })

  it('should ignore a directive name used as a value', () => {
    const value = 'extension=private, max-age=3600'
    const expected = 3600

    expect(parseCacheMaxAge(value)).toBe(expected)
  })

  it('should return undefined under no-store', () => {
    const value = 'no-store, max-age=3600'

    expect(parseCacheMaxAge(value)).toBeUndefined()
  })

  it('should return undefined under no-cache', () => {
    const value = 'no-cache, max-age=3600'

    expect(parseCacheMaxAge(value)).toBeUndefined()
  })

  it('should return undefined when no-cache comes after the age', () => {
    const value = 'max-age=3600, no-cache'

    expect(parseCacheMaxAge(value)).toBeUndefined()
  })

  it('should read no-cache in any case', () => {
    const value = 'No-Cache, max-age=3600'

    expect(parseCacheMaxAge(value)).toBeUndefined()
  })

  it('should return undefined for s-maxage under no-cache', () => {
    const value = 'no-cache, s-maxage=3600'

    expect(parseCacheMaxAge(value)).toBeUndefined()
  })

  it('should return max-age when no-cache names fields', () => {
    const value = 'no-cache="Set-Cookie", max-age=3600'
    const expected = 3600

    expect(parseCacheMaxAge(value)).toBe(expected)
  })

  it('should return max-age when no-cache names a field without quotes', () => {
    const value = 'no-cache=Set-Cookie, max-age=3600'
    const expected = 3600

    expect(parseCacheMaxAge(value)).toBe(expected)
  })

  it('should return undefined under private', () => {
    const value = 'private, max-age=3600'

    expect(parseCacheMaxAge(value)).toBeUndefined()
  })

  it('should return max-age when private names fields', () => {
    const value = 'private="Set-Cookie", max-age=3600'
    const expected = 3600

    expect(parseCacheMaxAge(value)).toBe(expected)
  })

  it('should ignore no-store at the start of another name', () => {
    const value = 'no-store-remote, max-age=3600'
    const expected = 3600

    expect(parseCacheMaxAge(value)).toBe(expected)
  })

  it('should ignore directives inside a quoted string', () => {
    const value = 'extension="no-store, max-age=60", max-age=3600'
    const expected = 3600

    expect(parseCacheMaxAge(value)).toBe(expected)
  })

  it('should return the first of two values', () => {
    const value = 'max-age=300, public, max-age=1800'
    const expected = 300

    expect(parseCacheMaxAge(value)).toBe(expected)
  })

  it('should return undefined when the first of two values is no number', () => {
    const value = 'max-age=invalid, max-age=3600'

    expect(parseCacheMaxAge(value)).toBeUndefined()
  })

  it('should cap a number too large for a cache', () => {
    const value = 'max-age=99999999999'
    const expected = 2147483648

    expect(parseCacheMaxAge(value)).toBe(expected)
  })

  it('should ignore max-age at the end of another name', () => {
    const value = 'x-max-age=60'

    expect(parseCacheMaxAge(value)).toBeUndefined()
  })

  it('should ignore s-maxage at the end of another name', () => {
    const value = 'x-s-maxage=60, max-age=3600'
    const expected = 3600

    expect(parseCacheMaxAge(value)).toBe(expected)
  })

  it('should return zero for zero max-age', () => {
    const value = 'max-age=0'
    const expected = 0

    expect(parseCacheMaxAge(value)).toBe(expected)
  })

  it('should return undefined for negative max-age', () => {
    const value = 'max-age=-100'

    expect(parseCacheMaxAge(value)).toBeUndefined()
  })

  it('should return undefined for max-age that is no number', () => {
    const value = 'max-age=invalid'

    expect(parseCacheMaxAge(value)).toBeUndefined()
  })

  it('should return undefined for a number with a unit', () => {
    const value = 'max-age=604800s'

    expect(parseCacheMaxAge(value)).toBeUndefined()
  })

  it('should return undefined for a fraction', () => {
    const value = 'max-age=300.0'

    expect(parseCacheMaxAge(value)).toBeUndefined()
  })

  it('should return undefined with no max-age', () => {
    const value = 'public'

    expect(parseCacheMaxAge(value)).toBeUndefined()
  })

  it('should return undefined for a missing header', () => {
    expect(parseCacheMaxAge(null)).toBeUndefined()
    expect(parseCacheMaxAge(undefined)).toBeUndefined()
  })

  it('should read a long run of open quotes in linear time', () => {
    const value = `${'="\\'.repeat(200_000)}, max-age=3600`
    const expected = 3600

    expect(parseCacheMaxAge(value)).toBe(expected)
  })
})

describe('parseRateLimitReset', () => {
  const now = new Date('2026-12-27T12:00:00Z')

  it('should return seconds of RateLimit-Reset', () => {
    const value = new Headers({ 'ratelimit-reset': '180' })
    const expected = 180

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should read RateLimit-Reset before a window', () => {
    const value = new Headers({ 'ratelimit-reset': '60;w=60' })
    const expected = 60

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should read a date with no time in X-RateLimit-Reset', () => {
    const value = new Headers({ 'x-ratelimit-reset': '2026-12-28' })
    const expected = 43200

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should read a timestamp with an exponent in X-RateLimit-Reset', () => {
    const value = new Headers({ 'x-ratelimit-reset': '1.79837286e+09' })
    const expected = 60

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should read a timestamp in RateLimit-Reset', () => {
    const value = new Headers({ 'ratelimit-reset': '1798373400' })
    const expected = 600

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should read the reset value of RateLimit', () => {
    const value = new Headers({ ratelimit: 'limit=100, remaining=0, reset=120' })
    const expected = 120

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should read the t value of RateLimit', () => {
    const value = new Headers({ ratelimit: '"default";r=3;t=90' })
    const expected = 90

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should return seconds of X-RateLimit-Reset', () => {
    const value = new Headers({ 'x-ratelimit-reset': '58' })
    const expected = 58

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should return whole seconds of a fraction', () => {
    const value = new Headers({ 'x-ratelimit-reset': '58.5' })
    const expected = 58

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should read a timestamp in seconds in X-RateLimit-Reset', () => {
    const value = new Headers({ 'x-ratelimit-reset': '1798373400' })
    const expected = 600

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should read a timestamp in milliseconds in X-RateLimit-Reset', () => {
    const value = new Headers({ 'x-ratelimit-reset': '1798373400000' })
    const expected = 600

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should read an ISO date in X-RateLimit-Reset', () => {
    const value = new Headers({ 'x-ratelimit-reset': '2026-12-27T12:10:00Z' })
    const expected = 600

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should read X-Rate-Limit-Reset', () => {
    const value = new Headers({ 'x-rate-limit-reset': '120' })
    const expected = 120

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should read the first number of a header sent twice', () => {
    const value = new Headers({ 'x-ratelimit-reset': '1798373400, 1798373100' })
    const expected = 600

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should return 0 for a past timestamp in seconds', () => {
    const value = new Headers({ 'x-ratelimit-reset': '1798372500' })
    const expected = 0

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should return 0 for a past timestamp in milliseconds', () => {
    const value = new Headers({ 'x-ratelimit-reset': '1798372500000' })
    const expected = 0

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should return 0 for a past ISO date', () => {
    const value = new Headers({ 'x-ratelimit-reset': '2026-12-27T11:55:00Z' })
    const expected = 0

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should read the largest delay before timestamps start', () => {
    const value = new Headers({ 'x-ratelimit-reset': '999999999' })
    const expected = 999999999

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should read the first timestamp', () => {
    const value = new Headers({ 'x-ratelimit-reset': '1000000000' })
    const expected = 0

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should prefer RateLimit-Reset over RateLimit', () => {
    const value = new Headers({
      'ratelimit-reset': '100',
      ratelimit: 'reset=200',
    })
    const expected = 100

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should prefer RateLimit over X-RateLimit-Reset', () => {
    const value = new Headers({
      ratelimit: 'reset=100',
      'x-ratelimit-reset': '200',
    })
    const expected = 100

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should read the next header when one holds no number', () => {
    const value = new Headers({
      'ratelimit-reset': 'invalid',
      'x-ratelimit-reset': '200',
    })
    const expected = 200

    expect(parseRateLimitReset(value, now)).toBe(expected)
  })

  it('should ignore Retry-After', () => {
    const value = new Headers({ 'retry-after': '100' })

    expect(parseRateLimitReset(value, now)).toBeUndefined()
  })

  it('should ignore a name that ends in t', () => {
    const value = new Headers({ ratelimit: 'limit=100' })

    expect(parseRateLimitReset(value, now)).toBeUndefined()
  })

  it('should return undefined for a negative number', () => {
    const value = new Headers({ 'x-ratelimit-reset': '-5' })

    expect(parseRateLimitReset(value, now)).toBeUndefined()
  })

  it('should return undefined for a word', () => {
    const value = new Headers({ 'x-ratelimit-reset': 'invalid' })

    expect(parseRateLimitReset(value, now)).toBeUndefined()
  })

  it('should count from the current time by default', () => {
    const value = new Headers({ 'x-ratelimit-reset': '1000000000' })
    const expected = 0

    expect(parseRateLimitReset(value)).toBe(expected)
  })

  it('should return undefined with no reset header', () => {
    const value = new Headers()

    expect(parseRateLimitReset(value, now)).toBeUndefined()
  })
})

describe('parseRateLimitRemaining', () => {
  it('should read RateLimit-Remaining', () => {
    const value = new Headers({ 'ratelimit-remaining': '42' })
    const expected = 42

    expect(parseRateLimitRemaining(value)).toBe(expected)
  })

  it('should read X-RateLimit-Remaining', () => {
    const value = new Headers({ 'x-ratelimit-remaining': '42' })
    const expected = 42

    expect(parseRateLimitRemaining(value)).toBe(expected)
  })

  it('should read X-RateLimit-Remaining before a window', () => {
    const value = new Headers({ 'x-ratelimit-remaining': '119;w=60' })
    const expected = 119

    expect(parseRateLimitRemaining(value)).toBe(expected)
  })

  it('should read a fraction in X-RateLimit-Remaining', () => {
    const value = new Headers({ 'x-ratelimit-remaining': '0.0' })
    const expected = 0

    expect(parseRateLimitRemaining(value)).toBe(expected)
  })

  it('should read the remaining value of RateLimit', () => {
    const value = new Headers({ ratelimit: 'limit=100, remaining=7, reset=120' })
    const expected = 7

    expect(parseRateLimitRemaining(value)).toBe(expected)
  })

  it('should read the r value of RateLimit', () => {
    const value = new Headers({ ratelimit: '"default";r=3;t=90' })
    const expected = 3

    expect(parseRateLimitRemaining(value)).toBe(expected)
  })

  it('should prefer RateLimit over X-RateLimit-Remaining', () => {
    const value = new Headers({
      ratelimit: 'remaining=5, reset=60',
      'x-ratelimit-remaining': '99',
    })
    const expected = 5

    expect(parseRateLimitRemaining(value)).toBe(expected)
  })

  it('should return undefined for a word', () => {
    const value = new Headers({ 'x-ratelimit-remaining': 'unlimited' })

    expect(parseRateLimitRemaining(value)).toBeUndefined()
  })

  it('should return undefined with no remaining header', () => {
    const value = new Headers()

    expect(parseRateLimitRemaining(value)).toBeUndefined()
  })
})

describe('parseContentTypeCharset', () => {
  it('should return the charset', () => {
    const value = 'text/xml; charset=gbk'
    const expected = 'gbk'

    expect(parseContentTypeCharset(value)).toBe(expected)
  })

  it('should keep letter case of the charset', () => {
    const value = 'text/xml; charset=UTF-8'
    const expected = 'UTF-8'

    expect(parseContentTypeCharset(value)).toBe(expected)
  })

  it('should read the name in any case', () => {
    const value = 'text/xml; Charset=gbk'
    const expected = 'gbk'

    expect(parseContentTypeCharset(value)).toBe(expected)
  })

  it('should read the charset before another parameter', () => {
    const value = 'text/xml; charset=ISO-8859-1; boundary=part'
    const expected = 'ISO-8859-1'

    expect(parseContentTypeCharset(value)).toBe(expected)
  })

  it('should read a charset in double quotes', () => {
    const value = 'text/xml; charset="gbk"'
    const expected = 'gbk'

    expect(parseContentTypeCharset(value)).toBe(expected)
  })

  it('should read a charset in single quotes', () => {
    const value = "text/xml; charset='gbk'"
    const expected = 'gbk'

    expect(parseContentTypeCharset(value)).toBe(expected)
  })

  it('should read the first charset of a header sent twice', () => {
    const value = 'text/xml; charset=utf-8, text/xml;charset=gbk'
    const expected = 'utf-8'

    expect(parseContentTypeCharset(value)).toBe(expected)
  })

  it('should read a charset with no separator before it', () => {
    const value = 'text/xmlcharset=gbk'
    const expected = 'gbk'

    expect(parseContentTypeCharset(value)).toBe(expected)
  })

  it('should return undefined for an empty charset before another parameter', () => {
    const value = 'text/xml; charset= boundary=part'

    expect(parseContentTypeCharset(value)).toBeUndefined()
  })

  it('should ignore a name that ends in charset', () => {
    const value = 'text/xml; x-charset=gbk'

    expect(parseContentTypeCharset(value)).toBeUndefined()
  })

  it('should return undefined for an empty quoted charset', () => {
    const value = 'text/xml; charset=""'

    expect(parseContentTypeCharset(value)).toBeUndefined()
  })

  it('should return undefined with no charset', () => {
    const value = 'text/xml'

    expect(parseContentTypeCharset(value)).toBeUndefined()
  })

  it('should return undefined for a missing header', () => {
    expect(parseContentTypeCharset(null)).toBeUndefined()
    expect(parseContentTypeCharset(undefined)).toBeUndefined()
    expect(parseContentTypeCharset('')).toBeUndefined()
  })
})
