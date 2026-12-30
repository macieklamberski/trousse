import { describe, expect, it } from 'bun:test'
import type { HostPattern, NormalizeOptions, ParamOptions } from './types/urls.js'
import {
  addMissingScheme,
  collapseSlashRuns,
  composeFragment,
  composeQuery,
  createUrlSpellings,
  createUrlVariants,
  decodeBase64,
  decodeBase64Binary,
  decodeBase64Url,
  decodeBase64UrlBinary,
  decodeFormPart,
  decodePath,
  decodePathSegment,
  decodePercent,
  encodePathSegment,
  filterQuery,
  fixEscapedAmpersands,
  fixMalformedHost,
  fixMalformedQuery,
  fixMalformedScheme,
  foldUri,
  getFragmentParam,
  getFragmentParams,
  getFragmentParamValues,
  getHostname,
  getOrigin,
  getParentDomains,
  getPathSegments,
  getQueryPairs,
  getQueryParam,
  getQueryParams,
  getQueryParamValues,
  getRegistrableDomain,
  getSequenceLength,
  getSubdomain,
  getWwwPair,
  hasFragmentParam,
  hasQueryParam,
  isBrandDomainOf,
  isDeadHref,
  isHostname,
  isHostOf,
  isHostOrSubdomainOf,
  isHttpUrl,
  isIpAddress,
  isRegionHostOf,
  isSubdomainOf,
  isUtf8Binary,
  matchesHostPattern,
  normalizeUrl,
  parseHttpUrl,
  parseUrl,
  repairUrl,
  resolveFeedScheme,
  resolveUrl,
  stripUrlIgnorableChars,
  stripWww,
  toPercentEscape,
  trimUrlStart,
  trimUrlValues,
  upgradeScheme,
} from './urls.js'

const blogsRegex = /^blogs\.example\.(?:com|co\.[a-z]{2}|com\.[a-z]{2}|[a-z]{2})$/
const blogExampleRegex = /^blog\.example\.com$/
const optionalBlogRegex = /^(?:blog\.)?example\.com$/
const emojiPathRegex = /^\/emoji\//
const globalEmojiPathRegex = /^\/emoji\//g

const defaultOptions: NormalizeOptions = {
  stripScheme: true,
  stripAuthentication: false,
  stripWww: true,
  stripTrailingSlash: true,
  stripRootSlash: true,
  collapseSlashes: true,
  stripFragment: true,
  sortQueryParams: true,
  stripQuery: false,
  stripEmptyQuery: true,
  lowercaseQuery: false,
  normalizeEncoding: true,
  normalizeUnicode: true,
}

describe('parseUrl', () => {
  it('should parse a valid URL string', () => {
    const parsed = parseUrl('https://example.com/path')

    expect(parsed?.hostname).toBe('example.com')
  })

  it('should return undefined for an undefined value', () => {
    expect(parseUrl(undefined)).toBeUndefined()
  })

  it('should return undefined for a null value even with a base', () => {
    expect(parseUrl(null, 'https://example.com/')).toBeUndefined()
  })

  it('should return a URL instance as-is', () => {
    const value = new URL('https://example.com/path')

    expect(parseUrl(value)).toBe(value)
  })

  it('should resolve a relative URL against a base', () => {
    const parsed = parseUrl('/feed.xml', 'https://example.com/blog')

    expect(parsed?.href).toBe('https://example.com/feed.xml')
  })

  it('should re-resolve a URL instance when a base is given', () => {
    const value = new URL('https://example.com/path')

    const parsed = parseUrl(value, 'https://other.com')

    expect(parsed?.href).toBe('https://example.com/path')
  })

  it('should return undefined for invalid URLs', () => {
    expect(parseUrl('not a url')).toBeUndefined()
    expect(parseUrl('')).toBeUndefined()
  })

  it('should return undefined for a relative URL without a base', () => {
    expect(parseUrl('/feed.xml')).toBeUndefined()
  })

  it('should fall back to the constructor when URL.parse is missing', () => {
    const nativeParse = URL.parse
    Object.defineProperty(URL, 'parse', { value: undefined, configurable: true })

    try {
      const parsed = parseUrl('https://example.com/path')

      expect(parsed?.hostname).toBe('example.com')
      expect(parseUrl('not a url')).toBeUndefined()
    } finally {
      Object.defineProperty(URL, 'parse', { value: nativeParse, configurable: true })
    }
  })
})

describe('getOrigin', () => {
  it('should return the scheme, host and port of a url', () => {
    expect(getOrigin('https://social.example:8443/@alice/123')).toBe('https://social.example:8443')
  })

  it('should accept a URL instance', () => {
    expect(getOrigin(new URL('https://example.com/feed.xml'))).toBe('https://example.com')
  })

  it('should return undefined for a url with no host', () => {
    expect(getOrigin('javascript:/@alice/123')).toBeUndefined()
  })

  it('should return undefined for a scheme with an opaque origin', () => {
    expect(getOrigin('podcast://example.com/feed.xml')).toBeUndefined()
  })

  it('should return undefined for an invalid or missing url', () => {
    expect(getOrigin('not a url')).toBeUndefined()
    expect(getOrigin(undefined)).toBeUndefined()
  })
})

describe('getParentDomains', () => {
  it('should return every parent of a hostname, longest first', () => {
    const value = 'a.b.example.com'
    const expected = ['b.example.com', 'example.com', 'com']

    expect(getParentDomains(value)).toEqual(expected)
  })

  it('should return nothing for a hostname of one label', () => {
    const value = 'localhost'

    expect(getParentDomains(value)).toHaveLength(0)
  })

  it('should keep the shortest 126 parents of a hostname with more labels', () => {
    const value = `${'a.'.repeat(200)}example.com`
    const parents = getParentDomains(value)

    expect(parents).toHaveLength(126)
    expect(parents.at(-2)).toBe('example.com')
  })
})

describe('getPathSegments', () => {
  it('should split the pathname into segments', () => {
    expect(getPathSegments('https://example.com/blog/feed.xml')).toEqual(['blog', 'feed.xml'])
  })

  it('should drop empty segments from leading, trailing, and double slashes', () => {
    expect(getPathSegments('https://example.com/blog//post/')).toEqual(['blog', 'post'])
  })

  it('should return empty array for the root path', () => {
    expect(getPathSegments('https://example.com/')).toHaveLength(0)
    expect(getPathSegments('https://example.com')).toHaveLength(0)
  })

  it('should accept a URL instance', () => {
    expect(getPathSegments(new URL('https://example.com/a/b'))).toEqual(['a', 'b'])
  })

  it('should return empty array for invalid URLs', () => {
    expect(getPathSegments('not a url')).toHaveLength(0)
  })

  it('should ignore query and hash', () => {
    expect(getPathSegments('https://example.com/a/b?c=d#e')).toEqual(['a', 'b'])
  })

  it('should split a bare path', () => {
    const value = '/blog/feed.xml'
    const expected = ['blog', 'feed.xml']

    expect(getPathSegments(value)).toEqual(expected)
  })

  it('should drop empty segments of a bare path', () => {
    const value = '/blog//post/'
    const expected = ['blog', 'post']

    expect(getPathSegments(value)).toEqual(expected)
  })

  it('should ignore the query and hash of a bare path', () => {
    const value = '/a/b?c=/d#/e'
    const expected = ['a', 'b']

    expect(getPathSegments(value)).toEqual(expected)
  })

  it('should return empty array for the bare root path', () => {
    const value = '/'

    expect(getPathSegments(value)).toHaveLength(0)
  })

  it('should return empty array for a path with no leading slash', () => {
    const value = 'blog/feed.xml'

    expect(getPathSegments(value)).toHaveLength(0)
  })

  it('should return empty array for a protocol-relative url', () => {
    const value = '//example.com/blog/feed.xml'

    expect(getPathSegments(value)).toHaveLength(0)
  })

  it('should return empty array for a protocol-relative url with a tab between the slashes', () => {
    const value = '/\t/example.com/blog/feed.xml'

    expect(getPathSegments(value)).toHaveLength(0)
  })
})

describe('isHostOf', () => {
  it('should match a host written in Unicode', () => {
    expect(isHostOf('https://bücher.de/feed', 'bücher.de')).toBe(true)
    expect(isHostOf('https://bücher.de/feed', ['example.com', 'bücher.de'])).toBe(true)
  })

  it('should not match a Unicode pattern that is not a valid host', () => {
    expect(isHostOf('https://bücher.de/feed', 'bü cher.de')).toBe(false)
  })

  it('should match a fully qualified host with a trailing dot', () => {
    expect(isHostOf('https://example.com./feed', 'example.com')).toBe(true)
  })

  it('should match the exact hostname for a string input', () => {
    expect(isHostOf('https://example.com/path', 'example.com')).toBe(true)
  })

  it('should match the exact hostname for a URL instance', () => {
    const value = new URL('https://example.com/path')

    expect(isHostOf(value, 'example.com')).toBe(true)
  })

  it('should not match a different hostname for a URL instance', () => {
    const value = new URL('https://sub.example.com/path')

    expect(isHostOf(value, 'example.com')).toBe(false)
  })

  it('should match hostnames case-insensitively', () => {
    expect(isHostOf('https://EXAMPLE.com/path', 'example.com')).toBe(true)
  })

  it('should match host patterns case-insensitively', () => {
    expect(isHostOf('https://example.com/path', 'EXAMPLE.com')).toBe(true)
  })

  it('should match hosts given as an array', () => {
    expect(isHostOf('https://example.com/path', ['other.com', 'example.com'])).toBe(true)
  })

  it('should accept a readonly array of hosts', () => {
    const hosts: ReadonlyArray<string> = ['other.com', 'example.com']

    expect(isHostOf('https://example.com/path', hosts)).toBe(true)
  })

  it('should not match subdomains', () => {
    expect(isHostOf('https://sub.example.com/path', 'example.com')).toBe(false)
  })

  it('should return false for invalid URLs', () => {
    expect(isHostOf('not a url', 'example.com')).toBe(false)
  })

  it('should match a pattern with a trailing dot', () => {
    expect(isHostOf('https://example.com./feed', 'example.com.')).toBe(true)
    expect(isHostOf('https://example.com/feed', 'example.com.')).toBe(true)
  })

  it('should match a host by a pattern', () => {
    const value = 'https://blogs.example.com.br/'

    expect(isHostOf(value, blogsRegex)).toBe(true)
  })

  it('should match a host by a pattern in a list with strings', () => {
    const value = 'https://blogs.example.co.uk/'

    expect(isHostOf(value, ['example.com', blogsRegex])).toBe(true)
  })

  it('should match a host by a string in a list with patterns', () => {
    const value = 'https://example.com/'

    expect(isHostOf(value, [blogsRegex, 'example.com'])).toBe(true)
  })

  it('should not match a subdomain by a pattern', () => {
    const value = 'https://alice.blogs.example.de/'

    expect(isHostOf(value, blogsRegex)).toBe(false)
  })

  it('should not match a www host by a pattern', () => {
    const value = 'https://www.blogs.example.de/'

    expect(isHostOf(value, blogsRegex)).toBe(false)
  })

  it('should match a pattern against an uppercase hostname', () => {
    const value = 'javascript://BLOGS.EXAMPLE.DE/'

    expect(isHostOf(value, blogsRegex)).toBe(true)
  })

  it('should return false for invalid URLs with a pattern', () => {
    expect(isHostOf('not a url', blogsRegex)).toBe(false)
  })

  it('should match a global pattern on every call', () => {
    const value = 'https://blogs.example.de/'
    const globalRegex = /^blogs\.example\.de$/g

    expect(isHostOf(value, globalRegex)).toBe(true)
    expect(isHostOf(value, globalRegex)).toBe(true)
  })

  it('should match by a cached pattern as by a fresh one', () => {
    const value = 'https://example.net/feed'

    expect(isHostOf(value, 'Example.net')).toBe(true)
    expect(isHostOf(value, 'Example.net')).toBe(true)
  })

  it('should not match another host by a cached pattern', () => {
    expect(isHostOf('https://example.net/feed', 'example.net')).toBe(true)
    expect(isHostOf('https://example.org/feed', 'example.net')).toBe(false)
  })

  it('should match by a pattern after the cache empties at its limit', () => {
    const value = 'https://example.net/feed'
    const otherHosts = Array.from({ length: 1000 }, (_, index) => `host-${index}.example.org`)

    expect(isHostOf(value, 'example.net')).toBe(true)
    expect(isHostOf(value, otherHosts)).toBe(false)
    expect(isHostOf(value, 'example.net')).toBe(true)
  })

  it('should match an uppercase pattern with a trailing dot', () => {
    const value = 'https://example.com/feed'

    expect(isHostOf(value, 'EXAMPLE.COM.')).toBe(true)
  })
})

describe('isSubdomainOf', () => {
  it('should match a regex parent of a host of 200000 labels', () => {
    const value = `https://${'a.'.repeat(200000)}blogs.example.de/`

    expect(isSubdomainOf(value, [blogsRegex])).toBe(true)
  })

  it('should match a subdomain of a domain written in Unicode', () => {
    expect(isSubdomainOf('https://shop.bücher.de/feed', 'bücher.de')).toBe(true)
  })

  it('should match a fully qualified subdomain with a trailing dot', () => {
    expect(isSubdomainOf('https://sub.example.com./feed', 'example.com')).toBe(true)
  })

  it('should match subdomains for a string input', () => {
    expect(isSubdomainOf('https://sub.example.com/path', 'example.com')).toBe(true)
  })

  it('should match subdomains for a URL instance', () => {
    const value = new URL('https://sub.example.com/path')

    expect(isSubdomainOf(value, 'example.com')).toBe(true)
  })

  it('should not match the bare domain for a URL instance', () => {
    const value = new URL('https://example.com/path')

    expect(isSubdomainOf(value, 'example.com')).toBe(false)
  })

  it('should match domains given as an array', () => {
    expect(isSubdomainOf('https://sub.example.com/path', ['other.com', 'example.com'])).toBe(true)
  })

  it('should accept a readonly array of domains', () => {
    const domains: ReadonlyArray<string> = ['other.com', 'example.com']

    expect(isSubdomainOf('https://sub.example.com/path', domains)).toBe(true)
  })

  it('should match domain patterns case-insensitively', () => {
    expect(isSubdomainOf('https://sub.example.com/path', 'EXAMPLE.com')).toBe(true)
  })

  it('should not match the bare domain', () => {
    expect(isSubdomainOf('https://example.com/path', 'example.com')).toBe(false)
  })

  it('should not match a different domain sharing a suffix', () => {
    expect(isSubdomainOf('https://myshop.example/path', 'shop.example')).toBe(false)
  })

  it('should return false for invalid URLs', () => {
    expect(isSubdomainOf('not a url', 'example.com')).toBe(false)
  })

  it('should match a pattern with surrounding spaces or a trailing dot', () => {
    expect(isSubdomainOf('https://a.example.com/feed', ' example.com ')).toBe(true)
    expect(isSubdomainOf('https://a.example.com/feed', 'example.com.')).toBe(true)
  })

  it('should match a pattern with a space before its trailing dot', () => {
    const value = 'https://a.example.com/feed'

    expect(isSubdomainOf(value, 'example.com .')).toBe(true)
  })

  it('should match a subdomain by a pattern', () => {
    const value = 'https://alice.blogs.example.com.br/'

    expect(isSubdomainOf(value, blogsRegex)).toBe(true)
  })

  it('should match a nested subdomain by a pattern', () => {
    const value = 'https://a.b.blogs.example.de/'

    expect(isSubdomainOf(value, blogsRegex)).toBe(true)
  })

  it('should match a www subdomain by a pattern', () => {
    const value = 'https://www.blogs.example.de/'

    expect(isSubdomainOf(value, blogsRegex)).toBe(true)
  })

  it('should match a subdomain by a pattern in a list with strings', () => {
    const value = 'https://alice.blogs.example.co.uk/'

    expect(isSubdomainOf(value, ['example.com', blogsRegex])).toBe(true)
  })

  it('should match a subdomain by a string in a list with patterns', () => {
    const value = 'https://alice.example.com/'

    expect(isSubdomainOf(value, [blogsRegex, 'example.com'])).toBe(true)
  })

  it('should match an uppercase hostname by a string in a list with patterns', () => {
    const value = 'javascript://ALICE.EXAMPLE.COM/'

    expect(isSubdomainOf(value, [blogsRegex, 'example.com'])).toBe(true)
  })

  it('should not match the bare domain by a string in a list with patterns', () => {
    const value = 'https://example.com/'

    expect(isSubdomainOf(value, [blogsRegex, 'example.com'])).toBe(false)
  })

  it('should not match the bare domain by a pattern', () => {
    const value = 'https://blogs.example.com.br/'

    expect(isSubdomainOf(value, blogsRegex)).toBe(false)
  })

  it('should not match a pattern against part of a label', () => {
    const value = 'https://myblogs.example.de/'

    expect(isSubdomainOf(value, blogsRegex)).toBe(false)
  })

  it('should match a pattern against an uppercase hostname', () => {
    const value = 'javascript://ALICE.BLOGS.EXAMPLE.DE/'

    expect(isSubdomainOf(value, blogsRegex)).toBe(true)
  })

  it('should return false for invalid URLs with a pattern', () => {
    expect(isSubdomainOf('not a url', blogsRegex)).toBe(false)
  })

  it('should match a global pattern on every call', () => {
    const value = 'https://alice.blogs.example.de/'
    const globalRegex = /^blogs\.example\.de$/g

    expect(isSubdomainOf(value, globalRegex)).toBe(true)
    expect(isSubdomainOf(value, globalRegex)).toBe(true)
  })

  it('should match by a cached pattern as by a fresh one', () => {
    const value = 'https://shop.example.net/feed'

    expect(isSubdomainOf(value, 'Example.net')).toBe(true)
    expect(isSubdomainOf(value, 'Example.net')).toBe(true)
  })

  it('should not match another domain by a cached pattern', () => {
    expect(isSubdomainOf('https://shop.example.net/feed', 'example.net')).toBe(true)
    expect(isSubdomainOf('https://shop.example.org/feed', 'example.net')).toBe(false)
  })

  it('should match by a pattern after the cache empties at its limit', () => {
    const value = 'https://shop.example.net/feed'
    const otherDomains = Array.from({ length: 1000 }, (_, index) => `domain-${index}.example.org`)

    expect(isSubdomainOf(value, 'example.net')).toBe(true)
    expect(isSubdomainOf(value, otherDomains)).toBe(false)
    expect(isSubdomainOf(value, 'example.net')).toBe(true)
  })

  it('should match an uppercase pattern with a trailing dot', () => {
    const value = 'https://shop.example.com/feed'

    expect(isSubdomainOf(value, 'EXAMPLE.COM.')).toBe(true)
  })
})

describe('isHttpUrl', () => {
  it('should return true for http and https URLs', () => {
    expect(isHttpUrl('https://example.com/feed.xml')).toBe(true)
    expect(isHttpUrl('http://example.com/feed.xml')).toBe(true)
  })

  it('should return true for a URL instance', () => {
    expect(isHttpUrl(new URL('https://example.com'))).toBe(true)
  })

  it('should match the scheme case-insensitively', () => {
    expect(isHttpUrl('HTTPS://example.com')).toBe(true)
  })

  it('should return false for other schemes', () => {
    expect(isHttpUrl('javascript:subscribe()')).toBe(false)
    expect(isHttpUrl('mailto:rss@example.com')).toBe(false)
    expect(isHttpUrl('file:///Users/alice/feed.xml')).toBe(false)
    expect(isHttpUrl('ftp://example.com/feed.xml')).toBe(false)
  })

  it('should return false for relative and invalid URLs', () => {
    expect(isHttpUrl('/feed.xml')).toBe(false)
    expect(isHttpUrl('not a url')).toBe(false)
  })
})

describe('isHostOrSubdomainOf', () => {
  it('should match the bare domain', () => {
    expect(isHostOrSubdomainOf('https://example.com/@alice', 'example.com')).toBe(true)
  })

  it('should match a subdomain', () => {
    expect(isHostOrSubdomainOf('https://alice.example.com/', 'example.com')).toBe(true)
  })

  it('should match domains given as an array', () => {
    expect(isHostOrSubdomainOf('https://alice.example.org/', ['example.com', 'example.org'])).toBe(
      true,
    )
  })

  it('should not match a different domain sharing a suffix', () => {
    expect(isHostOrSubdomainOf('https://myshop.example/', 'shop.example')).toBe(false)
  })

  it('should return false for invalid URLs', () => {
    expect(isHostOrSubdomainOf('not a url', 'example.com')).toBe(false)
  })

  it('should match the bare domain by a pattern', () => {
    const value = 'https://blogs.example.com.br/'

    expect(isHostOrSubdomainOf(value, blogsRegex)).toBe(true)
  })

  it('should match a subdomain by a pattern', () => {
    const value = 'https://alice.blogs.example.com.br/'

    expect(isHostOrSubdomainOf(value, blogsRegex)).toBe(true)
  })

  it('should match by a pattern in a list with strings', () => {
    const value = 'https://alice.blogs.example.de/'

    expect(isHostOrSubdomainOf(value, ['example.com', blogsRegex])).toBe(true)
  })

  it('should match the bare domain by a string in a list with patterns', () => {
    const value = 'https://example.com/'

    expect(isHostOrSubdomainOf(value, [blogsRegex, 'example.com'])).toBe(true)
  })

  it('should not match another domain by a pattern', () => {
    const value = 'https://myblogs.example.de/'

    expect(isHostOrSubdomainOf(value, blogsRegex)).toBe(false)
  })
})

describe('matchesHostPattern', () => {
  const patterns: Array<HostPattern> = [{ host: 'example.com' }]
  const pathPatterns: Array<HostPattern> = [{ host: 'example.com', path: emojiPathRegex }]

  it('should return true for a url on the pattern host', () => {
    const value = 'https://example.com/images/photo.png'

    expect(matchesHostPattern(value, patterns)).toBe(true)
  })

  it('should return true for a url on a subdomain of the pattern host', () => {
    const value = 'https://cdn.example.com/images/photo.png'

    expect(matchesHostPattern(value, patterns)).toBe(true)
  })

  it('should return true for a url on any host of a pattern listing several', () => {
    const value = 'https://example.net/images/photo.png'
    const hostsPatterns: Array<HostPattern> = [{ host: ['example.com', 'example.net'] }]

    expect(matchesHostPattern(value, hostsPatterns)).toBe(true)
  })

  it('should return true for a protocol-relative url on the pattern host', () => {
    const value = '//cdn.example.com/images/photo.png'

    expect(matchesHostPattern(value, patterns)).toBe(true)
  })

  it('should return false for a url on another host', () => {
    const value = 'https://example.org/images/photo.png'

    expect(matchesHostPattern(value, patterns)).toBe(false)
  })

  it('should return false for a pattern host named in the query', () => {
    const value = 'https://example.org/redirect?url=https://example.com/'

    expect(matchesHostPattern(value, patterns)).toBe(false)
  })

  it('should return false for a path with no host of its own', () => {
    const value = '/images/photo.png'

    expect(matchesHostPattern(value, patterns)).toBe(false)
  })

  it('should return true for a url on a path the pattern allows', () => {
    const value = 'https://example.com/emoji/smile.png'

    expect(matchesHostPattern(value, pathPatterns)).toBe(true)
  })

  it('should return false for a url on a path the pattern does not allow', () => {
    const value = 'https://example.com/images/photo.png'

    expect(matchesHostPattern(value, pathPatterns)).toBe(false)
  })

  it('should match every url alike with a global path regex', () => {
    const value = 'https://example.com/emoji/smile.png'
    const globalPatterns: Array<HostPattern> = [{ host: 'example.com', path: globalEmojiPathRegex }]

    expect(matchesHostPattern(value, globalPatterns)).toBe(true)
    expect(matchesHostPattern(value, globalPatterns)).toBe(true)
  })

  it('should return false for a value that does not parse', () => {
    const value = 'https://[example.com/'

    expect(matchesHostPattern(value, patterns)).toBe(false)
  })
})

describe('stripUrlIgnorableChars', () => {
  it('should strip C0 controls and spaces from both ends', () => {
    const value = '\x01 javascript:alert(1) \x1f'
    const expected = 'javascript:alert(1)'

    expect(stripUrlIgnorableChars(value)).toBe(expected)
  })

  it('should strip a tab or a newline inside the url', () => {
    const value = 'java\tscr\nipt:alert(1)'
    const expected = 'javascript:alert(1)'

    expect(stripUrlIgnorableChars(value)).toBe(expected)
  })

  it('should keep a space inside the url', () => {
    const value = 'java script:alert(1)'

    expect(stripUrlIgnorableChars(value)).toBe(value)
  })

  it('should keep a url with nothing to strip as written', () => {
    const value = 'https://example.com/feed'

    expect(stripUrlIgnorableChars(value)).toBe(value)
  })

  it('should strip a url holding a long run of inner spaces', () => {
    const value = `https://example.com/${' '.repeat(220000)}x`

    expect(stripUrlIgnorableChars(value)).toBe(value)
  })
})

const deadHrefs = [
  '',
  ' ',
  '#',
  ' # ',
  '\x01#',
  'javascript:void(0)',
  'JavaScript:void(0)',
  '\x01javascript:void(0)',
  'java\tscript:void(0)',
]
const liveHrefs = [
  '#top',
  'https://example.com/',
  '/feed',
  'java script:void(0)',
  '\u00a0', // A browser keeps an NBSP, so it is a relative path
]

describe('isDeadHref', () => {
  it.each(deadHrefs)('should return true for %p', (value) => {
    expect(isDeadHref(value)).toBe(true)
  })

  it.each(liveHrefs)('should return false for %p', (value) => {
    expect(isDeadHref(value)).toBe(false)
  })
})

describe('getSubdomain', () => {
  it('should read the label in front of a regex parent of a host of 200000 labels', () => {
    const value = `https://${'a.'.repeat(200000)}blogs.example.de/`

    const subdomain = getSubdomain(value, [blogsRegex])

    expect(subdomain?.length).toBe(399999)
  })

  it('should return the label in front of a domain written in Unicode', () => {
    expect(getSubdomain('https://shop.bücher.de/feed', 'bücher.de')).toBe('shop')
  })

  it('should return the label of a fully qualified host with a trailing dot', () => {
    expect(getSubdomain('https://alice.example.net./feed', 'example.net')).toBe('alice')
  })

  it('should return the label in front of the domain', () => {
    expect(getSubdomain('https://alice.example.net/e/episode', 'example.net')).toBe('alice')
  })

  it('should return every label in front of the domain', () => {
    expect(getSubdomain('https://a.b.example.com/', 'example.com')).toBe('a.b')
  })

  it('should return the lowercased label', () => {
    expect(getSubdomain('https://Alice.Example.com/', 'EXAMPLE.com')).toBe('alice')
  })

  it('should use the first domain in a list that matches', () => {
    const value = 'https://alice.blog.example.com/'
    const expected = 'alice.blog'

    expect(getSubdomain(value, ['example.com', 'blog.example.com'])).toBe(expected)
  })

  it('should accept a URL instance', () => {
    expect(getSubdomain(new URL('https://alice.example.net/'), 'example.net')).toBe('alice')
  })

  it('should lowercase the hostname of a URL with another scheme', () => {
    expect(getSubdomain('javascript://BLOG.EXAMPLE.JP/', 'example.jp')).toBe('blog')
  })

  it('should return undefined for the bare domain', () => {
    expect(getSubdomain('https://example.net/', 'example.net')).toBeUndefined()
  })

  it('should return undefined for another domain sharing a suffix', () => {
    expect(getSubdomain('https://myshop.example/', 'shop.example')).toBeUndefined()
  })

  it('should return undefined for invalid URLs', () => {
    expect(getSubdomain('not a url', 'example.net')).toBeUndefined()
  })

  it('should read a pattern with surrounding spaces or a trailing dot', () => {
    expect(getSubdomain('https://a.example.com/feed', ' example.com ')).toBe('a')
    expect(getSubdomain('https://a.example.com/feed', 'example.com.')).toBe('a')
  })

  it('should return the label in front of a domain matched by a pattern', () => {
    const value = 'https://alice.blogs.example.com.br/'
    const expected = 'alice'

    expect(getSubdomain(value, blogsRegex)).toBe(expected)
  })

  it('should return every label in front of a domain matched by a pattern', () => {
    const value = 'https://a.b.blogs.example.de/'
    const expected = 'a.b'

    expect(getSubdomain(value, blogsRegex)).toBe(expected)
  })

  it('should return the label in front of the longest domain a pattern matches', () => {
    const value = 'https://alice.blog.example.com/'
    const expected = 'alice'

    expect(getSubdomain(value, optionalBlogRegex)).toBe(expected)
  })

  it('should return www in front of a domain matched by a pattern', () => {
    const value = 'https://www.blogs.example.de/'
    const expected = 'www'

    expect(getSubdomain(value, blogsRegex)).toBe(expected)
  })

  it('should return the lowercased label in front of a domain matched by a pattern', () => {
    const value = 'javascript://Alice.BLOGS.EXAMPLE.DE/'
    const expected = 'alice'

    expect(getSubdomain(value, blogsRegex)).toBe(expected)
  })

  it('should use the first string in a list with patterns that matches', () => {
    const value = 'https://alice.blog.example.com/'
    const expected = 'alice.blog'

    expect(getSubdomain(value, ['example.com', blogExampleRegex])).toBe(expected)
  })

  it('should use the first pattern in a list with strings that matches', () => {
    const value = 'https://alice.blog.example.com/'
    const expected = 'alice'

    expect(getSubdomain(value, [blogExampleRegex, 'example.com'])).toBe(expected)
  })

  it('should skip a string that does not match for a later pattern', () => {
    const value = 'https://alice.blogs.example.de/'
    const expected = 'alice'

    expect(getSubdomain(value, ['example.com', blogsRegex])).toBe(expected)
  })

  it('should skip a pattern that does not match for a later string', () => {
    const value = 'https://alice.blog.example.com/'
    const expected = 'alice.blog'

    expect(getSubdomain(value, [blogsRegex, 'example.com'])).toBe(expected)
  })

  it('should read a string after a pattern case-insensitively', () => {
    const value = 'https://alice.example.com/'
    const expected = 'alice'

    expect(getSubdomain(value, [blogsRegex, 'EXAMPLE.com'])).toBe(expected)
  })

  it('should return undefined for the bare domain matched by a pattern', () => {
    const value = 'https://blogs.example.com.br/'

    expect(getSubdomain(value, blogsRegex)).toBeUndefined()
  })

  it('should return undefined for a pattern matching part of a label', () => {
    const value = 'https://myblogs.example.de/'

    expect(getSubdomain(value, blogsRegex)).toBeUndefined()
  })

  it('should return undefined for invalid URLs with a pattern', () => {
    expect(getSubdomain('not a url', blogsRegex)).toBeUndefined()
  })

  it('should read a global pattern on every call', () => {
    const value = 'https://alice.blogs.example.de/'
    const expected = 'alice'
    const globalRegex = /^blogs\.example\.de$/g

    expect(getSubdomain(value, globalRegex)).toBe(expected)
    expect(getSubdomain(value, globalRegex)).toBe(expected)
  })

  it('should read a cached pattern as a fresh one', () => {
    const value = 'https://alice.example.net/feed'
    const expected = 'alice'

    expect(getSubdomain(value, 'Example.net')).toBe(expected)
    expect(getSubdomain(value, 'Example.net')).toBe(expected)
  })

  it('should read a cached pattern written in Unicode', () => {
    const value = 'https://news.bücher.de/feed'
    const expected = 'news'

    expect(getSubdomain(value, 'bücher.de')).toBe(expected)
    expect(getSubdomain(value, 'bücher.de')).toBe(expected)
  })

  it('should read an uppercase pattern with a trailing dot', () => {
    const value = 'https://alice.example.com/feed'
    const expected = 'alice'

    expect(getSubdomain(value, 'EXAMPLE.COM.')).toBe(expected)
  })
})

describe('decodePathSegment', () => {
  it('should decode a percent-encoded segment', () => {
    expect(decodePathSegment('caf%C3%A9')).toBe('café')
  })

  it('should decode an encoded slash', () => {
    expect(decodePathSegment('a%2Fb')).toBe('a/b')
  })

  it('should return a plain segment unchanged', () => {
    expect(decodePathSegment('photography')).toBe('photography')
  })

  it('should return undefined for a malformed escape', () => {
    expect(decodePathSegment('100%')).toBeUndefined()
    expect(decodePathSegment('%E0%A4%A')).toBeUndefined()
  })

  it('should return undefined for undefined', () => {
    expect(decodePathSegment(undefined)).toBeUndefined()
  })
})

describe('decodeFormPart', () => {
  it('should read a plus sign as a space', () => {
    const value = 'caf%C3%A9+au+lait'
    const expected = 'café au lait'

    expect(decodeFormPart(value)).toBe(expected)
  })

  it('should read an escaped plus sign as a plus sign', () => {
    const value = 'c%2B%2B'
    const expected = 'c++'

    expect(decodeFormPart(value)).toBe(expected)
  })

  it('should keep an escape that is no UTF-8', () => {
    const value = 'caf%E9+cr%C3%A8me'
    const expected = 'caf%E9 crème'

    expect(decodeFormPart(value)).toBe(expected)
  })

  it('should keep a percent sign without two hex digits', () => {
    const value = '100%+off'
    const expected = '100% off'

    expect(decodeFormPart(value)).toBe(expected)
  })

  it('should return an empty string unchanged', () => {
    const value = ''

    expect(decodeFormPart(value)).toBe(value)
  })
})

describe('decodePercent', () => {
  it('should decode a percent-encoded url', () => {
    const value = 'https%3A%2F%2Fexample.com%2Fcaf%C3%A9%3Fq%3D1'
    const expected = 'https://example.com/café?q=1'

    expect(decodePercent(value)).toBe(expected)
  })

  it('should keep a percent sign without two hex digits', () => {
    const value = 'https://www.example.com/store/search.php?s=ultimate%ears'

    expect(decodePercent(value)).toBe(value)
  })

  it('should keep the bytes of a Windows-1251 path', () => {
    const value = 'http%3A%2F%2Fru.example.org%2Fwiki%2F%C0%EC%E2%F0%EE%F1%E8%E9'
    const expected = 'http://ru.example.org/wiki/%C0%EC%E2%F0%EE%F1%E8%E9'

    expect(decodePercent(value)).toBe(expected)
  })

  it('should decode the valid sequences around an invalid one', () => {
    const value = 'caf%C3%A9%2F%E0%A4%2Fna%C3%AFve'
    const expected = 'café/%E0%A4/naïve'

    expect(decodePercent(value)).toBe(expected)
  })

  it('should decode a four-byte sequence beside a byte no sequence starts with', () => {
    expect(decodePercent('%F0%9F%98%80%FF')).toBe('😀%FF')
  })

  it('should keep a sequence cut short at the end', () => {
    expect(decodePercent('https://example.com/%E2%80')).toBe('https://example.com/%E2%80')
  })

  it('should keep an overlong encoding and a surrogate', () => {
    expect(decodePercent('%C0%AF')).toBe('%C0%AF')
    expect(decodePercent('%ED%A0%80')).toBe('%ED%A0%80')
  })

  it('should decode an escaped percent sign once', () => {
    expect(decodePercent('100%25off')).toBe('100%off')
  })

  it('should keep a plus sign', () => {
    expect(decodePercent('a+b%20c')).toBe('a+b c')
  })

  it('should return a value without escapes unchanged', () => {
    expect(decodePercent('photography')).toBe('photography')
  })
})

describe('getSequenceLength', () => {
  it('should return 1 for an ASCII byte', () => {
    expect(getSequenceLength(0x41)).toBe(1)
  })

  it('should return 2 for a lead byte of a two-byte sequence', () => {
    expect(getSequenceLength(0xc3)).toBe(2)
  })

  it('should return 3 for a lead byte of a three-byte sequence', () => {
    expect(getSequenceLength(0xe0)).toBe(3)
  })

  it('should return 4 for a lead byte of a four-byte sequence', () => {
    expect(getSequenceLength(0xf0)).toBe(4)
  })

  it('should return 0 for a continuation byte', () => {
    expect(getSequenceLength(0x80)).toBe(0)
  })

  it('should return 0 for a lead byte only an overlong encoding starts with', () => {
    expect(getSequenceLength(0xc0)).toBe(0)
  })

  it('should return 0 for a lead byte past U+10FFFF', () => {
    expect(getSequenceLength(0xf5)).toBe(0)
  })
})

describe('toPercentEscape', () => {
  it('should escape a character in uppercase hex', () => {
    expect(toPercentEscape('*')).toBe('%2A')
  })

  it('should pad a character below U+0010 to two digits', () => {
    expect(toPercentEscape('\t')).toBe('%09')
  })

  it('should escape a byte of a binary string', () => {
    expect(toPercentEscape('\xe9')).toBe('%E9')
  })
})

describe('decodePath', () => {
  it('should decode each segment of a path', () => {
    const value = '/user/%40alice/caf%C3%A9'
    const expected = '/user/@alice/café'

    expect(decodePath(value)).toBe(expected)
  })

  it('should keep an encoded slash inside its segment', () => {
    const value = '/tag/a%2Fb'

    expect(decodePath(value)).toBe(value)
  })

  it('should keep an encoded percent sign apart from an encoded slash', () => {
    const value = '/tag/a%252Fb'

    expect(decodePath(value)).toBe(value)
  })

  it('should write the percent sign of a malformed escape as %25', () => {
    const value = '/tag/%E0%A4/100%off'
    const expected = '/tag/%25E0%25A4/100%25off'

    expect(decodePath(value)).toBe(expected)
  })

  it('should return a path without escapes unchanged', () => {
    const value = '/blog/feed/'

    expect(decodePath(value)).toBe(value)
  })
})

describe('decodeBase64Binary', () => {
  it('should decode base64 into a binary string', () => {
    const value = 'aGVsbG8='
    const expected = 'hello'

    expect(decodeBase64Binary(value)).toBe(expected)
  })

  it('should decode unpadded base64', () => {
    const value = 'aGVsbG8'
    const expected = 'hello'

    expect(decodeBase64Binary(value)).toBe(expected)
  })

  it('should return undefined for invalid base64', () => {
    expect(decodeBase64Binary('!!!')).toBeUndefined()
  })
})

describe('isUtf8Binary', () => {
  it('should accept an ASCII binary string', () => {
    const value = 'https://example.com/feed'

    expect(isUtf8Binary(value)).toBe(true)
  })

  it('should accept a multi-byte UTF-8 sequence', () => {
    const value = '\xc4\xa9\xc5\xbe'

    expect(isUtf8Binary(value)).toBe(true)
  })

  it('should refuse a byte that starts no UTF-8 sequence', () => {
    const value = 'https://example.com/feed\xfb'

    expect(isUtf8Binary(value)).toBe(false)
  })

  it('should refuse a truncated UTF-8 sequence', () => {
    const value = 'https://example.com/\xe3\x82'

    expect(isUtf8Binary(value)).toBe(false)
  })
})

describe('decodeBase64', () => {
  it('should decode base64 into a UTF-8 string', () => {
    const value = 'xKnFvsO4'
    const expected = 'ĩžø'

    expect(decodeBase64(value)).toBe(expected)
  })

  it('should decode ASCII content', () => {
    const value = 'aHR0cHM6Ly9leGFtcGxlLmNvbQ=='
    const expected = 'https://example.com'

    expect(decodeBase64(value)).toBe(expected)
  })

  it('should keep a byte that is not UTF-8 as a percent escape', () => {
    const value = 'Y2Fm6Q=='
    const expected = 'caf%E9'

    expect(decodeBase64(value)).toBe(expected)
  })

  it('should drop a space left in the value', () => {
    const value = 'aHR0cHM6Ly93d3cuZXhhbXBsZS5vcmcvcnNz '
    const expected = 'https://www.example.org/rss'

    expect(decodeBase64(value)).toBe(expected)
  })

  it('should return undefined for invalid base64', () => {
    expect(decodeBase64('!!!')).toBeUndefined()
  })
})

describe('decodeBase64Url', () => {
  it('should decode base64url with url-safe characters', () => {
    const value = 'Pz8-Pw'
    const expected = '??>?'

    expect(decodeBase64Url(value)).toBe(expected)
  })

  it('should decode underscores as slashes', () => {
    const value = 'aHR0cHM6Ly9leGFtcGxlLmNvbS9hL2I_cT0x'
    const expected = 'https://example.com/a/b?q=1'

    expect(decodeBase64Url(value)).toBe(expected)
  })

  it('should return undefined for invalid input', () => {
    expect(decodeBase64Url('!!!')).toBeUndefined()
  })
})

describe('decodeBase64UrlBinary', () => {
  it('should decode base64url into a binary string', () => {
    const value = '_w'
    const expected = '\xff'

    expect(decodeBase64UrlBinary(value)).toBe(expected)
  })
})

describe('encodePathSegment', () => {
  it('should escape the characters that would open a segment, a query or a fragment', () => {
    const value = '123/../x?autoplay=1#t'
    const expected = '123%2F..%2Fx%3Fautoplay=1%23t'

    expect(encodePathSegment(value)).toBe(expected)
  })

  it('should escape whitespace', () => {
    const value = 'off\tnow later'
    const expected = 'off%09now%20later'

    expect(encodePathSegment(value)).toBe(expected)
  })

  it('should escape a backslash, which a url parser reads as a slash', () => {
    const value = '..\\..\\x'
    const expected = '..%5C..%5Cx'

    expect(encodePathSegment(value)).toBe(expected)
  })

  it('should leave the characters a path segment may hold as written', () => {
    const value = '35408001@N04:urn=a&b'

    expect(encodePathSegment(value)).toBe(value)
  })

  it('should leave an already percent-encoded value as written', () => {
    const value = 'caf%C3%A9'

    expect(encodePathSegment(value)).toBe(value)
  })

  it('should leave a non-ASCII value as written', () => {
    const value = 'ニュース'

    expect(encodePathSegment(value)).toBe(value)
  })

  it('should leave a whole value of two dots as written', () => {
    expect(encodePathSegment('..')).toBe('..')
  })

  it('should leave a whole value of one dot as written', () => {
    expect(encodePathSegment('.')).toBe('.')
  })
})

describe('getQueryParam', () => {
  it('should read the first name past a second opening question mark', () => {
    const value = new URL('https://example.com/page??utm_source=feed')

    expect(getQueryParam(value, 'utm_source')).toBe('feed')
  })

  it('should read a parameter by its name', () => {
    const value = 'v=dQw4w9WgXcQ'

    expect(getQueryParam(value, 'v')).toBe('dQw4w9WgXcQ')
  })

  it('should read a parameter named in another case', () => {
    const value = 'V=dQw4w9WgXcQ'

    expect(getQueryParam(value, 'v')).toBe('dQw4w9WgXcQ')
  })

  it('should read a camel-case name written in lowercase', () => {
    const value = 'videoid=6331'

    expect(getQueryParam(value, 'videoId')).toBe('6331')
  })

  it('should return the value as written', () => {
    const value = 'ID=AbC'

    expect(getQueryParam(value, 'id')).toBe('AbC')
  })

  it('should take the first of a parameter repeated across cases', () => {
    const value = 'ID=10&id=90'

    expect(getQueryParam(value, 'id')).toBe('10')
  })

  it('should read the query of a url', () => {
    const value = new URL('https://example.com/watch?v=dQw4w9WgXcQ#t=30')

    expect(getQueryParam(value, 'v')).toBe('dQw4w9WgXcQ')
  })

  it('should read bare query text', () => {
    expect(getQueryParam('v=dQw4w9WgXcQ&t=30', 't')).toBe('30')
  })

  it('should read bare query text opening with a question mark', () => {
    expect(getQueryParam('?v=dQw4w9WgXcQ', 'v')).toBe('dQw4w9WgXcQ')
  })

  it('should read a string as query text, not as a url', () => {
    expect(getQueryParam('https://example.com/watch?v=dQw4w9WgXcQ', 'v')).toBeUndefined()
  })

  it('should trim whitespace around a value', () => {
    const value = 'v=%20dQw4w9WgXcQ%0A'

    expect(getQueryParam(value, 'v')).toBe('dQw4w9WgXcQ')
  })

  it('should read a valueless parameter as missing', () => {
    const value = 'live'

    expect(getQueryParam(value, 'live')).toBeUndefined()
  })

  it('should read a whitespace-only value as missing', () => {
    const value = 'v=%20'

    expect(getQueryParam(value, 'v')).toBeUndefined()
  })

  it('should skip an empty value for the next one of the same name', () => {
    const value = 't=&t=30'

    expect(getQueryParam(value, 't')).toBe('30')
  })

  it('should return undefined for a missing parameter', () => {
    const value = 'v=dQw4w9WgXcQ'

    expect(getQueryParam(value, 'list')).toBeUndefined()
  })

  it('should return undefined for an undefined source', () => {
    expect(getQueryParam(undefined, 'v')).toBeUndefined()
  })

  it('should read the first value as written with decodeValues off', () => {
    const value = new URL('https://example.com/redirect?url=a%2Bb+c&url=d')

    expect(getQueryParam(value, 'url', { decodeValues: false })).toBe('a%2Bb+c')
  })

  it('should return an empty first value with preserveEmptyValues on', () => {
    const value = new URL('https://example.com/watch?live&live=1')

    expect(getQueryParam(value, 'live', { preserveEmptyValues: true })).toBe('')
  })
})

const rawQueryCases: Array<[string, Array<string>]> = [
  [
    'https://example.com/redirect?url=https%3A%2F%2Fexample.org%2Fa%2Bb',
    ['https%3A%2F%2Fexample.org%2Fa%2Bb'],
  ],
  [
    'https://example.com/redirect?url=https://example.org/search?q=a+b',
    ['https://example.org/search?q=a+b'],
  ],
  [
    'https://example.com/redirect?url=https%3A%2F%2Fexample.org%2F%3Fa%3D1%26b%3D2',
    ['https%3A%2F%2Fexample.org%2F%3Fa%3D1%26b%3D2'],
  ],
  [
    'https://example.com/redirect?url=https://example.org/path?id=1',
    ['https://example.org/path?id=1'],
  ],
  ['https://example.com/redirect?url=https://example.org/100%2', ['https://example.org/100%2']],
]

describe('getQueryParamValues', () => {
  it('should read every value of a parameter in any case, in query order', () => {
    const value = 'q=rust&Q=wasm&limit=10'

    expect(getQueryParamValues(value, 'q')).toEqual(['rust', 'wasm'])
  })

  it('should read a bracketed name', () => {
    const value = 'list[]=a&LIST[]=b&other=c'

    expect(getQueryParamValues(value, 'list[]')).toEqual(['a', 'b'])
  })

  it('should read the query of a url', () => {
    const value = new URL('https://example.com/search?q=rust&q=wasm')

    expect(getQueryParamValues(value, 'q')).toEqual(['rust', 'wasm'])
  })

  it('should read bare query text', () => {
    expect(getQueryParamValues('q=rust&q=wasm', 'q')).toEqual(['rust', 'wasm'])
  })

  it('should decode a UTF-8 escape', () => {
    const value = new URL('https://example.com/search?q=caf%C3%A9')
    const expected = ['café']

    expect(getQueryParamValues(value, 'q')).toEqual(expected)
  })

  it('should keep a byte of a legacy charset as written', () => {
    const value = new URL('https://example.com/search?q=caf%E9')
    const expected = ['caf%E9']

    expect(getQueryParamValues(value, 'q')).toEqual(expected)
  })

  it('should keep an escape cut short as written', () => {
    const value = new URL('https://example.com/search?q=%E0%A4%A8%E0%A4')
    const expected = ['न%E0%A4']

    expect(getQueryParamValues(value, 'q')).toEqual(expected)
  })

  it('should read a plus as a space in a value of a legacy charset', () => {
    const value = new URL('https://example.com/search?q=cr%E8me+br%FBl%E9e')
    const expected = ['cr%E8me br%FBl%E9e']

    expect(getQueryParamValues(value, 'q')).toEqual(expected)
  })

  it('should keep a byte of a legacy charset as written in bare query text', () => {
    const value = 'q=caf%E9'
    const expected = ['caf%E9']

    expect(getQueryParamValues(value, 'q')).toEqual(expected)
  })

  it('should trim each value and leave out an empty one', () => {
    const value = 'q=%20rust&q=&q=wasm%20'

    expect(getQueryParamValues(value, 'q')).toEqual(['rust', 'wasm'])
  })

  it('should return an empty array for a missing parameter', () => {
    const value = 'limit=10'

    expect(getQueryParamValues(value, 'q')).toHaveLength(0)
  })

  it('should return an empty array for an undefined source', () => {
    expect(getQueryParamValues(undefined, 'q')).toHaveLength(0)
  })

  it.each(rawQueryCases)('should read %s as written with decodeValues off', (url, expected) => {
    expect(getQueryParamValues(new URL(url), 'url', { decodeValues: false })).toEqual(expected)
  })

  it('should match the name in any case with decodeValues off', () => {
    const value = new URL('https://example.com/redirect?URL=a%2Bb&url=c+d')

    expect(getQueryParamValues(value, 'url', { decodeValues: false })).toEqual(['a%2Bb', 'c+d'])
  })

  it('should match a percent-encoded name with decodeValues off', () => {
    const value = new URL('https://example.com/redirect?%75rl=a%2Bb')

    expect(getQueryParamValues(value, 'url', { decodeValues: false })).toEqual(['a%2Bb'])
  })

  it('should trim each value and leave out an empty one with decodeValues off', () => {
    expect(getQueryParamValues('url= a%2Bb &url=&url', 'url', { decodeValues: false })).toEqual([
      'a%2Bb',
    ])
  })

  it('should read bare query text with a leading ? as written with decodeValues off', () => {
    expect(getQueryParamValues('?url=a%2Bb+c', 'url', { decodeValues: false })).toEqual(['a%2Bb+c'])
  })

  it('should return an empty array for an undefined source with decodeValues off', () => {
    expect(getQueryParamValues(undefined, 'url', { decodeValues: false })).toHaveLength(0)
  })

  it('should keep whitespace around a value with trimValues off', () => {
    const value = new URL('https://example.com/search?q=%20rust%20')

    expect(getQueryParamValues(value, 'q', { trimValues: false })).toEqual([' rust '])
  })

  it('should keep an empty value with preserveEmptyValues on', () => {
    const value = new URL('https://example.com/search?q=&q=rust')

    expect(getQueryParamValues(value, 'q', { preserveEmptyValues: true })).toEqual(['', 'rust'])
  })

  it('should read a valueless flag as an empty value with preserveEmptyValues on', () => {
    const value = new URL('https://example.com/watch?live')

    expect(getQueryParamValues(value, 'live', { preserveEmptyValues: true })).toEqual([''])
  })

  it('should keep a value emptied by trimming with preserveEmptyValues on', () => {
    const value = new URL('https://example.com/search?a=%20')

    expect(getQueryParamValues(value, 'a', { preserveEmptyValues: true })).toEqual([''])
  })

  it('should keep a whitespace value untrimmed with preserveEmptyValues on and trimValues off', () => {
    const value = new URL('https://example.com/search?a=%20')
    const options: ParamOptions = { preserveEmptyValues: true, trimValues: false }

    expect(getQueryParamValues(value, 'a', options)).toEqual([' '])
  })

  it('should read a value as written and untrimmed with decodeValues and trimValues off', () => {
    const options: ParamOptions = { decodeValues: false, trimValues: false }

    expect(getQueryParamValues('q= a%2Bb+c ', 'q', options)).toEqual([' a%2Bb+c '])
  })

  it('should read a valueless flag as an empty value with decodeValues off and preserveEmptyValues on', () => {
    const value = new URL('https://example.com/watch?live&t=30')
    const options: ParamOptions = { decodeValues: false, preserveEmptyValues: true }

    expect(getQueryParamValues(value, 'live', options)).toEqual([''])
  })
})

describe('getQueryParams', () => {
  it('should read the first value of each name, keyed by the names passed', () => {
    const value = new URL('https://example.com/watch?t=30&list=a&list=b')
    const expected = {
      t: '30',
      list: 'a',
    }

    expect(getQueryParams(value, ['t', 'list'])).toEqual(expected)
  })

  it('should key a name matched in another case by the name passed', () => {
    const value = 'START=90'
    const expected = { start: '90' }

    expect(getQueryParams(value, ['start'])).toEqual(expected)
  })

  it('should read bare query text', () => {
    const value = 'v=dQw4w9WgXcQ&t=30'
    const expected = { t: '30' }

    expect(getQueryParams(value, ['t'])).toEqual(expected)
  })

  it('should keep a __proto__ name as an own key', () => {
    const value = '__proto__=30'
    const expected: Array<[string, string]> = [['__proto__', '30']]
    const params = getQueryParams(value, ['__proto__'])

    expect(Object.entries(params)).toEqual(expected)
  })

  it('should trim each value', () => {
    const value = 't=%2030%20'
    const expected = { t: '30' }

    expect(getQueryParams(value, ['t'])).toEqual(expected)
  })

  it('should leave out an empty value', () => {
    const value = 'live&t=30'
    const expected = {
      t: '30',
    }

    expect(getQueryParams(value, ['live', 't'])).toEqual(expected)
  })

  it('should leave out a missing name', () => {
    const value = 't=30'
    const expected = { t: '30' }

    expect(getQueryParams(value, ['t', 'list'])).toEqual(expected)
  })

  it('should return an empty record for no names', () => {
    const value = 't=30'

    expect(getQueryParams(value, [])).toEqual({})
  })

  it('should return an empty record for an undefined source', () => {
    expect(getQueryParams(undefined, ['t'])).toEqual({})
  })

  it('should read each value as written with decodeValues off', () => {
    const value = new URL('https://example.com/redirect?url=a%2Bb&ref=c+d')
    const expected: Record<string, string> = { url: 'a%2Bb', ref: 'c+d' }

    expect(getQueryParams(value, ['url', 'ref'], { decodeValues: false })).toEqual(expected)
  })

  it('should map a name with an empty value to an empty string with preserveEmptyValues on', () => {
    const value = new URL('https://example.com/watch?live&t=30')
    const expected: Record<string, string> = { live: '', t: '30' }

    expect(getQueryParams(value, ['live', 't'], { preserveEmptyValues: true })).toEqual(expected)
  })
})

describe('getFragmentParam', () => {
  it('should read past a question mark opening the fragment without decoding values', () => {
    const value = new URL('https://example.com/watch#?t=30')

    expect(getFragmentParam(value, 't', { decodeValues: false })).toBe('30')
  })

  it('should read the fragment of a url', () => {
    const value = new URL('https://example.com/watch?t=10#t=30')

    expect(getFragmentParam(value, 't')).toBe('30')
  })

  it('should read bare fragment text opening with a hash', () => {
    expect(getFragmentParam('#t=30&x=1', 'x')).toBe('1')
  })

  it('should read bare fragment text without a hash', () => {
    expect(getFragmentParam('t=30&x=1', 't')).toBe('30')
  })

  it('should read a parameter named in another case', () => {
    expect(getFragmentParam('#T=30', 't')).toBe('30')
  })

  it('should trim whitespace around a value', () => {
    expect(getFragmentParam('#t=%2030%20', 't')).toBe('30')
  })

  it('should read a valueless parameter as missing', () => {
    expect(getFragmentParam('#autoplay', 'autoplay')).toBeUndefined()
  })

  it('should return undefined for a url without a fragment', () => {
    const value = new URL('https://example.com/watch?t=30')

    expect(getFragmentParam(value, 't')).toBeUndefined()
  })

  it('should return undefined for an undefined source', () => {
    expect(getFragmentParam(undefined, 't')).toBeUndefined()
  })

  it('should read the first value as written with decodeValues off', () => {
    expect(getFragmentParam('#url=a%2Bb+c&url=d', 'url', { decodeValues: false })).toBe('a%2Bb+c')
  })

  it('should return an empty first value with preserveEmptyValues on', () => {
    const options: ParamOptions = { preserveEmptyValues: true }

    expect(getFragmentParam('#autoplay&autoplay=1', 'autoplay', options)).toBe('')
  })
})

const rawFragmentCases: Array<[string, Array<string>]> = [
  [
    'https://example.com/redirect#url=https%3A%2F%2Fexample.org%2Fa%2Bb',
    ['https%3A%2F%2Fexample.org%2Fa%2Bb'],
  ],
  [
    'https://example.com/redirect#url=https://example.org/search?q=a+b',
    ['https://example.org/search?q=a+b'],
  ],
  [
    'https://example.com/redirect#url=https%3A%2F%2Fexample.org%2F%3Fa%3D1%26b%3D2',
    ['https%3A%2F%2Fexample.org%2F%3Fa%3D1%26b%3D2'],
  ],
  [
    'https://example.com/redirect#url=https://example.org/path?id=1',
    ['https://example.org/path?id=1'],
  ],
  ['https://example.com/redirect#url=https://example.org/100%2', ['https://example.org/100%2']],
]

describe('getFragmentParamValues', () => {
  it('should read every value of a parameter in any case, in fragment order', () => {
    expect(getFragmentParamValues('#t=30&T=60&x=1', 't')).toEqual(['30', '60'])
  })

  it('should read the fragment of a url', () => {
    const value = new URL('https://example.com/watch#t=30&t=60')

    expect(getFragmentParamValues(value, 't')).toEqual(['30', '60'])
  })

  it('should keep a byte of a legacy charset as written', () => {
    const value = new URL('https://example.com/search#q=caf%E9')
    const expected = ['caf%E9']

    expect(getFragmentParamValues(value, 'q')).toEqual(expected)
  })

  it('should keep a byte of a legacy charset as written in bare fragment text', () => {
    const value = '#q=caf%E9'
    const expected = ['caf%E9']

    expect(getFragmentParamValues(value, 'q')).toEqual(expected)
  })

  it('should return an empty array for an undefined source', () => {
    expect(getFragmentParamValues(undefined, 't')).toHaveLength(0)
  })

  it.each(rawFragmentCases)('should read %s as written with decodeValues off', (url, expected) => {
    expect(getFragmentParamValues(new URL(url), 'url', { decodeValues: false })).toEqual(expected)
  })

  it('should match the name in any case with decodeValues off', () => {
    const value = new URL('https://example.com/redirect#URL=a%2Bb&url=c+d')

    expect(getFragmentParamValues(value, 'url', { decodeValues: false })).toEqual(['a%2Bb', 'c+d'])
  })

  it('should trim each value and leave out an empty one with decodeValues off', () => {
    expect(getFragmentParamValues('#url= a%2Bb &url=', 'url', { decodeValues: false })).toEqual([
      'a%2Bb',
    ])
  })

  it('should return an empty array for a url without a fragment with decodeValues off', () => {
    const value = new URL('https://example.com/redirect?url=a%2Bb')

    expect(getFragmentParamValues(value, 'url', { decodeValues: false })).toHaveLength(0)
  })

  it('should keep whitespace around a value with trimValues off', () => {
    expect(getFragmentParamValues('#t=%2030%20', 't', { trimValues: false })).toEqual([' 30 '])
  })

  it('should keep an empty value with preserveEmptyValues on', () => {
    expect(getFragmentParamValues('#t=&t=30', 't', { preserveEmptyValues: true })).toEqual([
      '',
      '30',
    ])
  })

  it('should read a valueless flag as an empty value with preserveEmptyValues on', () => {
    const value = new URL('https://example.com/watch#autoplay')

    expect(getFragmentParamValues(value, 'autoplay', { preserveEmptyValues: true })).toEqual([''])
  })

  it('should keep a whitespace value untrimmed with preserveEmptyValues on and trimValues off', () => {
    const options: ParamOptions = { preserveEmptyValues: true, trimValues: false }

    expect(getFragmentParamValues('#a=%20', 'a', options)).toEqual([' '])
  })

  it('should read a value as written and untrimmed with decodeValues and trimValues off', () => {
    const options: ParamOptions = { decodeValues: false, trimValues: false }

    expect(getFragmentParamValues('#t= a%2Bb ', 't', options)).toEqual([' a%2Bb '])
  })
})

describe('getFragmentParams', () => {
  it('should read the first value of each name, keyed by the names passed', () => {
    const value = new URL('https://example.com/watch#T=30&x=1&x=2')
    const expected = {
      t: '30',
      x: '1',
    }

    expect(getFragmentParams(value, ['t', 'x'])).toEqual(expected)
  })

  it('should read bare fragment text', () => {
    const value = '#t=30&x=1'
    const expected = { t: '30' }

    expect(getFragmentParams(value, ['t'])).toEqual(expected)
  })

  it('should leave out an empty value', () => {
    const value = '#autoplay&t=30'
    const expected = {
      t: '30',
    }

    expect(getFragmentParams(value, ['autoplay', 't'])).toEqual(expected)
  })

  it('should return an empty record for an undefined source', () => {
    expect(getFragmentParams(undefined, ['t'])).toEqual({})
  })

  it('should read each value as written with decodeValues off', () => {
    const value = new URL('https://example.com/redirect#url=a%2Bb&ref=c+d')
    const expected: Record<string, string> = { url: 'a%2Bb', ref: 'c+d' }

    expect(getFragmentParams(value, ['url', 'ref'], { decodeValues: false })).toEqual(expected)
  })

  it('should map a name with an empty value to an empty string with preserveEmptyValues on', () => {
    const value = new URL('https://example.com/watch#autoplay&t=30')
    const expected: Record<string, string> = { autoplay: '', t: '30' }

    expect(getFragmentParams(value, ['autoplay', 't'], { preserveEmptyValues: true })).toEqual(
      expected,
    )
  })
})

describe('composeQuery', () => {
  it('should prefix a single parameter with a question mark', () => {
    const value = { start: '90' }
    const expected = '?start=90'

    expect(composeQuery(value)).toBe(expected)
  })

  it('should write a number value as its digits', () => {
    const value = {
      width: 640,
      height: 360,
    }
    const expected = '?width=640&height=360'

    expect(composeQuery(value)).toBe(expected)
  })

  it('should join several parameters in the order given', () => {
    const value = {
      start: '90',
      list: 'PLabc',
      index: '4',
    }
    const expected = '?start=90&list=PLabc&index=4'

    expect(composeQuery(value)).toBe(expected)
  })

  it('should write a name valued true as a bare flag', () => {
    const value = {
      'BazaR/rss': true,
      id: '3',
    } as const
    const expected = '?BazaR/rss&id=3'

    expect(composeQuery(value)).toBe(expected)
  })

  it('should keep a slash, an at sign and a non-ASCII character as written', () => {
    const value = {
      clipt: 'a/b',
      user_id: '17367418@N03',
      title: 'zürich',
    }
    const expected = '?clipt=a/b&user_id=17367418@N03&title=zürich'

    expect(composeQuery(value)).toBe(expected)
  })

  it('should escape a percent sign in a value, so a decoded escape is not decoded twice', () => {
    const value = { media_url: 'https://example.com/a%2Cb.mp3' }
    const expected = '?media_url=https://example.com/a%252Cb.mp3'

    expect(composeQuery(value)).toBe(expected)
  })

  it('should escape a plus sign in a value, so it is not read back as a space', () => {
    const value = { tags: 'c++' }
    const expected = '?tags=c%2B%2B'

    expect(composeQuery(value)).toBe(expected)
  })

  it('should escape an ampersand, a hash and whitespace in a value', () => {
    const value = { vid: 'a&b=1#c d\te' }
    const expected = '?vid=a%26b=1%23c%20d%09e'

    expect(composeQuery(value)).toBe(expected)
  })

  it('should escape an ampersand, a hash, a percent sign, a plus sign and whitespace in a name', () => {
    const value = { 'a&b#c d%e+f': '1' }
    const expected = '?a%26b%23c%20d%25e%2Bf=1'

    expect(composeQuery(value)).toBe(expected)
  })

  it('should escape an equals sign in a name and keep one in a value', () => {
    const value = { 'a=b': 'c=d' }
    const expected = '?a%3Db=c=d'

    expect(composeQuery(value)).toBe(expected)
  })

  it('should escape an equals sign in a name valued true', () => {
    const value = { 'a=b': true } as const
    const expected = '?a%3Db'

    expect(composeQuery(value)).toBe(expected)
  })

  it('should escape a question mark that opens the first name', () => {
    const value = {
      '?page': '2',
      '?size': '20',
    }
    const expected = '?%3Fpage=2&?size=20'

    expect(composeQuery(value)).toBe(expected)
  })

  it('should leave out a parameter whose value is empty', () => {
    const value = {
      start: '90',
      theme: '',
    }
    const expected = '?start=90'

    expect(composeQuery(value)).toBe(expected)
  })

  it('should keep a zero value', () => {
    const value = { start: 0 }
    const expected = '?start=0'

    expect(composeQuery(value)).toBe(expected)
  })

  it('should return an empty string when every value is empty', () => {
    const value = { theme: '' }

    expect(composeQuery(value)).toBe('')
  })

  it('should return an empty string for an empty record', () => {
    expect(composeQuery({})).toBe('')
  })

  it('should return an empty string when nothing is passed', () => {
    expect(composeQuery()).toBe('')
  })
})

describe('resolveFeedScheme', () => {
  it('should convert feed:// to https://', () => {
    const value = 'feed://example.com/rss.xml'
    const expected = 'https://example.com/rss.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should convert rss:// to https://', () => {
    const value = 'rss://example.com/feed.xml'
    const expected = 'https://example.com/feed.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should convert pcast:// to https://', () => {
    const value = 'pcast://example.com/podcast.xml'
    const expected = 'https://example.com/podcast.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should convert itpc:// to https://', () => {
    const value = 'itpc://example.com/podcast.xml'
    const expected = 'https://example.com/podcast.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should convert podcast:// to https://', () => {
    const value = 'podcast://example.com/feed.xml'
    const expected = 'https://example.com/feed.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should unwrap feed:https:// to https://', () => {
    const value = 'feed:https://example.com/rss.xml'
    const expected = 'https://example.com/rss.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should unwrap feed:http:// to http://', () => {
    const value = 'feed:http://example.com/rss.xml'
    const expected = 'http://example.com/rss.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should unwrap rss:https:// to https://', () => {
    const value = 'rss:https://example.com/feed.xml'
    const expected = 'https://example.com/feed.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should unwrap pcast:https:// to https://', () => {
    const value = 'pcast:https://example.com/podcast.xml'
    const expected = 'https://example.com/podcast.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should unwrap itpc:http:// to http://', () => {
    const value = 'itpc:http://example.com/podcast.xml'
    const expected = 'http://example.com/podcast.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should unwrap podcast:https:// to https://', () => {
    const value = 'podcast:https://example.com/feed.xml'
    const expected = 'https://example.com/feed.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should convert podcasts:// to https://', () => {
    const value = 'podcasts://example.com/feed.xml'
    const expected = 'https://example.com/feed.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should unwrap podcasts:https:// to https://', () => {
    const value = 'podcasts:https://example.com/feed.xml'
    const expected = 'https://example.com/feed.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should convert itms:// to https://', () => {
    const value = 'itms://example.com/podcast.xml'
    const expected = 'https://example.com/podcast.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should convert itms-pcast:// to https://', () => {
    const value = 'itms-pcast://example.com/podcast.xml'
    const expected = 'https://example.com/podcast.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should convert itms-pcasts:// to https://', () => {
    const value = 'itms-pcasts://example.com/podcast.xml'
    const expected = 'https://example.com/podcast.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should convert itms-podcast:// to https://', () => {
    const value = 'itms-podcast://example.com/podcast.xml'
    const expected = 'https://example.com/podcast.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should convert itms-podcasts:// to https://', () => {
    const value = 'itms-podcasts://example.com/podcast.xml'
    const expected = 'https://example.com/podcast.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should unwrap itms-podcast:https:// to https://', () => {
    const value = 'itms-podcast:https://example.com/podcast.xml'
    const expected = 'https://example.com/podcast.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should return https URLs unchanged', () => {
    const value = 'https://example.com/feed.xml'

    expect(resolveFeedScheme(value)).toBe(value)
  })

  it('should return http URLs unchanged', () => {
    const value = 'http://example.com/rss.xml'

    expect(resolveFeedScheme(value)).toBe(value)
  })

  it('should return non-feed URLs starting with feed-scheme letters unchanged', () => {
    expect(resolveFeedScheme('ftp://example.com/feed.xml')).toBe('ftp://example.com/feed.xml')
    expect(resolveFeedScheme('irc://irc.example.com/feeds')).toBe('irc://irc.example.com/feeds')
    expect(resolveFeedScheme('feeds.example.com/rss')).toBe('feeds.example.com/rss')
    expect(resolveFeedScheme('podcasts.example.com/feed')).toBe('podcasts.example.com/feed')
    expect(resolveFeedScheme('rss.example.com/feed')).toBe('rss.example.com/feed')
  })

  it('should return absolute path URLs unchanged', () => {
    const value = '/path/to/feed'

    expect(resolveFeedScheme(value)).toBe(value)
  })

  it('should return relative path URLs unchanged', () => {
    const value = 'relative/feed.xml'

    expect(resolveFeedScheme(value)).toBe(value)
  })

  it('should handle feed URLs with paths and query params', () => {
    const value = 'feed://example.com/path/to/feed?format=rss'
    const expected = 'https://example.com/path/to/feed?format=rss'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should handle feed URLs with ports', () => {
    const value = 'feed://example.com:8080/feed.xml'
    const expected = 'https://example.com:8080/feed.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should handle uppercase feed schemes', () => {
    expect(resolveFeedScheme('FEED://example.com/rss.xml')).toBe('https://example.com/rss.xml')
    expect(resolveFeedScheme('Feed://example.com/rss.xml')).toBe('https://example.com/rss.xml')
    expect(resolveFeedScheme('FEED:https://example.com/rss.xml')).toBe(
      'https://example.com/rss.xml',
    )
    expect(resolveFeedScheme('RSS://example.com/feed.xml')).toBe('https://example.com/feed.xml')
    expect(resolveFeedScheme('PCAST://example.com/podcast.xml')).toBe(
      'https://example.com/podcast.xml',
    )
  })

  it('should handle mixed case in wrapped URL scheme', () => {
    expect(resolveFeedScheme('feed:HTTPS://example.com/rss.xml')).toBe(
      'HTTPS://example.com/rss.xml',
    )
    expect(resolveFeedScheme('feed:Http://example.com/rss.xml')).toBe('Http://example.com/rss.xml')
  })

  it('should return empty string unchanged', () => {
    expect(resolveFeedScheme('')).toBe('')
  })

  it('should return malformed feed URL unchanged', () => {
    const value = 'feed:example.com'

    expect(resolveFeedScheme(value)).toBe(value)
  })

  it('should handle feed URLs with authentication', () => {
    const value = 'feed://user:pass@example.com/rss.xml'
    const expected = 'https://user:pass@example.com/rss.xml'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should handle feed URLs with hash fragment', () => {
    const value = 'feed://example.com/rss.xml#latest'
    const expected = 'https://example.com/rss.xml#latest'

    expect(resolveFeedScheme(value)).toBe(expected)
  })

  it('should use the fallback scheme for feed:// URLs', () => {
    expect(resolveFeedScheme('feed://example.com/feed', 'http')).toBe('http://example.com/feed')
    expect(resolveFeedScheme('rss://example.com/feed', 'http')).toBe('http://example.com/feed')
  })

  it('should ignore the fallback scheme for wrapped URLs with explicit scheme', () => {
    expect(resolveFeedScheme('feed:https://example.com/feed', 'http')).toBe(
      'https://example.com/feed',
    )
    expect(resolveFeedScheme('feed:http://example.com/feed', 'https')).toBe(
      'http://example.com/feed',
    )
  })
})

describe('fixMalformedScheme', () => {
  const leadingSlashCases: Array<[string, string]> = [
    ['/http://example.com', 'http://example.com'],
    ['/https://example.com', 'https://example.com'],
  ]

  it.each(leadingSlashCases)('should strip leading slash before scheme (%s)', (value, expected) => {
    expect(fixMalformedScheme(value)).toBe(expected)
  })

  const schemeTypoCases: Array<[string, string]> = [
    ['htp://example.com', 'http://example.com'],
    ['htps://example.com', 'https://example.com'],
    ['hhttps://example.com', 'https://example.com'],
    ['httpss://example.com', 'https://example.com'],
    ['ttp://example.com', 'http://example.com'],
  ]

  it.each(schemeTypoCases)('should fix scheme typos (%s)', (value, expected) => {
    expect(fixMalformedScheme(value)).toBe(expected)
  })

  const encodedSpaceCases: Array<[string, string]> = [
    ['http://%20www.example.com/coop', 'http://www.example.com/coop'],
    ['http://%C2%A0example.com/', 'http://example.com/'],
    ['http://%20https://apps.example.com/app/id1230', 'https://apps.example.com/app/id1230'],
    ['http://%20https//www.example.com/store/', 'https://www.example.com/store/'],
    ['http://%20%20example.com', 'http://example.com'],
  ]

  it.each(encodedSpaceCases)(
    'should drop a percent-encoded space after the scheme (%s)',
    (value, expected) => {
      expect(fixMalformedScheme(value)).toBe(expected)
    },
  )

  it('should keep a percent-encoded space later in the url', () => {
    const value = 'https://example.com/%20page?q=a%20b'

    expect(fixMalformedScheme(value)).toBe(value)
  })

  const wrongSeparatorCases: Array<[string, string]> = [
    ['http=//example.com', 'http://example.com'],
    ['http.//example.com', 'http://example.com'],
    ['http\\//example.com', 'http://example.com'],
    ['https=//example.com', 'https://example.com'],
  ]

  it.each(wrongSeparatorCases)(
    'should fix wrong separators after scheme (%s)',
    (value, expected) => {
      expect(fixMalformedScheme(value)).toBe(expected)
    },
  )

  const singleSlashCases: Array<[string, string]> = [
    ['http:/example.com', 'http://example.com'],
    ['https:/example.com', 'https://example.com'],
    ['http:/www.example.com', 'http://www.example.com'],
    ['https:/example.com/feed', 'https://example.com/feed'],
  ]

  it.each(singleSlashCases)('should fix single slash after scheme (%s)', (value, expected) => {
    expect(fixMalformedScheme(value)).toBe(expected)
  })

  const repeatedColonAndSlashCases: Array<[string, string]> = [
    ['http:://example.com', 'http://example.com'],
    ['http:///example.com', 'http://example.com'],
    ['http:////example.com', 'http://example.com'],
    ['https:::///example.com', 'https://example.com'],
    ['http://///example.com', 'http://example.com'],
    ['https://////www.example.com', 'https://www.example.com'],
  ]

  it.each(repeatedColonAndSlashCases)(
    'should fix multiple colons and slashes (%s)',
    (value, expected) => {
      expect(fixMalformedScheme(value)).toBe(expected)
    },
  )

  it('should remove leading junk after scheme', () => {
    const value = 'https://...example.com'
    const expected = 'https://example.com'

    expect(fixMalformedScheme(value)).toBe(expected)
  })

  const missingHostUrls: Array<string> = [
    'http://./example.com',
    'http://./feed.xml',
    'https:///./tags/news',
    'https:///../tags/news',
    'http://./hp/:x',
    'http://:8080/feed',
    'https://:443',
  ]

  it.each(missingHostUrls)('should keep a url that names no host (%s)', (value) => {
    expect(fixMalformedScheme(value)).toBe(value)
  })

  it('should keep a comma after a double slash that may hold the first host letter', () => {
    const value = 'https://,cexample.com/'

    expect(fixMalformedScheme(value)).toBe(value)
  })

  const brokenSlashEscapeUrls: Array<string> = [
    'https:/,cexample.com/',
    'https:/.example.com/',
    'http://https:/,cexample.com/',
  ]

  it.each(brokenSlashEscapeUrls)(
    'should keep a comma or dot after a single slash that may hold the first host letter (%s)',
    (value) => {
      expect(fixMalformedScheme(value)).toBe(value)
    },
  )

  const placeholderCases: Array<[string, string]> = [
    ['http(s)://example.com', 'https://example.com'],
    ['HTTP(S)://example.com/feed', 'https://example.com/feed'],
  ]

  it.each(placeholderCases)('should fix placeholder syntax (%s)', (value, expected) => {
    expect(fixMalformedScheme(value)).toBe(expected)
  })

  const splitSchemeCases: Array<[string, string]> = [
    ['http:s//example.com', 'https://example.com'],
    ['https:s//example.com', 'https://example.com'],
    ['ht:tps//example.com', 'https://example.com'],
    ['htt:p//example.com', 'http://example.com'],
    ['h:ttp//example.com', 'http://example.com'],
    ['ht:tp//example.com', 'http://example.com'],
  ]

  it.each(splitSchemeCases)('should fix colon within scheme letters (%s)', (value, expected) => {
    expect(fixMalformedScheme(value)).toBe(expected)
  })

  const doubledPrefixCases: Array<[string, string]> = [
    ['http:http://example.com', 'http://example.com'],
    ['https:https://example.com', 'https://example.com'],
    ['http:https://example.com', 'https://example.com'],
    ['https:http://example.com', 'http://example.com'],
    ['http::http://example.com', 'http://example.com'],
  ]

  it.each(doubledPrefixCases)('should fix double scheme prefix (%s)', (value, expected) => {
    expect(fixMalformedScheme(value)).toBe(expected)
  })

  const misplacedWwwCases: Array<[string, string]> = [
    ['http:www.//example.com', 'http://www.example.com'],
    ['https:www.//example.com', 'https://www.example.com'],
  ]

  it.each(misplacedWwwCases)('should fix misplaced www after scheme (%s)', (value, expected) => {
    expect(fixMalformedScheme(value)).toBe(expected)
  })

  const missingWwwDotCases: Array<[string, string]> = [
    ['http://www/example.com', 'http://www.example.com'],
    ['https://www/example.com/feed', 'https://www.example.com/feed'],
    ['http://www/example．com/feed', 'http://www.example．com/feed'],
  ]

  it.each(missingWwwDotCases)('should fix missing dot after www (%s)', (value, expected) => {
    expect(fixMalformedScheme(value)).toBe(expected)
  })

  const dotsBeforeUrlCases: Array<[string, string]> = [
    ['http://./https://example.com/feed', 'https://example.com/feed'],
    ['http://../http://example.com/a', 'http://example.com/a'],
    ['http://./https:/example.com/feed', 'https://example.com/feed'],
    ['http://./ https://example.com/feed', 'https://example.com/feed'],
    ['http://./../https://example.com/feed', 'https://example.com/feed'],
  ]

  it.each(dotsBeforeUrlCases)('should read the full url behind dots (%s)', (value, expected) => {
    expect(fixMalformedScheme(value)).toBe(expected)
  })

  const mistypedInnerSchemeUrls: Array<string> = [
    'http://htt://example.com/feed',
    'http://htt: //example.com/feed',
    'http://htt:\\\\example.com/feed',
    'http://htt:://example.com/feed',
    'http://htt ://example.com/feed',
    'http://htt;://example.com/feed',
    'http://htt=://example.com/feed',
    'http://htt:%20//example.com/feed',
    'http://htt:%C2%A0//example.com/feed',
  ]

  it.each(mistypedInnerSchemeUrls)('should drop a mistyped inner scheme (%s)', (value) => {
    const expected = 'http://example.com/feed'

    expect(fixMalformedScheme(value)).toBe(expected)
  })

  const wwwHostUrls: Array<string> = [
    'http://www/feed',
    'https://www/wiki/start',
    'https://www/wiki/page.html',
    'http://www/foo%2Ehtml',
  ]

  it.each(wwwHostUrls)('should keep a www host in front of a folder (%s)', (value) => {
    expect(fixMalformedScheme(value)).toBe(value)
  })

  const nestedSchemeCases: Array<[string, string]> = [
    ['http://https//example.com', 'https://example.com'],
    ['http://https/example.com', 'https://example.com'],
    ['https://https//example.com', 'https://example.com'],
    ['http://http/example.com', 'http://example.com'],
    ['http://http//example.com', 'http://example.com'],
    ['http://ttp://example.com', 'http://example.com'],
    ['http://ttps://example.com', 'https://example.com'],
    ['htp://ttps://example.com', 'https://example.com'],
    ['htps://ttp://example.com', 'http://example.com'],
    ['hs://hp://example.com', 'http://example.com'],
    ['httpss://htps://example.com', 'https://example.com'],
    ['http://htt:example.com/feed', 'http://example.com/feed'],
  ]

  it.each(nestedSchemeCases)('should fix nested double schemes (%s)', (value, expected) => {
    expect(fixMalformedScheme(value)).toBe(expected)
  })

  const strayColonCases: Array<[string, string]> = [
    ['http://:/example.com', 'http://example.com'],
    ['https://:/example.com', 'https://example.com'],
    ['http://:/path/to/feed', 'http://path/to/feed'],
  ]

  it.each(strayColonCases)(
    'should fix stray colon after scheme slashes (%s)',
    (value, expected) => {
      expect(fixMalformedScheme(value)).toBe(expected)
    },
  )

  const portCases: Array<[string, string]> = [
    ['htp://example.com:8080', 'http://example.com:8080'],
    ['htps://example.com:443/feed', 'https://example.com:443/feed'],
    ['hhttps://example.com:3000', 'https://example.com:3000'],
  ]

  it.each(portCases)(
    'should preserve port numbers when fixing scheme typos (%s)',
    (value, expected) => {
      expect(fixMalformedScheme(value)).toBe(expected)
    },
  )

  const queryStringCases: Array<[string, string]> = [
    ['htp://example.com?a=1', 'http://example.com?a=1'],
    ['htps://example.com/feed?format=rss&id=123', 'https://example.com/feed?format=rss&id=123'],
    ['hhttps://example.com?foo=bar#anchor', 'https://example.com?foo=bar#anchor'],
  ]

  it.each(queryStringCases)(
    'should preserve query strings when fixing scheme typos (%s)',
    (value, expected) => {
      expect(fixMalformedScheme(value)).toBe(expected)
    },
  )

  const schemeInPathUrls: Array<string> = [
    'http://example.com/path/http://file',
    'https://example.com/redirect?url=http://other.com',
    'http://example.com/api/https://callback',
  ]

  it.each(schemeInPathUrls)('should not modify scheme-like strings in path (%s)', (value) => {
    expect(fixMalformedScheme(value)).toBe(value)
  })

  const schemeLikeHostnameUrls: Array<string> = [
    'https://tp.example.com/p/embed',
    'https://ps.example.com/plugin/icon.png',
    'http://tp.example/x',
    'https://tps.example/a',
    'https://https.example.com/feed',
    'tp.example/x',
    'https://ps.tp.example.com/a',
  ]

  it.each(schemeLikeHostnameUrls)(
    'should not mistake a leading hostname label for a scheme (%s)',
    (value) => {
      expect(fixMalformedScheme(value)).toBe(value)
    },
  )

  const schemeLikePathUrls: Array<string> = [
    '/hp/support',
    '/tp/feed.xml',
    '/http/feed.xml',
    'tps/x.xml',
    'hh/x.xml',
    '/tps/tps/feed',
  ]

  it.each(schemeLikePathUrls)(
    'should not mistake a relative path segment for a scheme (%s)',
    (value) => {
      expect(fixMalformedScheme(value)).toBe(value)
    },
  )

  const schemeLikeSingleLabelHostUrls: Array<string> = [
    'http://hp/support',
    'http://hp:/support',
    'https://hp/::1',
    'http://hp:/a?b=1',
    'http://hp:/%20/x',
    'http://hp:?b=1',
    'http://hp//:x',
    'http://ssh/feed.xml',
    'https://sh/x',
  ]

  it.each(schemeLikeSingleLabelHostUrls)(
    'should not mistake a single-label host for a doubled scheme (%s)',
    (value) => {
      expect(fixMalformedScheme(value)).toBe(value)
    },
  )

  const schemeLikeDoubleSlashPathUrls: Array<string> = ['hp//x', 'hh//x']

  it.each(schemeLikeDoubleSlashPathUrls)(
    'should not mistake a path with a double slash for a scheme (%s)',
    (value) => {
      expect(fixMalformedScheme(value)).toBe(value)
    },
  )

  const schemeLikePortHostUrls: Array<string> = [
    'http://tps:8080/feed',
    'http://php:8080/feed',
    'http://sh:8080/feed',
  ]

  it.each(schemeLikePortHostUrls)(
    'should not mistake a host with a port for a doubled scheme (%s)',
    (value) => {
      expect(fixMalformedScheme(value)).toBe(value)
    },
  )

  const schemeLikeUsernameUrls: Array<string> = [
    'https://http:secret@example.com/feed',
    'https://ps:secret@example.com/feed',
    'https://http=user@example.com/feed',
    'https://https=user@example.com/feed',
  ]

  it.each(schemeLikeUsernameUrls)(
    'should not mistake a username for a doubled scheme (%s)',
    (value) => {
      expect(fixMalformedScheme(value)).toBe(value)
    },
  )

  it('should fix a nested double scheme before credentials', () => {
    const value = 'http://https://user:secret@example.com/feed'
    const expected = 'https://user:secret@example.com/feed'

    expect(fixMalformedScheme(value)).toBe(expected)
  })

  const nonHttpUrls: Array<string> = [
    'ftp://example.com/file',
    'mailto:user@example.com',
    'file:///path/to/file',
    'data:text/plain;base64,SGVsbG8=',
    'tel:+1234567890',
  ]

  it.each(nonHttpUrls)('should preserve non-HTTP schemes unchanged (%s)', (value) => {
    expect(fixMalformedScheme(value)).toBe(value)
  })

  const validUrls: Array<string> = [
    'http://example.com',
    'https://example.com',
    'http://example.com/path/to/feed',
    'https://example.com/feed?format=rss',
    'http://example.com:8080/feed',
    'ftp://example.com/file',
    '/path/to/feed',
  ]

  it.each(validUrls)('should preserve valid URLs unchanged (%s)', (value) => {
    expect(fixMalformedScheme(value)).toBe(value)
  })

  it('should return empty string unchanged', () => {
    expect(fixMalformedScheme('')).toBe('')
  })
})

describe('fixMalformedHost', () => {
  it('should drop an empty port', () => {
    const value = 'https://www.example.com:/ep.mp3'
    const expected = 'https://www.example.com/ep.mp3'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should keep a port', () => {
    const value = 'https://www.example.com:8080/ep.mp3'
    const expected = 'https://www.example.com:8080/ep.mp3'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should drop a closing paren after the host', () => {
    const value = 'https://www.example.org)/'
    const expected = 'https://www.example.org/'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should drop a comma after the host', () => {
    const value = 'http://example.com,/'
    const expected = 'http://example.com/'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should drop a quote after the host', () => {
    const value = "https://example.com'/feed"
    const expected = 'https://example.com/feed'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should drop an ampersand after the host', () => {
    const value = 'https://example.com&/feed'
    const expected = 'https://example.com/feed'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should drop a run of trailing punctuation after the host', () => {
    const value = "https://example.com),'/feed"
    const expected = 'https://example.com/feed'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should drop trailing punctuation from a host that ends the url', () => {
    const value = 'https://example.com)'
    const expected = 'https://example.com'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should collapse doubled dots in the host', () => {
    const value = 'http://www..example.org/feed'
    const expected = 'http://www.example.org/feed'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should keep a run of three dots ending the host', () => {
    const value = 'https://www.example...'

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should keep a run of three dots ending a host before the path', () => {
    const value = 'https://example.co.j.../feed'

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should keep a run of three dots inside the host', () => {
    const value = 'http://Remember...example'

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should keep a run of three dots opening the host', () => {
    const value = 'https://...example.com/'

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should keep a host whose doubled dot repair would end it in a dot', () => {
    const value = 'https://www.example../feed'

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should keep a host whose trailing punctuation repair would end it in a dot', () => {
    const value = 'https://example.com.)/feed'

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should keep a final dot written by the publisher', () => {
    const value = 'https://example.com./feed'

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should drop an encoded space behind a host that ends the url', () => {
    const value = 'https://www.example.com%20'
    const expected = 'https://www.example.com'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should drop an encoded no-break space behind a host', () => {
    const value = 'http://Example.com%C2%A0'
    const expected = 'http://Example.com'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should drop a run of encoded characters behind a host', () => {
    const value = 'https://example.com%20%E2%80%8B/a'
    const expected = 'https://example.com/a'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should drop a direction mark behind a host', () => {
    const value = 'https://example.com\u200e/a'
    const expected = 'https://example.com/a'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should drop an encoded space behind a host with a final dot', () => {
    const value = 'https://example.com.%20/a'
    const expected = 'https://example.com./a'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should keep a host made only of an encoded space', () => {
    const value = 'https://%20/a'

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should drop an encoded space between a host and its port', () => {
    const value = 'https://example.com%20:8080/a'
    const expected = 'https://example.com:8080/a'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should drop an encoded space behind a port', () => {
    const value = 'https://example.com:8080%20/a'
    const expected = 'https://example.com:8080/a'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should drop an encoded space between a host and a path', () => {
    const value = 'https://example.com%20/a%20'
    const expected = 'https://example.com/a%20'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should drop an encoded space between a host and a query', () => {
    const value = 'https://example.com%20?q=1'
    const expected = 'https://example.com?q=1'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should drop an encoded space between a host and a fragment', () => {
    const value = 'https://example.com%20#menu'
    const expected = 'https://example.com#menu'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should keep an encoded letter inside a host', () => {
    const value = 'https://m%C3%BCnchen.example/a'

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should keep an encoded letter at the end of a host', () => {
    const value = 'https://example.caf%C3%A9/a'

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should keep an encoded space in a username', () => {
    const value = 'https://user%20:secret@example.com/a'

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should keep a host cut in two by an encoded space', () => {
    const value = 'https://exa%20mple.com/a'

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should read a long run of encoded spaces inside a host once', () => {
    const value = `https://example${'%20'.repeat(200_000)}.com/`

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should drop a long run of spaces after the host', () => {
    const value = `https://example.com${' '.repeat(300_000)}/a`
    const expected = 'https://example.com/a'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should drop a long run of encoded spaces between the host and the port', () => {
    const value = `https://example.com${'%20'.repeat(300_000)}:8080/a`
    const expected = 'https://example.com:8080/a'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should drop a leading dot from the host', () => {
    const value = 'http://.example.com/x'
    const expected = 'http://example.com/x'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should repair the host of a scheme-relative url', () => {
    const value = '//example.com)/feed'
    const expected = '//example.com/feed'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should repair the host after a username', () => {
    const value = 'https://user@.example.com/'
    const expected = 'https://user@example.com/'

    expect(fixMalformedHost(value)).toBe(expected)
  })

  it('should keep the path, query and fragment as written', () => {
    const value = "https://example.com/a)/b..c?q=d,#e'"

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should keep a host carried in the query', () => {
    const value = 'https://example.com/?url=https://www..example.org)/'

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should keep a leading comma that may be a broken escape', () => {
    const value = 'https://,cexample.com/'

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should keep a label starting with a hyphen', () => {
    const value = 'https://-example.com/'

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should keep an entity closing the host', () => {
    const value = 'https://example.com&amp;/feed'

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should keep a host made only of punctuation', () => {
    const value = 'http://)/feed'

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should keep a relative path', () => {
    const value = '/feed)/item..1'

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should keep a valid url', () => {
    const value = 'https://user:secret@www.example.com:8080/feed?a=1#top'

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should read 200 KB of dots in a host', () => {
    const value = `https://www${'.'.repeat(200_000)}example.com/`

    expect(fixMalformedHost(value)).toBe(value)
  })

  it('should repair 200 KB of closing parens after a host', () => {
    const value = `https://example.com${')'.repeat(200_000)}/`

    expect(fixMalformedHost(value)).toBe('https://example.com/')
  })
})

describe('fixMalformedQuery', () => {
  it('should keep a nested url whose scheme follows digits in its run', () => {
    const value = 'https://example.com/a?u=1https://b.com/c?d=1'

    expect(fixMalformedQuery(value)).toBe(value)
  })

  it('should repair a url holding a long letter run', () => {
    const value = `https://example.com/${'a'.repeat(200000)}?a=1?b=2`

    expect(fixMalformedQuery(value)).toBe(`https://example.com/${'a'.repeat(200000)}?a=1&b=2`)
  })

  describe('ampersand glued onto the path', () => {
    it('should open the query at the first pair', () => {
      const value = 'https://example.com/v/abc123&hl=en&fs=1'
      const expected = 'https://example.com/v/abc123?hl=en&fs=1'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should join a later query to the opened one', () => {
      const value = 'https://example.com/v/abc123&hl=en&fs=1?rel=0'
      const expected = 'https://example.com/v/abc123?hl=en&fs=1&rel=0'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should open an empty query at a trailing ampersand', () => {
      const value = 'https://example.com/v/abc123&'
      const expected = 'https://example.com/v/abc123?'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should open the query at a name with no value', () => {
      const value = 'https://example.com/v/abc123&feature'
      const expected = 'https://example.com/v/abc123?feature'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should open the query at a bare word a pair follows', () => {
      const value = 'https://example.com/v/abc123&feature&hl=en'
      const expected = 'https://example.com/v/abc123?feature&hl=en'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should drop an ampersand directly before the query', () => {
      const value = 'https://example.com/v/abc123&?rel=0'
      const expected = 'https://example.com/v/abc123?rel=0'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should repair a scheme-relative url', () => {
      const value = '//example.com/embed/abc123&t=6s'
      const expected = '//example.com/embed/abc123?t=6s'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should keep the fragment', () => {
      const value = 'https://example.com/embed/abc123&autoplay=1#t=30'
      const expected = 'https://example.com/embed/abc123?autoplay=1#t=30'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should join the query after a name with no value', () => {
      const value = 'https://example.com/embed/abc123&t?autoplay=0&loop=1'
      const expected = 'https://example.com/embed/abc123?t&autoplay=0&loop=1'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should leave an ampersand inside a slug alone', () => {
      const value = 'https://example.com/company/pack-&-cool-ltd'

      expect(fixMalformedQuery(value)).toBe(value)
    })

    it('should leave an ampersand in a folder name before a file alone', () => {
      const value = 'https://example.com/x/a&b/img.jpg'

      expect(fixMalformedQuery(value)).toBe(value)
    })

    it('should still open the query at a slug followed by a pair', () => {
      const value = 'https://example.com/company/pack-&utm_source=feed'
      const expected = 'https://example.com/company/pack-?utm_source=feed'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should leave an ampersand in the credentials alone', () => {
      const value = 'https://user&name@example.com/feed'

      expect(fixMalformedQuery(value)).toBe(value)
    })

    it('should leave an ampersand in a url with no path alone', () => {
      const value = 'https://example.com:8080&a=1'

      expect(fixMalformedQuery(value)).toBe(value)
    })

    it('should return its own output unchanged', () => {
      const value = 'https://example.com/v/abc123?hl=en&fs=1&rel=0'

      expect(fixMalformedQuery(value)).toBe(value)
    })
  })

  describe('question mark inside a value', () => {
    it('should turn it into an ampersand', () => {
      const value = 'https://example.com/embed/abc123?list=PL123?ecver=2'
      const expected = 'https://example.com/embed/abc123?list=PL123&ecver=2'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should turn every one into an ampersand', () => {
      const value = 'https://example.com/player?a=1?b=2?c=3'
      const expected = 'https://example.com/player?a=1&b=2&c=3'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should leave a question mark in the fragment alone', () => {
      const value = 'https://example.com/player?a=1#b?c=2'

      expect(fixMalformedQuery(value)).toBe(value)
    })
  })

  describe('question mark inside a fragment pair', () => {
    it('should turn it into an ampersand', () => {
      const value = 'https://example.com/embed/abc123#t=98?wmode=opaque'
      const expected = 'https://example.com/embed/abc123#t=98&wmode=opaque'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should repair it behind a well-formed query', () => {
      const value = 'https://example.com/player?a=1#t=1?b=2'
      const expected = 'https://example.com/player?a=1#t=1&b=2'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should repair it behind a query glued onto the path', () => {
      const value = 'https://example.com/embed/abc123&autoplay=1#t=30?rel=0'
      const expected = 'https://example.com/embed/abc123?autoplay=1#t=30&rel=0'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should keep the question mark that opens the fragment', () => {
      const value = 'https://example.com/embed/#?secret=abc123#?secret=def456'
      const expected = 'https://example.com/embed/#?secret=abc123#&secret=def456'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should leave a nested url in the fragment alone', () => {
      const value = 'https://example.com/viewer#panorama=https://example.org/a.jpg?b=1?c=2'

      expect(fixMalformedQuery(value)).toBe(value)
    })
  })

  describe('question mark after a name with no value', () => {
    it('should leave it alone', () => {
      const value = 'https://example.com/document/d/abc123/pub?embedded?start=false&loop=false'

      expect(fixMalformedQuery(value)).toBe(value)
    })

    it('should leave a doubled question mark alone', () => {
      const value = 'https://example.com/embed/abc123??list=TL123&rel=0'

      expect(fixMalformedQuery(value)).toBe(value)
    })
  })

  describe('whitespace in place of an ampersand', () => {
    it('should turn it into an ampersand', () => {
      const value = 'https://example.com/video/123?h=abc123 portrait=0&color=fff'
      const expected = 'https://example.com/video/123?h=abc123&portrait=0&color=fff'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should turn a run of whitespace into one ampersand', () => {
      const value = 'https://example.com/video/123?h=abc123 \n portrait=0'
      const expected = 'https://example.com/video/123?h=abc123&portrait=0'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should repair it in a query glued onto the path', () => {
      const value = 'https://example.com/v/abc123&hl=en fs=1'
      const expected = 'https://example.com/v/abc123?hl=en&fs=1'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should leave whitespace inside a value that no parameter follows alone', () => {
      const value = 'https://example.com/player?fonts=Arial Black&skin=f6f6f6'

      expect(fixMalformedQuery(value)).toBe(value)
    })

    it('should leave whitespace in the fragment alone', () => {
      const value = 'https://example.com/player?id=123#t=1 start=2'

      expect(fixMalformedQuery(value)).toBe(value)
    })
  })

  describe('slash closing a value', () => {
    it('should drop it before the next pair', () => {
      const value = 'https://example.com/slideshow?set_id=123/&text='
      const expected = 'https://example.com/slideshow?set_id=123&text='

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should drop it at the end of the query', () => {
      const value = 'https://example.com/player.swf?clip_id=123//'
      const expected = 'https://example.com/player.swf?clip_id=123'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should drop it before the fragment', () => {
      const value = 'https://example.com/player.swf?clip_id=123/#t=30'
      const expected = 'https://example.com/player.swf?clip_id=123#t=30'

      expect(fixMalformedQuery(value)).toBe(expected)
    })

    it('should keep the closing slash of a value that holds a path', () => {
      const value = 'https://example.com/player?path=albums/2024/'

      expect(fixMalformedQuery(value)).toBe(value)
    })

    it('should leave a slash in the path alone', () => {
      const value = 'https://example.com/feed/'

      expect(fixMalformedQuery(value)).toBe(value)
    })
  })

  describe('nested url', () => {
    it('should leave the query of a url held in a value alone', () => {
      const value = 'https://example.com/frame?url=http://example.org/a?b=1'

      expect(fixMalformedQuery(value)).toBe(value)
    })

    it('should leave the query of a bare nested url alone', () => {
      const value = 'https://example.com/player/?http://example.org/a.swf?url=x&color=1'

      expect(fixMalformedQuery(value)).toBe(value)
    })

    it('should leave the query of a url with a percent-encoded colon alone', () => {
      const value =
        'https://example.com/player/?url=https%3A//example.org/tracks/1?secret_token=s-1'

      expect(fixMalformedQuery(value)).toBe(value)
    })

    it('should leave the query of a url with percent-encoded slashes alone', () => {
      const value =
        'https://example.com/player/?url=https%3A%2F%2Fexample.org/tracks/1?secret_token=s-1'

      expect(fixMalformedQuery(value)).toBe(value)
    })

    it('should leave an ampersand after a nested url in the path alone', () => {
      const value = 'https://example.com/https://example.org/a&b=1'

      expect(fixMalformedQuery(value)).toBe(value)
    })

    it('should leave the query of a scheme-relative url held in a value alone', () => {
      const value = 'https://example.com/player/?url=//example.org/tracks/1?secret_token=s-1'

      expect(fixMalformedQuery(value)).toBe(value)
    })

    it('should leave whitespace and slashes in a query carrying a url alone', () => {
      const value = 'https://example.com/player/?url=https%3A//example.org/tracks/1/ visual=true'

      expect(fixMalformedQuery(value)).toBe(value)
    })
  })

  describe('well-formed urls', () => {
    const wellFormedUrls = [
      'https://example.com/feed?format=rss&page=2',
      'https://example.com/feed',
      '/path/to/feed?a=1',
      '',
    ]

    it.each(wellFormedUrls)('should return %s unchanged', (value) => {
      expect(fixMalformedQuery(value)).toBe(value)
    })
  })

  describe('value that is not an http url', () => {
    it('should leave a data url alone', () => {
      const value = 'data:text/html,a&b?c=d?e'

      expect(fixMalformedQuery(value)).toBe(value)
    })

    it('should leave a relative path alone', () => {
      const value = '/v/abc123&hl=en'

      expect(fixMalformedQuery(value)).toBe(value)
    })
  })

  it('should repair 200 KB of question marks', () => {
    const value = `https://example.com/player?a=1${'?b=2'.repeat(50_000)}`

    expect(fixMalformedQuery(value)).toBe(`https://example.com/player?a=1${'&b=2'.repeat(50_000)}`)
  })

  it('should read 200 KB of whitespace and slashes', () => {
    const value = `https://example.com/player?a=${' '.repeat(100_000)}${'=x/'.repeat(30_000)}`

    expect(fixMalformedQuery(value)).toBe(
      `https://example.com/player?a=${' '.repeat(100_000)}${'=x/'.repeat(29_999)}=x`,
    )
  })
})

describe('fixEscapedAmpersands', () => {
  it('should fix an escaped ampersand', () => {
    const value = 'https://example.com/embed?id=1&amp;autoplay=0'
    const expected = 'https://example.com/embed?id=1&autoplay=0'

    expect(fixEscapedAmpersands(value)).toBe(expected)
  })

  it('should fix an ampersand escaped twice', () => {
    const value = 'https://example.com/embed?id=1&amp;amp;autoplay=0'
    const expected = 'https://example.com/embed?id=1&autoplay=0'

    expect(fixEscapedAmpersands(value)).toBe(expected)
  })

  it('should fix a numeric ampersand reference with a percent-encoded hash', () => {
    const value = 'https://example.com/embed?id=1&%23038;autoplay=0'
    const expected = 'https://example.com/embed?id=1&autoplay=0'

    expect(fixEscapedAmpersands(value)).toBe(expected)
  })

  it('should fix an escaped numeric ampersand reference with a percent-encoded hash', () => {
    const value = 'https://example.com/embed?id=1&amp;%23038;autoplay=0'
    const expected = 'https://example.com/embed?id=1&autoplay=0'

    expect(fixEscapedAmpersands(value)).toBe(expected)
  })

  it('should fix a numeric ampersand reference', () => {
    const value = 'https://example.com/embed?id=1&#038;autoplay=0'
    const expected = 'https://example.com/embed?id=1&autoplay=0'

    expect(fixEscapedAmpersands(value)).toBe(expected)
  })

  it('should fix a numeric ampersand reference without leading zeros', () => {
    const value = 'https://example.com/embed?id=1&#38;autoplay=0'
    const expected = 'https://example.com/embed?id=1&autoplay=0'

    expect(fixEscapedAmpersands(value)).toBe(expected)
  })

  it('should fix an escaped numeric ampersand reference', () => {
    const value = 'https://example.com/embed?id=1&amp;#038;autoplay=0'
    const expected = 'https://example.com/embed?id=1&autoplay=0'

    expect(fixEscapedAmpersands(value)).toBe(expected)
  })

  it('should fix a numeric ampersand reference without leading zeros and a percent-encoded hash', () => {
    const value = 'https://example.com/embed?id=1&%2338;autoplay=0'
    const expected = 'https://example.com/embed?id=1&autoplay=0'

    expect(fixEscapedAmpersands(value)).toBe(expected)
  })

  it('should fix a hexadecimal ampersand reference', () => {
    const value = 'https://example.com/embed?id=1&#x26;autoplay=0'
    const expected = 'https://example.com/embed?id=1&autoplay=0'

    expect(fixEscapedAmpersands(value)).toBe(expected)
  })

  it('should fix a hexadecimal ampersand reference with an uppercase x', () => {
    const value = 'https://example.com/embed?id=1&#X26;autoplay=0'
    const expected = 'https://example.com/embed?id=1&autoplay=0'

    expect(fixEscapedAmpersands(value)).toBe(expected)
  })

  it('should keep a hexadecimal reference to another character', () => {
    const value = 'https://example.com/page?id=1&#x260;autoplay=0'

    expect(fixEscapedAmpersands(value)).toBe(value)
  })

  it('should keep a fragment that reads like a numeric reference without an ampersand', () => {
    const value = 'https://example.com/page?id=1#038;autoplay=0'

    expect(fixEscapedAmpersands(value)).toBe(value)
  })

  it('should keep a numeric reference to another character', () => {
    const value = 'https://example.com/page?id=1&#380;autoplay=0'

    expect(fixEscapedAmpersands(value)).toBe(value)
  })

  it('should keep a plain ampersand as written', () => {
    const value = 'https://example.com/embed?id=1&autoplay=0'

    expect(fixEscapedAmpersands(value)).toBe(value)
  })

  it('should fix 400 KB of escapes', () => {
    const value = `https://example.com/embed?id=1&${'amp;'.repeat(100_000)}autoplay=0`
    const expected = 'https://example.com/embed?id=1&autoplay=0'

    expect(fixEscapedAmpersands(value)).toBe(expected)
  })
})

describe('trimUrlStart', () => {
  const encodedLeads: Array<string> = [
    '%20',
    '%C2%A0',
    '%C2%AD',
    '%E2%80%8B',
    '%e2%80%8b',
    '%E2%80%A8',
    '%E2%80%AF',
    '%E3%80%80',
    '%EF%BB%BF',
    '%0A',
    '%1F',
    '%7F',
    '%C2%85',
    '%D8%9C',
    '%E1%9A%80',
    '%E1%A0%8E',
  ]

  it.each(encodedLeads)('should drop %s in front of a scheme', (lead) => {
    const value = `${lead}https://example.com/a`
    const expected = 'https://example.com/a'

    expect(trimUrlStart(value)).toBe(expected)
  })

  it('should drop a run of different encoded characters', () => {
    const value = '%20%E2%80%8B%C2%A0http://example.com/a'
    const expected = 'http://example.com/a'

    expect(trimUrlStart(value)).toBe(expected)
  })

  it('should drop a zero-width space', () => {
    const value = '\u200bhttps://example.com/a'
    const expected = 'https://example.com/a'

    expect(trimUrlStart(value)).toBe(expected)
  })

  it('should drop an encoded space in front of a scheme with an escaped colon', () => {
    const value = '%20https\\://example.com'
    const expected = 'https\\://example.com'

    expect(trimUrlStart(value)).toBe(expected)
  })

  it('should leave a scheme with one slash behind it as written', () => {
    const value = '%20https:/example.com'
    const expected = 'https:/example.com'

    expect(trimUrlStart(value)).toBe(expected)
  })

  it('should drop an encoded space in front of an escaped scheme', () => {
    const value = '%20https%3A%2F%2Fexample.com'
    const expected = 'https%3A%2F%2Fexample.com'

    expect(trimUrlStart(value)).toBe(expected)
  })

  it('should drop an encoded space in front of a feed scheme', () => {
    const value = '%20feed:https://example.com/a'
    const expected = 'feed:https://example.com/a'

    expect(trimUrlStart(value)).toBe(expected)
  })

  it('should drop an encoded space in front of a scheme missing its colon', () => {
    const value = '%20https//example.com/a'
    const expected = 'https//example.com/a'

    expect(trimUrlStart(value)).toBe(expected)
  })

  it('should keep a url with nothing in front', () => {
    const value = 'https://example.com/a'

    expect(trimUrlStart(value)).toBe(value)
  })

  it('should keep an encoded space at the end', () => {
    const value = 'https://example.com/a%20'

    expect(trimUrlStart(value)).toBe(value)
  })

  it('should keep an encoded space in front of a relative path', () => {
    const value = '%20about/team'

    expect(trimUrlStart(value)).toBe(value)
  })

  it('should keep an encoded space in front of a name that starts like a scheme', () => {
    const value = '%20https-guide'

    expect(trimUrlStart(value)).toBe(value)
  })

  it('should keep an encoded space in front of a script', () => {
    const value = '%20javascript:void(0)'

    expect(trimUrlStart(value)).toBe(value)
  })

  it('should keep an encoded space in front of a scheme inside a path', () => {
    const value = 'archive/%20https://example.com/a'

    expect(trimUrlStart(value)).toBe(value)
  })

  it('should read a long run of encoded spaces in front of a path once', () => {
    const value = `${'%20'.repeat(200000)}about`

    expect(trimUrlStart(value)).toBe(value)
  })
})

describe('trimUrlValues', () => {
  it('should trim a space written before the next pair', () => {
    const value = 'https://example.com/slideshow?user_id=123@N03 &tags='
    const expected = 'https://example.com/slideshow?user_id=123@N03&tags='

    expect(trimUrlValues(value)).toBe(expected)
  })

  it('should trim an escaped space at the end of a value', () => {
    const value = 'https://example.com/playlist?list=PL123%20'
    const expected = 'https://example.com/playlist?list=PL123'

    expect(trimUrlValues(value)).toBe(expected)
  })

  it('should trim an escaped space at the start of a value', () => {
    const value = 'https://example.com/watch?v=%20abc123'
    const expected = 'https://example.com/watch?v=abc123'

    expect(trimUrlValues(value)).toBe(expected)
  })

  it('should trim a plus at the end of a value', () => {
    const value = 'https://example.com/watch?v=abc123+&t=10'
    const expected = 'https://example.com/watch?v=abc123&t=10'

    expect(trimUrlValues(value)).toBe(expected)
  })

  it('should trim an escaped tab and line break at the end of a value', () => {
    const value = 'https://example.com/watch?v=abc123%09%0A'
    const expected = 'https://example.com/watch?v=abc123'

    expect(trimUrlValues(value)).toBe(expected)
  })

  it('should trim an escaped space at the end of a path segment', () => {
    const value = 'https://example.com/photos/name%20/'
    const expected = 'https://example.com/photos/name/'

    expect(trimUrlValues(value)).toBe(expected)
  })

  it('should trim a space written at the start of a path segment', () => {
    const value = 'https://example.com/photos/ name/123'
    const expected = 'https://example.com/photos/name/123'

    expect(trimUrlValues(value)).toBe(expected)
  })

  it('should keep a plus at the end of a path segment', () => {
    const value = 'https://example.com/tags/c++/'

    expect(trimUrlValues(value)).toBe(value)
  })

  it('should keep whitespace inside a value', () => {
    const value = 'https://example.com/search%20page?q=two%20words'

    expect(trimUrlValues(value)).toBe(value)
  })

  it('should keep a value of whitespace alone', () => {
    const value = 'https://example.com/a/%20/b?q=%20'

    expect(trimUrlValues(value)).toBe(value)
  })

  it('should keep a name followed by whitespace', () => {
    const value = 'https://example.com/watch?v%20=abc123'

    expect(trimUrlValues(value)).toBe(value)
  })

  it('should keep a pair with no value', () => {
    const value = 'https://example.com/watch?autoplay&v=abc123'

    expect(trimUrlValues(value)).toBe(value)
  })

  it('should trim an escaped space at the end of a fragment value', () => {
    const value = 'https://example.com/watch?v=abc123#t=10%20'
    const expected = 'https://example.com/watch?v=abc123#t=10'

    expect(trimUrlValues(value)).toBe(expected)
  })

  it('should keep a plus at the end of a fragment value', () => {
    const value = 'https://example.com/search#q=c++'

    expect(trimUrlValues(value)).toBe(value)
  })

  it('should keep a fragment with no pair as written', () => {
    const value = 'https://example.com/page#section%20'

    expect(trimUrlValues(value)).toBe(value)
  })

  it('should trim a scheme-relative url', () => {
    const value = '//example.com/embed/abc123%20?rel=0'
    const expected = '//example.com/embed/abc123?rel=0'

    expect(trimUrlValues(value)).toBe(expected)
  })

  it('should keep a url with no path', () => {
    const value = 'https://example.com'

    expect(trimUrlValues(value)).toBe(value)
  })

  it('should keep a value that is not an http url', () => {
    const value = 'javascript:alert(1)?a=b%20'

    expect(trimUrlValues(value)).toBe(value)
  })

  it('should read a long run of whitespace inside a value in linear time', () => {
    const value = `https://example.com/a?v=a${' '.repeat(300000)}b`

    expect(trimUrlValues(value)).toBe(value)
  })
})

describe('addMissingScheme', () => {
  it('should add scheme to a bare IPv6 host', () => {
    const value = '[::1]:8080/feed'
    const expected = 'https://[::1]:8080/feed'

    expect(addMissingScheme(value)).toBe(expected)
  })

  it('should leave an invalid bracketed host unchanged', () => {
    const value = '[not-ipv6]/feed'

    expect(addMissingScheme(value)).toBe(value)
  })

  it('should leave a relative path with an escaped slash unchanged', () => {
    const value = 'show%2Fep.mp3'

    expect(addMissingScheme(value)).toBe(value)
  })

  it('should add scheme to a url whose username holds an escaped slash', () => {
    const value = 'alice%2Fb@example.com/feed'
    const expected = 'https://alice%2Fb@example.com/feed'

    expect(addMissingScheme(value)).toBe(expected)
  })

  it('should leave a relative path with an escaped slash, a colon and an at sign unchanged', () => {
    const value = 'show%2F10:30@2x.mp3'

    expect(addMissingScheme(value)).toBe(value)
  })

  it('should add scheme to a host whose query holds a colon', () => {
    const value = 'example.com?q=a:b'
    const expected = 'https://example.com?q=a:b'

    expect(addMissingScheme(value)).toBe(expected)
  })

  it('should leave a relative url with a dot and a colon in its query unchanged', () => {
    const value = 'search?q=a.b:c'

    expect(addMissingScheme(value)).toBe(value)
  })

  it('should leave an app scheme with dots unchanged', () => {
    const value = 'com.example.app://open/x'

    expect(addMissingScheme(value)).toBe(value)
  })

  it('should leave a registered scheme with a dot unchanged', () => {
    const value = 'z39.50r://example.com/db'

    expect(addMissingScheme(value)).toBe(value)
  })

  it('should add scheme to a host followed by a port', () => {
    const value = 'example.com:8080/feed'
    const expected = 'https://example.com:8080/feed'

    expect(addMissingScheme(value)).toBe(expected)
  })

  const wwwEmptyPortCases: Array<[string, string]> = [
    ['www.example.com:', 'https://www.example.com'],
    ['www.example.com:/feed', 'https://www.example.com/feed'],
    ['www.example.com:?format=rss', 'https://www.example.com?format=rss'],
  ]

  it.each(wwwEmptyPortCases)('should drop the empty port of %s', (value, expected) => {
    expect(addMissingScheme(value)).toBe(expected)
  })

  it('should leave an app scheme with dots and a path unchanged', () => {
    const value = 'com.example.app:/callback'

    expect(addMissingScheme(value)).toBe(value)
  })

  describe('scheme-relative URLs', () => {
    const schemeRelativeCases: Array<[string, string]> = [
      ['//example.com/feed', 'https://example.com/feed'],
      ['//cdn.example.com/style.css', 'https://cdn.example.com/style.css'],
      ['//localhost/api', 'https://localhost/api'],
      ['//192.168.1.1/api', 'https://192.168.1.1/api'],
      ['//example.com:8080/feed', 'https://example.com:8080/feed'],
      ['//[::1]/feed', 'https://[::1]/feed'],
      ['//[2001:db8::1]/feed', 'https://[2001:db8::1]/feed'],
    ]

    it.each(schemeRelativeCases)('should convert %s to %s', (value, expected) => {
      expect(addMissingScheme(value)).toBe(expected)
    })

    it('should use http when specified', () => {
      const value = '//example.com/feed'
      const expected = 'http://example.com/feed'

      expect(addMissingScheme(value, 'http')).toBe(expected)
    })
  })

  describe('bare domains', () => {
    it('should add https:// to domain without scheme', () => {
      const value = 'example.com/feed'
      const expected = 'https://example.com/feed'

      expect(addMissingScheme(value)).toBe(expected)
    })

    it('should add https:// to domain with subdomain', () => {
      const value = 'www.example.com/feed.xml'
      const expected = 'https://www.example.com/feed.xml'

      expect(addMissingScheme(value)).toBe(expected)
    })

    it('should use http when specified', () => {
      const value = 'example.com/feed'
      const expected = 'http://example.com/feed'

      expect(addMissingScheme(value, 'http')).toBe(expected)
    })

    it('should handle domain with query string', () => {
      const value = 'example.com/feed?format=rss'
      const expected = 'https://example.com/feed?format=rss'

      expect(addMissingScheme(value)).toBe(expected)
    })

    it('should add https:// to bare IPv4 address', () => {
      const value = '192.168.1.1/feed'
      const expected = 'https://192.168.1.1/feed'

      expect(addMissingScheme(value)).toBe(expected)
    })
  })

  describe('URLs that should not be modified', () => {
    it('should not modify http:// URLs', () => {
      const value = 'http://example.com/feed'

      expect(addMissingScheme(value)).toBe(value)
    })

    it('should not modify https:// URLs', () => {
      const value = 'https://example.com/feed'

      expect(addMissingScheme(value)).toBe(value)
    })

    it('should not modify absolute path URLs', () => {
      const value = '/path/to/feed'

      expect(addMissingScheme(value)).toBe(value)
    })

    it('should not modify relative path URLs starting with dot', () => {
      const value = './feed.xml'

      expect(addMissingScheme(value)).toBe(value)
    })

    it('should not modify relative path URLs starting with double dot', () => {
      const value = '../feed.xml'

      expect(addMissingScheme(value)).toBe(value)
    })

    it('should handle localhost', () => {
      expect(addMissingScheme('localhost')).toBe('https://localhost')
      expect(addMissingScheme('localhost/')).toBe('https://localhost/')
      expect(addMissingScheme('localhost:3000')).toBe('https://localhost:3000')
    })
  })

  describe('invalid scheme-relative URLs', () => {
    const invalidSchemeRelativeUrls: Array<string> = [
      '//Users/file.xml',
      '//home/user/file.txt',
      '///triple-slash',
      '//singlelabel',
    ]

    it.each(invalidSchemeRelativeUrls)('should return %s unchanged', (value) => {
      expect(addMissingScheme(value)).toBe(value)
    })

    it('should handle malformed URLs gracefully', () => {
      const value = '//not valid url $#@'

      expect(addMissingScheme(value)).toBe(value)
    })
  })

  describe('additional edge cases', () => {
    it('should handle bare domain with hash', () => {
      const value = 'example.com/feed#section'
      const expected = 'https://example.com/feed#section'

      expect(addMissingScheme(value)).toBe(expected)
    })

    it('should not modify feed:// URLs', () => {
      expect(addMissingScheme('feed://example.com/rss')).toBe('feed://example.com/rss')
      expect(addMissingScheme('rss://example.com/feed')).toBe('rss://example.com/feed')
    })

    it('should handle domain with many subdomains', () => {
      const value = 'a.b.c.d.example.com/feed'
      const expected = 'https://a.b.c.d.example.com/feed'

      expect(addMissingScheme(value)).toBe(expected)
    })

    it('should handle IDN bare domain', () => {
      const value = 'münchen.de/feed'
      const expected = 'https://münchen.de/feed'

      expect(addMissingScheme(value)).toBe(expected)
    })

    it('should handle scheme-relative with query', () => {
      const value = '//example.com/feed?format=rss&page=1'
      const expected = 'https://example.com/feed?format=rss&page=1'

      expect(addMissingScheme(value)).toBe(expected)
    })

    it('should handle bare domain without path', () => {
      const value = 'example.com'
      const expected = 'https://example.com'

      expect(addMissingScheme(value)).toBe(expected)
    })

    it('should not modify mailto: URLs', () => {
      expect(addMissingScheme('mailto:test@example.com')).toBe('mailto:test@example.com')
    })

    it('should not modify data: URLs', () => {
      expect(addMissingScheme('data:text/html,<h1>Test</h1>')).toBe('data:text/html,<h1>Test</h1>')
    })

    it('should return URLs with leading whitespace unchanged', () => {
      expect(addMissingScheme(' example.com')).toBe(' example.com')
      expect(addMissingScheme('\texample.com')).toBe('\texample.com')
      expect(addMissingScheme('\nexample.com')).toBe('\nexample.com')
    })

    it('should not prefix a query or a fragment', () => {
      expect(addMissingScheme('?page=a.b')).toBe('?page=a.b')
      expect(addMissingScheme('#sec.1')).toBe('#sec.1')
    })

    it('should not read a host starting with localhost as localhost', () => {
      expect(addMissingScheme('localhosting/feed')).toBe('localhosting/feed')
    })

    it('should handle localhost in any case', () => {
      expect(addMissingScheme('LOCALHOST:3000')).toBe('https://LOCALHOST:3000')
      expect(addMissingScheme('LocalHost/feed')).toBe('https://LocalHost/feed')
    })
  })
})

describe('upgradeScheme', () => {
  describe('default (upgrade to https)', () => {
    const upgradeCases: Array<[string, string]> = [
      ['http://example.com/feed', 'https://example.com/feed'],
      ['http://example.com:8080/path?a=1#frag', 'https://example.com:8080/path?a=1#frag'],
      ['http://user:pass@example.com/', 'https://user:pass@example.com/'],
      ['http://localhost/', 'https://localhost/'],
      ['http://192.168.1.1/api', 'https://192.168.1.1/api'],
    ]

    it.each(upgradeCases)('should upgrade %s to %s', (value, expected) => {
      expect(upgradeScheme(value)).toBe(expected)
    })

    it('should be case-insensitive on the scheme', () => {
      expect(upgradeScheme('HTTP://example.com/feed')).toBe('https://example.com/feed')
      expect(upgradeScheme('Http://example.com/feed')).toBe('https://example.com/feed')
    })

    it('should only touch the leading scheme, not occurrences inside the URL', () => {
      const value = 'http://proxy.example/?target=http://other.example/page'
      const expected = 'https://proxy.example/?target=http://other.example/page'

      expect(upgradeScheme(value)).toBe(expected)
    })

    it('should drop the port that is the https default', () => {
      expect(upgradeScheme('http://example.com:443/feed')).toBe('https://example.com/feed')
    })

    it('should drop the port that was the http default', () => {
      expect(upgradeScheme('http://example.com:80/feed')).toBe('https://example.com/feed')
    })

    it('should swap the scheme of a URL that does not parse', () => {
      expect(upgradeScheme('http://example.com:99999/feed')).toBe('https://example.com:99999/feed')
    })
  })

  describe('downgrade to http', () => {
    it('should rewrite https:// to http://', () => {
      expect(upgradeScheme('https://example.com/feed', 'http')).toBe('http://example.com/feed')
    })

    it('should drop the port that was the https default', () => {
      expect(upgradeScheme('https://example.com:443/feed', 'http')).toBe('http://example.com/feed')
    })

    it('should drop the port that is the http default', () => {
      expect(upgradeScheme('https://example.com:80/feed', 'http')).toBe('http://example.com/feed')
    })

    it('should be case-insensitive on the scheme', () => {
      expect(upgradeScheme('HTTPS://example.com/feed', 'http')).toBe('http://example.com/feed')
    })

    it('should leave http:// unchanged', () => {
      expect(upgradeScheme('http://example.com/feed', 'http')).toBe('http://example.com/feed')
    })
  })

  describe('unchanged inputs', () => {
    it('should leave https:// unchanged when upgrading to https', () => {
      expect(upgradeScheme('https://example.com/feed')).toBe('https://example.com/feed')
    })

    it('should leave scheme-relative URLs unchanged', () => {
      expect(upgradeScheme('//example.com/feed')).toBe('//example.com/feed')
    })

    it('should leave non-http schemes unchanged', () => {
      expect(upgradeScheme('mailto:user@example.com')).toBe('mailto:user@example.com')
      expect(upgradeScheme('data:image/png;base64,iVBOR')).toBe('data:image/png;base64,iVBOR')
      expect(upgradeScheme('ftp://example.com/file')).toBe('ftp://example.com/file')
      expect(upgradeScheme('feed://example.com/rss.xml')).toBe('feed://example.com/rss.xml')
    })

    it('should leave bare domains and paths unchanged', () => {
      expect(upgradeScheme('example.com/feed')).toBe('example.com/feed')
      expect(upgradeScheme('/path/to/feed')).toBe('/path/to/feed')
    })

    it('should leave an empty string unchanged', () => {
      expect(upgradeScheme('')).toBe('')
    })
  })
})

describe('resolveUrl', () => {
  it('should resolve a relative path whose first segment looks like a scheme', () => {
    const value = '/hp/support'
    const base = 'https://example.com/'
    const expected = 'https://example.com/hp/support'

    expect(resolveUrl(value, base)).toBe(expected)
  })

  describe('standard HTTP/HTTPS URLs', () => {
    it('should return https URL unchanged', () => {
      const value = 'https://example.com/feed.xml'

      expect(resolveUrl(value)).toBe(value)
    })

    it('should return http URL unchanged', () => {
      const value = 'http://example.com/feed.xml'

      expect(resolveUrl(value)).toBe(value)
    })

    it('should preserve query parameters', () => {
      const value = 'https://example.com/feed?format=rss&page=1'

      expect(resolveUrl(value)).toBe(value)
    })

    it('should preserve hash fragments', () => {
      const value = 'https://example.com/feed#latest'

      expect(resolveUrl(value)).toBe(value)
    })

    it('should preserve authentication credentials', () => {
      const value = 'https://user:pass@example.com/feed.xml'

      expect(resolveUrl(value)).toBe(value)
    })

    it('should preserve credentials whose username reads as a scheme', () => {
      const value = 'https://http:secret@example.com/feed'

      expect(resolveUrl(value)).toBe(value)
    })

    it('should preserve non-standard ports', () => {
      const value = 'https://example.com:8443/feed.xml'

      expect(resolveUrl(value)).toBe(value)
    })
  })

  describe('scheme-relative URLs', () => {
    it('should inherit scheme from base URL', () => {
      const value = '//example.com/feed.xml'
      const base = 'http://other.com'
      const expected = 'http://example.com/feed.xml'

      expect(resolveUrl(value, base)).toBe(expected)
    })

    it('should return undefined for invalid scheme-relative URLs', () => {
      expect(resolveUrl('//Users/file.xml')).toBeUndefined()
      expect(resolveUrl('//intranet/feed.xml')).toBeUndefined()
    })
  })

  describe('relative URL resolution with base', () => {
    const base = 'https://example.com/blog/posts/'

    it('should resolve simple filename', () => {
      const value = 'feed.xml'
      const expected = 'https://example.com/blog/posts/feed.xml'

      expect(resolveUrl(value, base)).toBe(expected)
    })

    it('should resolve current directory reference', () => {
      const value = './feed.xml'
      const expected = 'https://example.com/blog/posts/feed.xml'

      expect(resolveUrl(value, base)).toBe(expected)
    })

    it('should resolve single parent directory', () => {
      const value = '../feed.xml'
      const expected = 'https://example.com/blog/feed.xml'

      expect(resolveUrl(value, base)).toBe(expected)
    })

    it('should resolve multiple parent directories', () => {
      const value = '../../feed.xml'
      const expected = 'https://example.com/feed.xml'

      expect(resolveUrl(value, base)).toBe(expected)
    })

    it('should resolve root-relative path', () => {
      const value = '/feed.xml'
      const expected = 'https://example.com/feed.xml'

      expect(resolveUrl(value, base)).toBe(expected)
    })

    it('should resolve query-only reference', () => {
      const value = '?format=atom'
      const expected = 'https://example.com/blog/posts/?format=atom'

      expect(resolveUrl(value, base)).toBe(expected)
    })

    it('should not modify absolute URL when base is provided', () => {
      const value = 'https://other.com/feed.xml'

      expect(resolveUrl(value, base)).toBe(value)
    })

    it('should inherit http from base when resolving relative URL', () => {
      const value = 'feed.xml'
      const expected = 'http://example.com/blog/feed.xml'

      expect(resolveUrl(value, 'http://example.com/blog/')).toBe(expected)
    })

    it('should return undefined for non-HTTP scheme when base is provided', () => {
      expect(resolveUrl('mailto:feed@example.com', base)).toBeUndefined()
      expect(resolveUrl('ftp://example.com/feed.xml', base)).toBeUndefined()
    })
  })

  describe('URL normalization', () => {
    it('should preserve path case', () => {
      const value = 'https://example.com/Blog/Feed.XML'

      expect(resolveUrl(value)).toBe(value)
    })
  })

  describe('additional edge cases', () => {
    it('should resolve fragment-only URL against base', () => {
      expect(resolveUrl('#section', 'https://example.com/page')).toBe(
        'https://example.com/page#section',
      )
    })

    it('should return undefined for invalid base URL', () => {
      const value = 'feed.xml'
      const base = 'not a valid base'

      expect(resolveUrl(value, base)).toBeUndefined()
    })

    it('should resolve an absolute URL when the base is invalid', () => {
      const value = 'https://example.com/a'
      const expected = 'https://example.com/a'

      expect(resolveUrl(value, 'not a valid base')).toBe(expected)
      expect(resolveUrl(value, '/blog/')).toBe(expected)
    })

    it('should keep a relative path spelled like a scheme on the base host', () => {
      const value = 'hp//x'
      const base = 'https://example.com/a/'
      const expected = 'https://example.com/a/hp//x'

      expect(resolveUrl(value, base)).toBe(expected)
    })

    const baseRelativeSchemeLikePaths: Array<[string, string]> = [
      ['tps//x', 'https://example.com/a/tps//x'],
      ['ttp//x', 'https://example.com/a/ttp//x'],
      ['https/./x', 'https://example.com/a/https/x'],
    ]

    it.each(baseRelativeSchemeLikePaths)(
      'should keep the scheme-like relative path %s on the base host',
      (value, expected) => {
        expect(resolveUrl(value, 'https://example.com/a/')).toBe(expected)
      },
    )

    it('should keep a path that starts with a scheme on the base host', () => {
      const value = '/http://other.com/x'
      const base = 'https://example.com/'
      const expected = 'https://example.com/http://other.com/x'

      expect(resolveUrl(value, base)).toBe(expected)
    })

    it('should return undefined for an empty or blank URL with base', () => {
      expect(resolveUrl('', 'https://example.com/post')).toBeUndefined()
      expect(resolveUrl('   ', 'https://example.com/post')).toBeUndefined()
    })

    it('should handle double-encoded characters', () => {
      const value = 'https://example.com/path%2520with%2520spaces'

      expect(resolveUrl(value)).toBe(value)
    })

    it('should handle URLs with special query characters', () => {
      const value = 'https://example.com/feed?q=hello%20world&tag=%23test'

      expect(resolveUrl(value)).toBe(value)
    })

    it('should handle URL with empty path segments', () => {
      const value = 'https://example.com//feed//rss.xml'

      expect(resolveUrl(value)).toBe(value)
    })
  })

  describe('invalid and rejected inputs', () => {
    it('should return undefined for empty string', () => {
      expect(resolveUrl('')).toBeUndefined()
    })

    it('should return undefined for whitespace only', () => {
      expect(resolveUrl('   ')).toBeUndefined()
    })

    it('should return undefined for relative path without base', () => {
      expect(resolveUrl('path/to/feed')).toBeUndefined()
      expect(resolveUrl('path/to/feed.xml')).toBeUndefined()
    })

    it('should return undefined for ftp:// scheme', () => {
      expect(resolveUrl('ftp://example.com/feed.xml')).toBeUndefined()
    })

    it('should return undefined for mailto: scheme', () => {
      expect(resolveUrl('mailto:feed@example.com')).toBeUndefined()
    })

    it('should return undefined for tel: scheme', () => {
      expect(resolveUrl('tel:+1234567890')).toBeUndefined()
    })

    it('should return undefined for javascript: scheme', () => {
      expect(resolveUrl('javascript:alert(1)')).toBeUndefined()
    })

    it('should return undefined for data: scheme', () => {
      expect(resolveUrl('data:text/xml,<feed/>')).toBeUndefined()
    })

    it('should return undefined for file:// scheme', () => {
      expect(resolveUrl('file:///etc/passwd')).toBeUndefined()
    })

    it('should return undefined for malformed URL', () => {
      expect(resolveUrl('not a valid url')).toBeUndefined()
    })

    it('should return undefined for scheme only', () => {
      expect(resolveUrl('https://')).toBeUndefined()
    })

    it('should return undefined for fragment-only URL', () => {
      expect(resolveUrl('#section')).toBeUndefined()
    })

    it('should resolve fragment-only URL against base without path', () => {
      expect(resolveUrl('#section', 'https://example.com')).toBe('https://example.com/#section')
    })

    it('should return undefined for bare fragment', () => {
      expect(resolveUrl('#')).toBeUndefined()
    })

    it('should resolve fragment-only URL against base with path', () => {
      expect(resolveUrl('#top', 'https://example.com/page')).toBe('https://example.com/page#top')
    })
  })

  describe('edge cases', () => {
    it('should return undefined for a lone U+0085', () => {
      const value = '\u0085'
      const base = 'https://example.com/'

      expect(resolveUrl(value, base)).toBeUndefined()
    })

    it('should preserve trailing dot in hostname', () => {
      const value = 'https://example.com./feed'

      expect(resolveUrl(value)).toBe(value)
    })

    it('should preserve empty path segments', () => {
      const value = 'https://example.com///feed///rss'

      expect(resolveUrl(value)).toBe(value)
    })

    it('should handle special characters in path and query', () => {
      expect(resolveUrl('https://example.com/user@domain/feed')).toBe(
        'https://example.com/user@domain/feed',
      )
      expect(resolveUrl('https://example.com/time:12:30/feed')).toBe(
        'https://example.com/time:12:30/feed',
      )
      expect(resolveUrl('https://example.com/feed[1]/rss')).toBe('https://example.com/feed[1]/rss')
      expect(resolveUrl('https://example.com/feed?filter=a|b')).toBe(
        'https://example.com/feed?filter=a|b',
      )
    })
  })

  it('should return an absolute url as written', () => {
    const value = 'https://EXAMPLE.com:443/a/../b c'

    expect(resolveUrl(value)).toBe(value)
  })

  it('should return an absolute url as written when a base is given', () => {
    const value = 'https://example.org/a b'
    const base = 'https://example.com/'

    expect(resolveUrl(value, base)).toBe(value)
  })

  it('should resolve a scheme with a single slash against the base host', () => {
    const value = 'https:/example.org/1'
    const base = 'https://example.com/a/'
    const expected = 'https://example.com/example.org/1'

    expect(resolveUrl(value, base)).toBe(expected)
  })

  it('should resolve an absolute url when the base is invalid', () => {
    const value = 'https://example.org/feed'

    expect(resolveUrl(value, 'not a url')).toBe(value)
  })

  it('should return undefined for a scheme-relative url without a base', () => {
    expect(resolveUrl('//example.com/feed')).toBeUndefined()
  })

  it('should return undefined for a bare domain', () => {
    expect(resolveUrl('example.com/feed')).toBeUndefined()
  })

  it('should return undefined for a misspelled scheme', () => {
    expect(resolveUrl('httpss://example.com/feed')).toBeUndefined()
  })

  it('should return undefined for a whitespace-only url', () => {
    expect(resolveUrl('  ', 'https://example.com/')).toBeUndefined()
  })
})

describe('repairUrl', () => {
  const nonHttpBaseCases: Array<[string, string]> = [
    ['feed.xml', 'file:///srv/site/index.html'],
    ['readme.txt', 'ftp://example.com/pub/index.html'],
  ]

  it.each(nonHttpBaseCases)(
    'should keep a relative file on a base that is not http (%s on %s)',
    (value, baseUrl) => {
      expect(repairUrl(value, baseUrl)).toBe(value)
    },
  )

  const nonHttpBaseHostCases: Array<[string, string, string]> = [
    ['//cdn.example.com/a.jpg', 'file:///srv/site/index.html', 'https://cdn.example.com/a.jpg'],
    ['//cdn.example.com/a.jpg', 'ftp://example.com/pub/', 'https://cdn.example.com/a.jpg'],
    ['localhost:8080/feed', 'localhost:8080/index', 'https://localhost:8080/feed'],
  ]

  it.each(nonHttpBaseHostCases)(
    'should add the scheme to a host on a base that is not http (%s on %s)',
    (value, baseUrl, expected) => {
      expect(repairUrl(value, baseUrl)).toBe(expected)
    },
  )

  const wwwBeforeSchemeUrls: Array<string> = [
    'www.http://www.example.com/a',
    'www.https://example.com/a',
  ]

  it.each(wwwBeforeSchemeUrls)('should keep a full url behind a www prefix (%s)', (value) => {
    const baseUrl = 'https://example.org/blog/'

    expect(repairUrl(value, baseUrl)).toBe(value)
  })

  it('should drop a tab or a line break inside a url, as the url parser does', () => {
    const value = 'https://example.com/a\tb\r\nc'
    const expected = 'https://example.com/abc'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode a reference split by a line break', () => {
    const value = 'https://example.com/?a=1&\namp;b=2'
    const expected = 'https://example.com/?a=1&b=2'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop a line break that continues a script string with its backslash', () => {
    const value = 'https:\\/\\/example.com\\/a\\\nb'
    const expected = 'https://example.com/ab'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop a line break written as a reference', () => {
    const value = 'https://example.com/a&#10;b'
    const expected = 'https://example.com/ab'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop an encoded space in front of a scheme', () => {
    const value = '%20https://example.com/a'
    const baseUrl = 'https://example.org/blog/'
    const expected = 'https://example.com/a'

    expect(repairUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop an encoded space in front of a scheme without a base', () => {
    const value = '%20https://example.com/a'
    const expected = 'https://example.com/a'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep an encoded character at the end of a path', () => {
    const value = 'https://example.com/entry/stay01%E2%81%A0'

    expect(repairUrl(value)).toBe(value)
  })

  it('should drop an encoded space in front of a scheme with one slash', () => {
    const value = '%20https:/example.com'
    const baseUrl = 'https://example.org/blog/'
    const expected = 'https://example.com'

    expect(repairUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop an encoded space in front of a url escaped whole', () => {
    const value = '%20https%3A%2F%2Fexample.com%2Fa'
    const baseUrl = 'https://example.org/blog/'
    const expected = 'https://example.com/a'

    expect(repairUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop an encoded space in front of a feed scheme', () => {
    const value = '%20feed:https://example.com/a'
    const baseUrl = 'https://example.org/blog/'
    const expected = 'https://example.com/a'

    expect(repairUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop an encoded space in front of a scheme missing its colon', () => {
    const value = '%20https//example.com/a'
    const baseUrl = 'https://example.org/blog/'
    const expected = 'https://example.com/a'

    expect(repairUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop double quotes around a url', () => {
    const value = '"https://example.com/a"'
    const baseUrl = 'https://example.org/blog/post'
    const expected = 'https://example.com/a'

    expect(repairUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop double quotes around a url with no base', () => {
    const value = '"https://example.com/a"'
    const expected = 'https://example.com/a'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop double quotes written as references around a url', () => {
    const value = '&quot;https://example.com/a?b=1&amp;c=2&quot;'
    const expected = 'https://example.com/a?b=1&c=2'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop apostrophes around a url', () => {
    const value = "'https://example.com/a'"
    const expected = 'https://example.com/a'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop backslash-escaped quotes around a url', () => {
    const value = String.raw`\"https://example.com/a\"`
    const expected = 'https://example.com/a'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop escaped quotes around a url escaped for JSON', () => {
    const value = String.raw`\"https:\/\/example.com\/a\"`
    const expected = 'https://example.com/a'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop curly quotes around a url', () => {
    const value = '”https://example.com/a”'
    const expected = 'https://example.com/a'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop a curly quote and a prime around a url', () => {
    const value = '”https://example.com/1″'
    const expected = 'https://example.com/1'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop percent-encoded quotes around a url', () => {
    const value = '%22https://example.com/a%22'
    const expected = 'https://example.com/a'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop percent-encoded curly quotes around a url', () => {
    const value = '%E2%80%9Dhttps://example.com/a%E2%80%9D'
    const expected = 'https://example.com/a'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop quotes around a url with an encoded colon', () => {
    const value = '%E2%80%9Dhttps%3A//example.com/a%E2%80%9D'
    const expected = 'https://example.com/a'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop quotes around a scheme-relative url', () => {
    const value = '"//example.com/a"'
    const baseUrl = 'https://example.org/blog/post'
    const expected = '//example.com/a'

    expect(repairUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop a closing quote with the slash of a self-closing tag', () => {
    const value = '”https://example.com/a.png”/'
    const expected = 'https://example.com/a.png'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep a url with only an opening quote', () => {
    const value = '"https://example.com/a'

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a url with only a closing quote', () => {
    const value = 'https://example.com/a"'

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a quoted url with a quote inside', () => {
    const value = '"https://example.com/a?href=" + url + "&b=1"'

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a quoted url with an encoded quote inside', () => {
    const value = '%22https://example.com/a%22%20title=%22A%22'

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep quotes around a relative path', () => {
    const value = '"images/a.png"'
    const baseUrl = 'https://example.org/blog/post'

    expect(repairUrl(value, baseUrl)).toBe(value)
  })

  it('should drop a long run of backslashes in front of both quotes around a url', () => {
    const value = `${'\\'.repeat(200_000)}"https://example.com/a${'\\'.repeat(200_000)}"`
    const expected = 'https://example.com/a'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop quotes around a url with a long run of backslashes inside', () => {
    const value = `"https://example.com/${'\\'.repeat(200_000)}a"`

    expect(repairUrl(value)).toBe(`https://example.com/${'\\'.repeat(200_000)}a`)
  })

  it('should repair a scheme with a semicolon for its colon', () => {
    const value = 'https;//example.com/a'
    const baseUrl = 'https://example.org/blog/post'
    const expected = 'https://example.com/a'

    expect(repairUrl(value, baseUrl)).toBe(expected)
  })

  it('should repair a scheme with a semicolon for its colon with no base', () => {
    const value = 'http;//example.com/a'
    const expected = 'http://example.com/a'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop a second scheme in front of one with a semicolon', () => {
    const value = 'http://https;//example.com/a'
    const baseUrl = 'https://example.org/blog/post'
    const expected = 'https://example.com/a'

    expect(repairUrl(value, baseUrl)).toBe(expected)
  })

  it('should keep a relative path that opens with a semicolon parameter', () => {
    const value = 'http;v=1/a'
    const baseUrl = 'https://example.org/blog/post'

    expect(repairUrl(value, baseUrl)).toBe(value)
  })

  it('should keep a semicolon in a path', () => {
    const value = 'https://example.com/a;v=1//b'

    expect(repairUrl(value)).toBe(value)
  })

  it('should repair a scheme behind a long run of semicolons', () => {
    const value = `https${';'.repeat(200_000)}//example.com/a`
    const expected = 'https://example.com/a'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop a second doubled scheme the first repair uncovers', () => {
    const value = 'http://http://http://example.com/a'
    const expected = 'http://example.com/a'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop a site address in front of a full url on the same host', () => {
    const value = 'http://example.comhttps://example.com/feed'
    const expected = 'https://example.com/feed'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop a site address in front of a full url with a base', () => {
    const value = 'http://example.comhttps://example.com/feed'
    const baseUrl = 'https://example.org/blog/'
    const expected = 'https://example.com/feed'

    expect(repairUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop a scheme-relative site address in front of a full url', () => {
    const value = '//example.comhttps://example.com/a.jpg'
    const expected = 'https://example.com/a.jpg'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop a www site address in front of a url without www', () => {
    const value = 'http://www.example.comhttp://example.com/a.jpg'
    const expected = 'http://example.com/a.jpg'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop a site address in front of a url with www', () => {
    const value = 'http://example.comhttp://www.example.com/a.jpg'
    const expected = 'http://www.example.com/a.jpg'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop a site address spelled in another case', () => {
    const value = 'http://Example.comhttp://example.com/a.jpg'
    const expected = 'http://example.com/a.jpg'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop a site address in front of a url missing its colon', () => {
    const value = 'https://example.comhttps//example.com/a'
    const expected = 'https://example.com/a'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop a site address in front of a url with an encoded colon', () => {
    const value = 'https://example.comhttps%3A//example.com/a'
    const expected = 'https://example.com/a'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop a site address in front of a url with one slash after its scheme', () => {
    const value = 'https://example.comhttps:/example.com/a'
    const expected = 'https://example.com/a'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop a site address in front of a url with a port', () => {
    const value = 'http://example.comhttps://example.com:8443/a'
    const expected = 'https://example.com:8443/a'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop a site address in front of a url with no path', () => {
    const value = 'http://example.comhttps://example.com'
    const expected = 'https://example.com'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop a site address written twice in front of a full url', () => {
    const value = 'http://example.comhttp://example.comhttp://example.com/a.png'
    const expected = 'http://example.com/a.png'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop a site address in front of a url with a query and no path', () => {
    const value = 'https://example.comhttps://example.com?ref=newsletter'
    const expected = 'https://example.com?ref=newsletter'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should drop a site address in front of a url with a fragment and no path', () => {
    const value = 'https://example.comhttp://example.com#comment-1377'
    const expected = 'http://example.com#comment-1377'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should lowercase the scheme behind a dropped site address', () => {
    const value = 'https://example.comHTTPS://example.com/a'
    const expected = 'https://example.com/a'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep a site address with a username in front of a full url', () => {
    const value = 'http://golf@example.comhttp//golf@example.com'

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a host in front of a url whose username is that host', () => {
    const value = 'http://example.comhttps//example.com:pw@example.org/a'

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a repeated host inside a path', () => {
    const value = 'https://example.org/go/http://example.comhttps://example.com/a'

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a repeated host inside a query', () => {
    const value = 'https://example.org/?url=http://example.comhttps://example.com/a'

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a host in front of a url on another host', () => {
    const value = 'http://example.comhttps//example.org/feed'

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a host in front of a url whose host only starts the same', () => {
    const value = 'http://example.comhttps//example.community/feed'

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a host without a dot that ends in http', () => {
    const value = 'http://apphttp/app'

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a long host of repeated schemes as written', () => {
    const value = `https://${'a.http'.repeat(200_000)}/`

    expect(repairUrl(value)).toBe(value)
  })

  it('should drop junk opening the host of a scheme-relative url with a base', () => {
    const value = '//=example.com/a'
    const baseUrl = 'https://example.org/blog/'
    const expected = 'https://example.com/a'

    expect(repairUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop junk closing a host behind three slashes with a base', () => {
    const value = '///example.com,/a'
    const baseUrl = 'https://example.org/blog/'
    const expected = 'https://example.com/a'

    expect(repairUrl(value, baseUrl)).toBe(expected)
  })

  it('should drop junk opening a host behind a control character with a base', () => {
    const value = '\u0001//=example.com/a'
    const baseUrl = 'https://example.org/blog/'
    const expected = 'https://example.com/a'

    expect(repairUrl(value, baseUrl)).toBe(expected)
  })

  it('should keep a url that ten passes do not settle as written', () => {
    const value = `${'http://'.repeat(100_000)}http://example.com/a`

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a scheme-relative url with a sound host as written with a base', () => {
    const value = '//example.com/a b'
    const baseUrl = 'https://example.org/blog/'
    const expected = '//example.com/a b'

    expect(repairUrl(value, baseUrl)).toBe(expected)
  })

  const noBaseBareValues = [
    'example.com/feed',
    'www.example.com/feed',
    'example.com:8080/feed',
    'feed.xml',
    'index.php/feed',
  ]

  it.each(noBaseBareValues)('should keep %s as written with no base', (value) => {
    expect(repairUrl(value)).toBe(value)
  })

  it('should drop the empty port of a bare www host', () => {
    const value = 'www.example.com:/ep.mp3'
    const base = 'https://example.org/'
    const expected = 'https://www.example.com/ep.mp3'

    expect(repairUrl(value, base)).toBe(expected)
  })

  it('should keep a bare host with only a password as written with no base', () => {
    const value = ':secret@example.com/feed'

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a file name before a sentence period as written with no base', () => {
    const value = 'feed.xml.'

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a bare host with userinfo as written with no base', () => {
    const value = 'me@example.com'

    expect(repairUrl(value)).toBe(value)
  })

  const noBaseNonHostValues = [
    'index.php/feed',
    'feed.xml',
    'blog.html/rss',
    'v1.2/feed.xml',
    'clip-1280x720.mp4',
    'notes.txt',
    '192.168.1.1/feed',
    'localhost:3000/feed',
    ',example.com/feed',
  ]

  it.each(noBaseNonHostValues)('should keep %s as written with no base', (value) => {
    expect(repairUrl(value)).toBe(value)
  })

  it('should add a scheme to a protocol-relative url with no base', () => {
    const value = '//example.com/feed'
    const expected = 'https://example.com/feed'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should repair a scheme missing its colon with no base', () => {
    const value = 'http//example.com/feed'
    const expected = 'http://example.com/feed'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep an encoded space opening a relative path with a base', () => {
    const value = '%20www.example.com/ep.mp3'
    const baseUrl = 'https://example.org/blog/'
    const expected = '%20www.example.com/ep.mp3'

    expect(repairUrl(value, baseUrl)).toBe(expected)
  })

  it('should keep an encoded space opening a path', () => {
    const value = '%20/ep.mp3'
    const expected = '%20/ep.mp3'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep a dotted scheme with a path', () => {
    const value = 'com.example.app:/callback'
    const expected = 'com.example.app:/callback'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep a working url with a www host', () => {
    const value = 'https://www.example.com/ep.mp3'
    const expected = 'https://www.example.com/ep.mp3'

    expect(repairUrl(value)).toBe(expected)
  })

  const blankEdgeCases = [
    [' htp://example.com/feed ', 'http://example.com/feed'],
    [' feed://example.com/feed ', 'https://example.com/feed'],
    [' //example.com/feed ', 'https://example.com/feed'],
    ['\thttp:example.com/feed ', 'http://example.com/feed'],
    ['\u0085https://example.org/feed\u0085', 'https://example.org/feed'],
  ]

  it.each(blankEdgeCases)('should repair a url with blank edges (%s)', (value, expected) => {
    expect(repairUrl(value)).toBe(expected)
  })

  const entityCases = [
    ['https://example.com/feed?a=1&amp;b=2&amp;c=3', 'https://example.com/feed?a=1&b=2&c=3'],
    ['https://example.com/feed&#x3F;query=1', 'https://example.com/feed?query=1'],
    ['https://example.com/feed?q=a&lt;b', 'https://example.com/feed?q=a<b'],
    ['https://example.com/caf&eacute;', 'https://example.com/café'],
  ]

  it.each(entityCases)('should decode one level of entities (%s)', (value, expected) => {
    expect(repairUrl(value)).toBe(expected)
  })

  it('should fix an ampersand escaped twice', () => {
    const value = 'https://example.com/feed?a=1&amp;amp;b=2'
    const expected = 'https://example.com/feed?a=1&b=2'

    expect(repairUrl(value)).toBe(expected)
  })

  const feedSchemeCases = [
    ['feed://example.com/rss.xml', 'https://example.com/rss.xml'],
    ['feed:https://example.com/rss.xml', 'https://example.com/rss.xml'],
    ['rss://example.com/feed.xml', 'https://example.com/feed.xml'],
    ['feed:https://example.com/feed?x=1&amp;y=2', 'https://example.com/feed?x=1&y=2'],
  ]

  it.each(feedSchemeCases)('should convert a feed scheme (%s)', (value, expected) => {
    expect(repairUrl(value)).toBe(expected)
  })

  it('should read a folder after a one-slash scheme as a path on the base', () => {
    const value = 'https:/blog/post'
    const expected = '/blog/post'

    expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
  })

  it('should read a folder after a one-slash scheme as a path when the base has another scheme', () => {
    const value = 'http:/blog/post'
    const expected = '/blog/post'

    expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
  })

  it('should read a query after a one-slash scheme as a query on the base', () => {
    const value = 'http:/?p=1'
    const expected = '/?p=1'

    expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
  })

  it('should read a name with a dot after a one-slash scheme as the host', () => {
    const value = 'https:/example.org/post'
    const expected = 'https://example.org/post'

    expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
  })

  it('should read localhost after a one-slash scheme as the host', () => {
    const value = 'https:/localhost/post'
    const expected = 'https://localhost/post'

    expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
  })

  it('should read a name with a port after a one-slash scheme as the host', () => {
    const value = 'https:/myhost:3000/post'
    const expected = 'https://myhost:3000/post'

    expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
  })

  it('should read a folder spelled with the letters of a scheme as a path on the base', () => {
    const value = 'https:/pt/post'
    const expected = '/pt/post'

    expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
  })

  it('should read a folder with an escaped space after a one-slash scheme as a path on the base', () => {
    const value = 'https:/my%20blog/post'
    const expected = '/my%20blog/post'

    expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
  })

  it('should not read an escaped line break after a one-slash scheme as a folder', () => {
    const value = 'http:/%0A/www.example.org/post'
    const expected = 'http://%0A/www.example.org/post'

    expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
  })

  const escapedBlankCases = [
    ['http:/%C2%A0https//www.example.org/post', 'https://www.example.org/post'],
    ['http:/%E2%80%8B/www.example.org/post', 'http://%E2%80%8B/www.example.org/post'],
    ['http:/%E2%81%A0/www.example.org/post', 'http://%E2%81%A0/www.example.org/post'],
  ]

  it.each(escapedBlankCases)(
    'should not read an escaped blank after a one-slash scheme as a folder (%s)',
    (value, expected) => {
      expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
    },
  )

  it('should not read a zero-width space after a one-slash scheme as a folder', () => {
    const value = 'http:/\u200b/\u200bwww.\u200bexample.\u200borg/post'
    const expected = 'http://\u200b/\u200bwww.\u200bexample.\u200borg/post'

    expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
  })

  it('should read www after a one-slash scheme as the start of the host', () => {
    const value = 'http:/www/example.org/post'
    const expected = 'http://www.example.org/post'

    expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
  })

  const repeatedSchemeCases = [
    ['https:/http/www.example.org/post', 'http://www.example.org/post'],
    ['http:/https/www.example.org/post', 'https://www.example.org/post'],
  ]

  it.each(repeatedSchemeCases)(
    'should read a second scheme after a one-slash scheme as the scheme (%s)',
    (value, expected) => {
      expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
    },
  )

  const wideDotCases = [
    ['https:/example。org/post', 'https://example。org/post'],
    ['https:/example．org/post', 'https://example．org/post'],
    ['https:/example｡org/post', 'https://example｡org/post'],
  ]

  it.each(wideDotCases)(
    'should read a name with a full-width dot after a one-slash scheme as the host (%s)',
    (value, expected) => {
      expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
    },
  )

  const folderStartCases = [
    ['https:/2024/post', '/2024/post'],
    ['https:/%C3%A9t%C3%A9/post', '/%C3%A9t%C3%A9/post'],
    ['https:/_blog/post', '/_blog/post'],
    ['https:/~alice/post', '/~alice/post'],
    ['https:/-blog/post', '/-blog/post'],
  ]

  it.each(folderStartCases)(
    'should read a folder that starts with no letter as a path on the base (%s)',
    (value, expected) => {
      expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
    },
  )

  const folderEndCases = [
    ['https:/blog', '/blog'],
    ['https:/blog?p=1', '/blog?p=1'],
    ['https:/blog#top', '/blog#top'],
  ]

  it.each(folderEndCases)(
    'should read a folder with no slash after it as a path (%s)',
    (value, expected) => {
      expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
    },
  )

  it('should read a folder after an uppercase one-slash scheme as a path on the base', () => {
    const value = 'HTTPS:/blog/post'
    const expected = '/blog/post'

    expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
  })

  it('should read the name of a bare base host after a one-slash scheme as the host', () => {
    const value = 'http:/nas/feed'
    const expected = 'http://nas/feed'

    expect(repairUrl(value, 'http://nas/')).toBe(expected)
  })

  it('should read a second misspelled scheme after a one-slash scheme as the scheme', () => {
    const value = 'http:/ttps//example.org/post'
    const expected = 'https://example.org/post'

    expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
  })

  it('should read an escaped space after a one-slash scheme as junk before the host', () => {
    const value = 'http:/%20https//www.example.org/post'
    const expected = 'https://www.example.org/post'

    expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
  })

  it('should read a host with an escaped dot after a one-slash scheme as the host', () => {
    const value = 'https:/example%2Eorg/post'
    const expected = 'https://example%2Eorg/post'

    expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
  })

  it('should read a username after a one-slash scheme as part of the host', () => {
    const value = 'https:/alice@localhost/post'
    const expected = 'https://alice@localhost/post'

    expect(repairUrl(value, 'https://example.com/feed')).toBe(expected)
  })

  it('should read a folder after a one-slash scheme as the host with a base that is no url', () => {
    const value = 'https:/blog/post'
    const expected = 'https://blog/post'

    expect(repairUrl(value, '/blog/')).toBe(expected)
  })

  it('should read a folder after a one-slash scheme as the host without a base', () => {
    const value = 'https:/blog/post'
    const expected = 'https://blog/post'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should convert a feed scheme when a base is given', () => {
    const value = 'feed://other.com/feed.xml'
    const base = 'https://example.com/'
    const expected = 'https://other.com/feed.xml'

    expect(repairUrl(value, base)).toBe(expected)
  })

  it('should fix an exact scheme missing its colon against a base', () => {
    const value = 'http//example.org/feed'
    const base = 'https://example.com/a/'
    const expected = 'http://example.org/feed'

    expect(repairUrl(value, base)).toBe(expected)
  })

  it('should unescape a url escaped for a JavaScript string', () => {
    const value = String.raw`http\:\/\/www.example.com\/Browse\/Instruments\/PianoKeyboard.aspx`
    const expected = 'http://www.example.com/Browse/Instruments/PianoKeyboard.aspx'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should unescape the query of a url escaped for a JavaScript string', () => {
    const value = String.raw`http\:\/\/www.example.com\/Search\/SearchResults.aspx\?q\=\%22Grand\+Duets\%22\&type\=All`
    const expected = 'http://www.example.com/Search/SearchResults.aspx?q=%22Grand+Duets%22&type=All'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should unescape a url escaped for JSON', () => {
    const value = String.raw`https:\/\/blog.example.com\/2023\/10\/23\/post\/`
    const expected = 'https://blog.example.com/2023/10/23/post/'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode a code unit escape in a url escaped for JSON', () => {
    const value = String.raw`http:\/\/example.com\/wp-content\/uploads\/2022\/12\/\u0438\u0437\u043e-300x158.png`
    const expected = 'http://example.com/wp-content/uploads/2022/12/изо-300x158.png'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode an ampersand escaped for JSON in a query', () => {
    const value = String.raw`https://example.com/photo.jpg?w=300\u0026h=200`
    const expected = 'https://example.com/photo.jpg?w=300&h=200'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode an equals sign escaped for JSON in a query', () => {
    const value = String.raw`https://example.com/photo.jpg?w\u003d300`
    const expected = 'https://example.com/photo.jpg?w=300'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode an equals sign escaped for JSON in upper case', () => {
    const value = String.raw`https://example.com/photo.jpg?w\u003D300`
    const expected = 'https://example.com/photo.jpg?w=300'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode an ampersand escaped for JSON in a path', () => {
    const value = String.raw`https://example.com/embed/a1\u0026t=78s`
    const expected = 'https://example.com/embed/a1&t=78s'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode an equals sign escaped for JSON in a path', () => {
    const value = String.raw`https://example.com/photo\u003ds320.jpg`
    const expected = 'https://example.com/photo=s320.jpg'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode an ampersand escaped twice for JSON', () => {
    const value = String.raw`https://example.com/photo.jpg?w=300\\u0026h=200`
    const expected = 'https://example.com/photo.jpg?w=300&h=200'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode a JSON escape whose backslash is a yen sign', () => {
    const value = 'https://example.com/photo.jpg?w=300¥u0026h=200'
    const expected = 'https://example.com/photo.jpg?w=300&h=200'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode a reference written behind an ampersand escaped for JSON', () => {
    const value = String.raw`https://example.com/photo.jpg?w=300\u0026amp;h=200`
    const expected = 'https://example.com/photo.jpg?w=300&h=200'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode an ampersand escaped for JSON in a url escaped whole', () => {
    const value = String.raw`https%3A%2F%2Fexample.com%2Fa%3Fx%3D1\u0026y%3D2`
    const expected = 'https://example.com/a?x=1&y=2'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode an ampersand escaped for JSON in a url starting with a slash', () => {
    const value = String.raw`/a\u0026b=1`
    const expected = '/a&b=1'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode an accented letter escaped for JSON in a path', () => {
    const value = String.raw`https://example.com/recipes/jus-de-p\u00eaches.html`
    const expected = 'https://example.com/recipes/jus-de-pêches.html'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode a letter outside Latin escaped for JSON in a path', () => {
    const value = String.raw`https://example.com/a/S\u0403hapter`
    const expected = 'https://example.com/a/SЃhapter'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode an apostrophe escaped for JSON in a path', () => {
    const value = String.raw`https://example.com/images/zemel\u0027nyj.png`
    const expected = "https://example.com/images/zemel'nyj.png"

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode an ampersand escaped for a script', () => {
    const value = String.raw`https://example.com/maps?f=q\x26hl=en`
    const expected = 'https://example.com/maps?f=q&hl=en'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode an equals sign escaped for a script', () => {
    const value = String.raw`https://example.com/file?name\x3dad1063838.pdf`
    const expected = 'https://example.com/file?name=ad1063838.pdf'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode a script escape in upper case', () => {
    const value = String.raw`https://example.com/file?name\x3Dad1063838.pdf`
    const expected = 'https://example.com/file?name=ad1063838.pdf'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode an apostrophe escaped for a script in a path', () => {
    const value = String.raw`https://example.com/images/schindler\x27s-list.jpg`
    const expected = "https://example.com/images/schindler's-list.jpg"

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode a script escape in a url escaped for JSON', () => {
    const value = String.raw`https:\/\/example.com\/a?b=1\x26c=2`
    const expected = 'https://example.com/a?b=1&c=2'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should unescape a url whose scheme slashes are code units', () => {
    const value = String.raw`https:\u002f\u002fexample.com\u002fa\u002fb.aspx?c=4\u0026d=1`
    const expected = 'https://example.com/a/b.aspx?c=4&d=1'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should unescape a url escaped for JSON behind a second scheme', () => {
    const value = String.raw`http://https:\u002F\u002Fexample.com\u002Fa\u002Fb.m4a`
    const expected = 'https://example.com/a/b.m4a'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode an escaped letter in a url with lost percent signs and two readings', () => {
    const value = String.raw`https3A2F2Fexample.com2Fa?q=caf\u00e9`
    const expected = 'https3A2F2Fexample.com2Fa?q=café'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep a script escape right behind the host', () => {
    const value = String.raw`https://example.com\x26a=1`

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep an invisible character escaped for JSON right behind the host', () => {
    const value = String.raw`https://example.com\u200B/path`

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a control character escaped for JSON', () => {
    const value = String.raw`https://example.com/a\u000D\u000Ab`

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a script escape of a control character', () => {
    const value = String.raw`https://example.com/svg.image?x2\\x11`

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a script escape past ASCII', () => {
    const value = String.raw`https://example.com/search?q=\xA1`

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a percent sign escaped for JSON', () => {
    const value = String.raw`https://example.com/a?b=1\u00253D`

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a percent sign escaped for a script', () => {
    const value = String.raw`https://example.com/a?b=1\x253D`

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a backslash escaped for JSON', () => {
    const value = String.raw`https://example.com/a\u005cu0026b`

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a yen sign escaped for JSON', () => {
    const value = String.raw`https://example.com/a\u00a5u0026b`

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a space escaped for JSON', () => {
    const value = String.raw`https://example.com/a?b=c\u0020d`

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep an emoji escaped for JSON as a surrogate pair', () => {
    const value = String.raw`https://example.com/a\ud83d\ude00b`

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep an ampersand escaped for JSON right behind the host', () => {
    const value = String.raw`https://example.com\u0026sa=D\u0026ust=1575509827638000`

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a letter escaped for JSON right behind a host with no scheme', () => {
    const value = String.raw`example.com\u0061bc/x`

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep an equals sign escaped for JSON in front of an at sign', () => {
    const value = String.raw`https://example.com\u003d@example.org/a`

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep an escape right behind the host when the scheme is repaired', () => {
    const value = String.raw`feed:https://example.com\u003d@example.org/a`
    const expected = String.raw`https://example.com\u003d@example.org/a`

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode an escaped ampersand in a url with a backslash behind its host', () => {
    const value = String.raw`https://example.com\a?b=1\u0026c=2`
    const expected = String.raw`https://example.com\a?b=1&c=2`

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep a scheme followed by a long run of backslashes', () => {
    const value = `ftp:${'\\'.repeat(200_000)}a`

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a folder named like an escape in upper case', () => {
    const value = String.raw`https://example.com/images\U0026.jpg`

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a yen sign in a query', () => {
    const value = 'https://example.com/items?price=¥500'

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a yen sign in a path', () => {
    const value = 'https://example.com/¥1000/'

    expect(repairUrl(value)).toBe(value)
  })

  it('should decode another character behind a yen sign', () => {
    const value = 'https://example.com/a¥u0041'
    const expected = 'https://example.com/aA'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep a code unit of an ampersand with no backslash', () => {
    const value = 'https://example.com/menu0026.png'

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a code unit of an ampersand behind a slash', () => {
    const value = 'https://example.com/a/u0026'

    expect(repairUrl(value)).toBe(value)
  })

  it('should repair a long run of backslashes with no escape behind it', () => {
    const value = `https://example.com/${'\\'.repeat(200_000)}`

    expect(repairUrl(value)).toBe(value)
  })

  it('should repair a long run of yen signs with no escape behind it', () => {
    const value = `https://example.com/${'¥'.repeat(200_000)}`

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a backslash in a url whose scheme is not escaped', () => {
    const value = String.raw`https://example.com/a\/b`

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep a control character of a url escaped whole escaped', () => {
    const value = 'https%3A%2F%2Fexample.com%2Fa%00b%0D%0Ac'
    const expected = 'https://example.com/a%00b%0D%0Ac'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode a url escaped whole', () => {
    const value = 'http%3A%2F%2Fexample.com%2Findex.php%3Froute%3Dproduct%26path%3D60'
    const expected = 'http://example.com/index.php?route=product&path=60'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode a url escaped whole when a base is given', () => {
    const value = 'https%3A%2F%2Fmedia.example.com%2Fep.mp3'
    const base = 'https://example.org/feed/'
    const expected = 'https://media.example.com/ep.mp3'

    expect(repairUrl(value, base)).toBe(expected)
  })

  it('should decode a url whose slashes are escaped and colon is not', () => {
    const value = 'https:%2F%2Fexample.com%2Ffeed'
    const expected = 'https://example.com/feed'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode one level of a url escaped whole', () => {
    const value = 'https%3A%2F%2Fexample.com%2Fsearch%3Fq%3Da%2526b'
    const expected = 'https://example.com/search?q=a%26b'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep the escapes of a query added to a url escaped whole', () => {
    const value = 'https%3A%2F%2Fexample.com%2Fsearch?q=a%26b'
    const expected = 'https://example.com/search?q=a%26b'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep the escapes of a param added to a url escaped whole', () => {
    const value = 'https%3A%2F%2Fexample.com%2Fsearch%3Fq%3Da&title=R%26B'
    const expected = 'https://example.com/search?q=a&title=R%26B'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode a url escaped from the slash behind its host', () => {
    const value = 'https://example.com%2Fshow%2Fep.mp3%3Fa%3Db'
    const expected = 'https://example.com/show/ep.mp3?a=b'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode a url escaped behind its host when a base is given', () => {
    const value = 'https://example.com%2Fshow%2Fep.mp3'
    const base = 'https://example.org/feed/'
    const expected = 'https://example.com/show/ep.mp3'

    expect(repairUrl(value, base)).toBe(expected)
  })

  it('should decode a url escaped from the question mark behind its host', () => {
    const value = 'https://example.com%3Fid%3D1'
    const expected = 'https://example.com?id=1'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode a url escaped from the hash behind its host', () => {
    const value = 'https://example.com%23about'
    const expected = 'https://example.com#about'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode a scheme-relative url escaped behind its host', () => {
    const value = '//example.com%2Fshow%2Fep.mp3'
    const expected = 'https://example.com/show/ep.mp3'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode a url escaped behind its port', () => {
    const value = 'https://example.com:8443%2Ffeed'
    const expected = 'https://example.com:8443/feed'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode a url escaped behind a host with a username', () => {
    const value = 'https://alice:secret@example.com%2Ffeed'
    const expected = 'https://alice:secret@example.com/feed'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode one level of a url escaped behind its host', () => {
    const value = 'https://example.com%2Fa%2523b.mp3'
    const expected = 'https://example.com/a%23b.mp3'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep the escapes behind the first raw slash of a url escaped behind its host', () => {
    const value = 'https://example.com%2Fshow/a%2Fb.mp3'
    const expected = 'https://example.com/show/a%2Fb.mp3'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep an escape that is no valid UTF-8 in a url escaped behind its host', () => {
    const value = 'https://example.com%2Fcaf%E9.mp3'
    const expected = 'https://example.com/caf%E9.mp3'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep a stray percent sign in a url escaped behind its host', () => {
    const value = 'https://example.com%2F100%'
    const expected = 'https://example.com/100%'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode a lowercase escape behind a host', () => {
    const value = 'https://example.com%2fshow%2fep.mp3'
    const expected = 'https://example.com/show/ep.mp3'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep the escapes of a param added to a url escaped behind its host', () => {
    const value = 'https://example.com%2Fa%3Fid%3D1&title=R%26B'
    const expected = 'https://example.com/a?id=1&title=R%26B'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep the escapes of a query added to a url escaped behind its host', () => {
    const value = 'https://example.com%2Fa?title=R%26B'
    const expected = 'https://example.com/a?title=R%26B'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep the escapes of a fragment added to a url escaped behind its host', () => {
    const value = 'https://example.com%2Fa#b%2Fc'
    const expected = 'https://example.com/a#b%2Fc'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep a control character of a url escaped behind its host escaped', () => {
    const value = 'https://example.com%2Fa%00b'
    const expected = 'https://example.com/a%00b'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep a url whose escaped path holds an at sign and a dot', () => {
    const value = 'https://example.com%2F@alice.smith%2Fpost'

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep an escaped slash of a username', () => {
    const value = 'https://alice%2Fb@example.com/feed'

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep an escaped slash behind a bare host', () => {
    const value = 'example.com%2Fa'
    const base = 'https://example.org/feed/'

    expect(repairUrl(value, base)).toBe(value)
  })

  it('should keep a long run of at signs in front of an escaped slash', () => {
    const value = `https://${'a@'.repeat(300_000)}%2F`

    expect(repairUrl(value)).toBe(value)
  })

  it('should keep the escapes of a raw path behind an escaped scheme', () => {
    const value = 'https%3A%2F%2Fexample.com/a%2Fb.jpg'
    const expected = 'https://example.com/a%2Fb.jpg'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should decode only the colon of a url whose slashes are raw', () => {
    const value = 'https%3A//example.com/search?q=a%26b'
    const expected = 'https://example.com/search?q=a%26b'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep an escaped url held in a path', () => {
    const value = '/proxy/https%3A%2F%2Fexample.com%2Fa.jpg'
    const base = 'https://example.org/'

    expect(repairUrl(value, base)).toBe(value)
  })

  it('should restore a scheme whose percent signs were stripped', () => {
    const value = 'https3A2F2Fexample.com'
    const expected = 'https://example.com'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should restore an uppercase http scheme whose percent signs were stripped', () => {
    const value = 'HTTP3a2f2fexample.net'
    const expected = 'http://example.net'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should add no scheme to a stripped url with a stripped slash after the host', () => {
    const value = 'http3A2F2F4.bp.example.com2F-r1PoeRxJJOw2Fs16002Ftiburon1.jpg'

    expect(repairUrl(value)).toBe(value)
  })

  const hostCases = [
    ['https://www.example.org)/', 'https://www.example.org/'],
    ['http://www..example.org/feed', 'http://www.example.org/feed'],
  ]

  it.each(hostCases)('should fix a malformed host (%s)', (value, expected) => {
    expect(repairUrl(value)).toBe(expected)
  })

  it('should fix the host of a scheme-relative url with a base', () => {
    const value = '//example.com)/feed'
    const base = 'https://example.org/'
    const expected = '//example.com/feed'

    expect(repairUrl(value, base)).toBe(expected)
  })

  it('should add a missing scheme to a host with a port when a base is given', () => {
    const value = 'localhost:8080/feed.xml'
    const base = 'https://example.com/'
    const expected = 'https://localhost:8080/feed.xml'

    expect(repairUrl(value, base)).toBe(expected)
  })

  it('should keep a relative path when a base is given', () => {
    const value = 'feed/rss.xml'
    const base = 'https://example.com/'

    expect(repairUrl(value, base)).toBe(value)
  })

  it('should keep a scheme-relative url when a base is given', () => {
    const value = '//example.com/feed.xml'
    const base = 'https://example.org/'

    expect(repairUrl(value, base)).toBe(value)
  })

  describe('HTML entity decoding', () => {
    it('should not decode a query parameter whose name matches an entity', () => {
      const value = 'https://example.com/feed?id=1&copy=2&reg=us'

      expect(repairUrl(value)).toBe(value)
    })

    it('should not decode an unterminated entity in the query', () => {
      const value = 'https://example.com/feed?a=1&sect=2&times=3'

      expect(repairUrl(value)).toBe(value)
    })

    it('should decode an entity escaped twice', () => {
      const value = 'https://example.com/wiki/Don&amp;apos;t_Be_Late'
      const expected = "https://example.com/wiki/Don't_Be_Late"

      expect(repairUrl(value)).toBe(expected)
    })

    const fixedPointCases = [
      ['https://example.com/s?q=a&amp;nbsp;', 'https://example.com/s?q=a'],
      ['&amp;#32;https://example.com/a', 'https://example.com/a'],
      ['https://example.com/a?q=&AMP;AMP;lt;b', 'https://example.com/a?q=<b'],
      [String.raw`https:\/\/example.com\/a?b=1\u0026lt;c`, 'https://example.com/a?b=1<c'],
      ['https://example.com/a?x=1&amp;&amp;#35;38;lt;b', 'https://example.com/a?x=1<b'],
      ['https://example.com/a?x=&amp;l&amp;#116;;b', 'https://example.com/a?x=<b'],
      ['https://example.com/a?x=&amp;amp&amp;#59;lt;b', 'https://example.com/a?x=<b'],
    ]

    it.each(fixedPointCases)('should repair %s in one pass', (value, expected) => {
      expect(repairUrl(value)).toBe(expected)
    })

    const repairedUrls = [
      'https://example.com/s?q=a',
      'https://example.com/a?q=<b',
      'https://example.com/a?b=1<c',
      "https://example.com/wiki/Don't_Be_Late",
      'https://example.com/feed?a=1&b=2',
    ]

    it.each(repairedUrls)('should give back %s as it is on a second repair', (value) => {
      expect(repairUrl(value)).toBe(value)
    })

    it('should unescape a url escaped for a JavaScript string whose backslashes are references', () => {
      const value = 'https:&#92;/&#92;/example.com&#92;/a'
      const expected = 'https://example.com/a'

      expect(repairUrl(value)).toBe(expected)
    })
  })

  describe('hostname labels spelled like schemes', () => {
    it('should keep a label that is a suffix of https', () => {
      const value = 'https://tp.example.com/p/embed'

      expect(repairUrl(value)).toBe(value)
    })

    it('should keep an apex domain spelled like a scheme', () => {
      const value = 'https://tps.example/a'

      expect(repairUrl(value)).toBe(value)
    })

    it('should not downgrade https to http', () => {
      const value = 'https://tp.example/x'

      expect(repairUrl(value)).toBe(value)
    })
  })

  describe('malformed hosts', () => {
    it('should keep a leading comma that may be a broken escape', () => {
      const value = 'https://,cexample.com/'

      expect(repairUrl(value)).toBe(value)
    })
  })
})

describe('collapseSlashRuns', () => {
  it('should collapse a slash run in the path', () => {
    const value = 'https://example.com//a///b'
    const expected = 'https://example.com/a/b'

    expect(collapseSlashRuns(value)).toBe(expected)
  })

  it('should keep a url carried in the path', () => {
    const value = 'https://archive.example.com/web/2020/https://example.com/a'

    expect(collapseSlashRuns(value)).toBe(value)
  })

  it('should keep a url with no slash run', () => {
    const value = 'https://example.com/a/b?c=//d'

    expect(collapseSlashRuns(value)).toBe(value)
  })

  it('should keep a value that is not an http url', () => {
    const value = 'ftp://example.com//a'

    expect(collapseSlashRuns(value)).toBe(value)
  })
})

describe('normalizeUrl', () => {
  describe('scheme stripping', () => {
    it('should strip https:// scheme by default', () => {
      const value = 'https://example.com/feed'
      const expected = 'example.com/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should strip http:// scheme by default', () => {
      const value = 'http://example.com/feed'
      const expected = 'example.com/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should preserve scheme when stripScheme is false', () => {
      const value = 'https://example.com/feed'
      const options = { stripScheme: false }

      expect(normalizeUrl(value, options)).toBe(value)
    })
  })

  describe('authentication handling', () => {
    it('should preserve username and password by default', () => {
      const value = 'https://user:pass@example.com/feed'
      const expected = 'user:pass@example.com/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should preserve username only by default', () => {
      const value = 'https://user@example.com/feed'
      const expected = 'user@example.com/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should strip authentication when stripAuthentication is true', () => {
      const value = 'https://user:pass@example.com/feed'
      const options = {
        stripAuthentication: true,
        stripScheme: false,
      }
      const expected = 'https://example.com/feed'

      expect(normalizeUrl(value, options)).toBe(expected)
    })
  })

  describe('www stripping', () => {
    it('should strip www prefix by default', () => {
      const value = 'https://www.example.com/feed'
      const expected = 'example.com/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should preserve www when stripWww is false', () => {
      const value = 'https://www.example.com/feed'
      const options = {
        ...defaultOptions,
        stripWww: false,
      }
      const expected = 'www.example.com/feed'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should not affect non-www subdomains', () => {
      const value = 'https://cdn.example.com/feed'
      const expected = 'cdn.example.com/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should handle www in subdomain correctly', () => {
      const value = 'https://www.blog.example.com/feed'
      const expected = 'blog.example.com/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should give the same result when normalizing a repeated www prefix twice', () => {
      const value = 'https://www.www.example.com/feed'
      const options = {
        ...defaultOptions,
        stripScheme: false,
      }
      const once = normalizeUrl(value, options)

      expect(normalizeUrl(once, options)).toBe(once)
    })
  })

  describe('port stripping', () => {
    it('should strip default HTTPS port 443', () => {
      const value = 'https://example.com:443/feed'
      const expected = 'example.com/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should strip default HTTP port 80', () => {
      const value = 'http://example.com:80/feed'
      const expected = 'example.com/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should preserve non-default ports', () => {
      const value = 'https://example.com:8080/feed'
      const expected = 'example.com:8080/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should not strip port 80 for HTTPS', () => {
      const value = 'https://example.com:80/feed'
      const expected = 'example.com:80/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should not strip port 443 for HTTP', () => {
      const value = 'http://example.com:443/feed'
      const expected = 'example.com:443/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })
  })

  describe('host trailing dot stripping', () => {
    it('should strip the trailing dot of the host when stripHostTrailingDot is true', () => {
      const value = 'https://example.com./feed'
      const options = { stripHostTrailingDot: true }
      const expected = 'https://example.com/feed'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should preserve the trailing dot of the host by default', () => {
      const value = 'https://example.com./feed'
      const expected = 'example.com./feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should keep the port when stripping the trailing dot', () => {
      const value = 'https://example.com.:8080/feed'
      const options = { stripHostTrailingDot: true }
      const expected = 'https://example.com:8080/feed'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should keep an IPv4 host whole', () => {
      const value = 'http://192.168.1.1./feed'
      const options = { stripHostTrailingDot: true }
      const expected = 'http://192.168.1.1/feed'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should keep an IPv6 host whole', () => {
      const value = 'http://[2001:db8::1]:8080/feed'
      const options = { stripHostTrailingDot: true }
      const expected = 'http://[2001:db8::1]:8080/feed'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should keep a host that is only a dot', () => {
      const value = 'http://./feed'
      const options = { stripHostTrailingDot: true }
      const expected = 'http://./feed'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should keep www on a top-level domain written with a trailing dot', () => {
      const value = 'https://www.com./feed'
      const options = {
        stripHostTrailingDot: true,
        stripWww: true,
      }
      const expected = 'https://www.com/feed'

      expect(normalizeUrl(value, options)).toBe(expected)
    })
  })

  describe('trailing slash removal', () => {
    it('should remove trailing slash from path by default', () => {
      const value = 'https://example.com/feed/'
      const expected = 'example.com/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should preserve trailing slash when stripTrailingSlash is false', () => {
      const value = 'https://example.com/feed/'
      const options = {
        ...defaultOptions,
        stripTrailingSlash: false,
        stripRootSlash: false,
      }
      const expected = 'example.com/feed/'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should handle multiple trailing slashes after collapse', () => {
      const value = 'https://example.com/feed///'
      const expected = 'example.com/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })
  })

  describe('single slash (root path) handling', () => {
    it('should strip root slash by default', () => {
      const value = 'https://example.com/'
      const expected = 'example.com'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should strip root slash from URL without trailing slash', () => {
      const value = 'https://example.com'
      const expected = 'example.com'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should preserve root slash when stripRootSlash is false', () => {
      const value = 'https://example.com/'
      const options = {
        ...defaultOptions,
        stripRootSlash: false,
      }
      const expected = 'example.com/'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should preserve path when stripping root slash', () => {
      const value = 'https://example.com/path'
      const expected = 'example.com/path'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should preserve slash before query string', () => {
      const value = 'https://example.com/?a=1'
      const expected = 'example.com/?a=1'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should strip root slash with port number', () => {
      const value = 'https://example.com:8080/'
      const expected = 'example.com:8080'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })
  })

  describe('multiple slashes collapsing', () => {
    it('should collapse multiple slashes in path by default', () => {
      const value = 'https://example.com/path//to///feed'
      const expected = 'example.com/path/to/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should preserve multiple slashes when collapseSlashes is false', () => {
      const value = 'https://example.com/path//to///feed'
      const options = {
        ...defaultOptions,
        collapseSlashes: false,
      }
      const expected = 'example.com/path//to///feed'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should collapse a leading run of slashes', () => {
      const value = 'https://example.com//p/662741/feed'
      const expected = 'example.com/p/662741/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should keep the slashes of a url carried in the path', () => {
      const value = 'https://example.com/web/20140327055211/https://example.org/feed'
      const expected = 'example.com/web/20140327055211/https://example.org/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should keep the slashes of a url carried in the path with an encoded colon', () => {
      const value = 'https://example.com/l/abc/https%3A//example.org/feed'
      const expected = 'example.com/l/abc/https%3A//example.org/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should keep the slashes after a lowercase encoded colon', () => {
      const value = 'https://example.com/l/abc/https%3a//example.org/feed'
      const expected = 'example.com/l/abc/https%3A//example.org/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should parse a url with no run of slashes when collapsing alone', () => {
      const value = 'https://EXAMPLE.com:443'
      const options = { collapseSlashes: true }
      const expected = 'https://example.com/'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should parse a url with a run of slashes when collapsing alone', () => {
      const value = 'https://EXAMPLE.com:443//a'
      const options = { collapseSlashes: true }
      const expected = 'https://example.com/a'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should keep a url in standard form when collapsing alone', () => {
      const value = 'https://example.com/feed?b=2&a=1#top'
      const options = { collapseSlashes: true }

      expect(normalizeUrl(value, options)).toBe(value)
    })

    it('should collapse a run of slashes when collapsing alone', () => {
      const value = 'https://example.com/path//to///feed'
      const options = { collapseSlashes: true }
      const expected = 'https://example.com/path/to/feed'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should collapse 200 KB of slashes', () => {
      const value = `https://example.com/${'/'.repeat(200_000)}feed`

      expect(normalizeUrl(value, defaultOptions)).toBe('example.com/feed')
    })
  })

  describe('hash/fragment stripping', () => {
    it('should strip hash fragment by default', () => {
      const value = 'https://example.com/feed#section'
      const expected = 'example.com/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should preserve hash when stripFragment is false', () => {
      const value = 'https://example.com/feed#section'
      const options = {
        ...defaultOptions,
        stripFragment: false,
      }
      const expected = 'example.com/feed#section'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should handle empty hash', () => {
      const value = 'https://example.com/feed#'
      const expected = 'example.com/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })
  })

  describe('query parameter sorting', () => {
    it('should sort query parameters alphabetically by default', () => {
      const value = 'https://example.com/feed?z=3&a=1&m=2'
      const expected = 'example.com/feed?a=1&m=2&z=3'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should preserve query order when sortQueryParams is false', () => {
      const value = 'https://example.com/feed?z=3&a=1&m=2'
      const options = {
        ...defaultOptions,
        sortQueryParams: false,
      }
      const expected = 'example.com/feed?z=3&a=1&m=2'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    // Serendipity blogs route on the raw query string, so encoding the slashes or appending the
    // value separator makes the URL serve the homepage instead of the feed.
    it('should preserve a path-shaped query when sorting', () => {
      const value = 'http://example.com/blog/index.php?/feeds/atom10.xml'
      const expected = 'example.com/blog/index.php?/feeds/atom10.xml'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should preserve raw encoding of the pairs it reorders', () => {
      const value = 'https://example.com/feed?z=a/b&a=c:d'
      const expected = 'example.com/feed?a=c:d&z=a/b'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should preserve a space encoded as %20 rather than as a plus', () => {
      const value = 'https://example.com/feed?q=two%20words'
      const expected = 'example.com/feed?q=two%20words'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should keep the original order of params sharing a key', () => {
      const value = 'https://example.com/feed?z=1&a=3&a=1&a=2'
      const expected = 'example.com/feed?a=3&a=1&a=2&z=1'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should sort by decoded key', () => {
      const value = 'https://example.com/feed?b=1&%61=2'
      const options = {
        ...defaultOptions,
        normalizeEncoding: false,
      }
      const expected = 'example.com/feed?%61=2&b=1'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should drop a trailing separator instead of sorting it to the front', () => {
      const value = 'https://example.com/feed?b=1&'
      const expected = 'example.com/feed?b=1'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should drop a doubled separator instead of sorting it to the front', () => {
      const value = 'https://example.com/feed?b=1&&a=2'
      const expected = 'example.com/feed?a=2&b=1'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should sort a key with a malformed percent escape by its raw form', () => {
      const value = 'https://example.com/feed?z=1&%zz=2&a=3'
      const expected = 'example.com/feed?%zz=2&a=3&z=1'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })
  })

  describe('tracking parameter stripping', () => {
    it('should keep tracking parameters with default options', () => {
      const value = 'https://example.com/feed?utm_source=newsletter&fbclid=abc&id=123'
      const expected = 'example.com/feed?fbclid=abc&id=123&utm_source=newsletter'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should use custom stripped params when array is provided', () => {
      const value = 'https://example.com/feed?custom=1&keep=2'
      const options = {
        ...defaultOptions,
        stripQueryParams: ['custom'],
      }
      const expected = 'example.com/feed?keep=2'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should accept a readonly array of stripped params', () => {
      const value = 'https://example.com/feed?custom=1&keep=2'
      const stripQueryParams = ['custom'] as const
      const options = {
        ...defaultOptions,
        stripQueryParams,
      }
      const expected = 'example.com/feed?keep=2'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should strip uppercase tracking parameters', () => {
      const value = 'https://example.com/feed?UTM_SOURCE=newsletter&FBCLID=abc&id=123'
      const options = {
        ...defaultOptions,
        stripQueryParams: ['utm_source', 'fbclid'],
      }
      const expected = 'example.com/feed?id=123'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should strip mixed case tracking parameters', () => {
      const value = 'https://example.com/feed?Utm_Source=newsletter&FbClId=abc&id=123'
      const options = {
        ...defaultOptions,
        stripQueryParams: ['utm_source', 'fbclid'],
      }
      const expected = 'example.com/feed?id=123'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should strip params case-insensitively with multiple variants', () => {
      const value = 'https://example.com/feed?CUSTOM=1&Custom=2&custom=3&keep=4'
      const options = {
        ...defaultOptions,
        stripQueryParams: ['custom'],
      }
      const expected = 'example.com/feed?keep=4'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should strip params and lowercase remaining query together', () => {
      const value = 'https://example.com/feed?UTM_Source=Newsletter&Format=RSS'
      const options = {
        ...defaultOptions,
        stripQueryParams: ['utm_source'],
        lowercaseQuery: true,
      }
      const expected = 'example.com/feed?format=rss'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should strip empty query left after stripping all params', () => {
      const value = 'https://example.com/feed?utm_source=newsletter'
      const options = {
        ...defaultOptions,
        stripQueryParams: ['utm_source'],
      }
      const expected = 'example.com/feed'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should preserve raw encoding of the params it keeps', () => {
      const value = 'https://example.com/feed?utm_source=newsletter&path=a/b&when=12:00'
      const options = {
        ...defaultOptions,
        stripQueryParams: ['utm_source'],
      }
      const expected = 'example.com/feed?path=a/b&when=12:00'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should drop a trailing separator left by stripping', () => {
      const value = 'https://example.com/feed?id=1&utm_source=newsletter&'
      const options = { stripQueryParams: ['utm_source'] }
      const expected = 'https://example.com/feed?id=1'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should drop a doubled separator left by stripping', () => {
      const value = 'https://example.com/feed?id=1&&utm_source=newsletter'
      const options = { stripQueryParams: ['utm_source'] }
      const expected = 'https://example.com/feed?id=1'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should keep a valueless param that is not stripped', () => {
      const value = 'https://example.com/feed?utm_source=newsletter&atom'
      const options = {
        ...defaultOptions,
        stripQueryParams: ['utm_source'],
      }
      const expected = 'example.com/feed?atom'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should match a param for stripping by its decoded key', () => {
      const value = 'https://example.com/feed?utm%5Fsource=newsletter&id=123'
      const options = {
        ...defaultOptions,
        stripQueryParams: ['utm_source'],
      }
      const expected = 'example.com/feed?id=123'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should strip a param by name when a function is provided', () => {
      const value = 'https://example.com/feed?ref=newsletter&id=123'
      const options: NormalizeOptions = {
        stripQueryParams: (name) => name === 'ref',
      }
      const expected = 'https://example.com/feed?id=123'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should strip a param by value when a function is provided', () => {
      const value = 'https://example.com/feed?ref=example.org&ref=newsletter'
      const options: NormalizeOptions = {
        stripQueryParams: (_name, value) => value === 'example.org',
      }
      const expected = 'https://example.com/feed?ref=newsletter'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should strip a param by host when a function is provided', () => {
      const value = 'https://example.com/post?ref=example.com&ref=example.org'
      const options: NormalizeOptions = {
        stripQueryParams: (_name, value, url) => value === url.hostname,
      }
      const expected = 'https://example.com/post?ref=example.org'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should keep the raw encoding of the params a function keeps', () => {
      const value =
        'https://example.com/feed?utm_source=newsletter&path=a/b&q=caf%c3%a9+au+lait&atom'
      const options: NormalizeOptions = {
        stripQueryParams: (name) => name === 'utm_source',
      }
      const expected = 'https://example.com/feed?path=a/b&q=caf%c3%a9+au+lait&atom'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should pass a function the decoded name and value', () => {
      const value = 'https://example.com/feed?utm%5Fsource+id=a%2Fb+c&id=123'
      const options: NormalizeOptions = {
        stripQueryParams: (name, value) => name === 'utm_source id' && value === 'a/b c',
      }
      const expected = 'https://example.com/feed?id=123'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should pass a function an undefined value for a param with no equals sign', () => {
      const value = 'https://example.com/feed?atom&empty=&id=123'
      const options: NormalizeOptions = {
        stripQueryParams: (_name, value) => value === undefined,
      }
      const expected = 'https://example.com/feed?empty=&id=123'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should pass a function the name in its original case', () => {
      const value = 'https://example.com/feed?Ref=newsletter&ref=homepage'
      const options: NormalizeOptions = {
        stripQueryParams: (name) => name === 'Ref',
      }
      const expected = 'https://example.com/feed?ref=homepage'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should drop empty pairs when a function is provided', () => {
      const value = 'https://example.com/feed?id=1&&ref=newsletter&'
      const options: NormalizeOptions = {
        stripQueryParams: (name) => name === 'ref',
      }
      const expected = 'https://example.com/feed?id=1'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should drop the second question mark of a doubled one when stripping params', () => {
      const value = 'https://example.com/feed??page=2'
      const options = {
        ...defaultOptions,
        stripQueryParams: ['utm_source'],
      }
      const expected = 'example.com/feed?page=2'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should drop a query of only a question mark when stripping params', () => {
      const value = 'https://example.com/feed??'
      const options = {
        ...defaultOptions,
        stripQueryParams: ['utm_source'],
      }
      const expected = 'example.com/feed'

      expect(normalizeUrl(value, options)).toBe(expected)
    })
  })

  describe('question mark that opens a parameter name', () => {
    const openingQuestionMarkCases: Array<[string, NormalizeOptions, string]> = [
      [
        'https://example.com/feed?%3Ff=62',
        { normalizeEncoding: true },
        'https://example.com/feed?%3Ff=62',
      ],
      [
        'https://example.com/feed?%3Ff=62&page=2',
        { normalizeEncoding: true, sortQueryParams: true },
        'https://example.com/feed?%3Ff=62&page=2',
      ],
      [
        'https://example.com/feed?%3Ff=62&page=2',
        { normalizeEncoding: true, lowercaseQuery: true },
        'https://example.com/feed?%3Ff=62&page=2',
      ],
      [
        'https://example.com/feed?page=2&?f=62',
        { sortQueryParams: true },
        'https://example.com/feed?%3Ff=62&page=2',
      ],
      [
        'https://example.com/feed?utm_source=x&?f=62',
        { stripQueryParams: ['utm_source'] },
        'https://example.com/feed?%3Ff=62',
      ],
    ]

    it.each(openingQuestionMarkCases)(
      'should keep it in the name (%s, %j)',
      (value, options, expected) => {
        expect(normalizeUrl(value, options)).toBe(expected)
      },
    )

    const sortedQuestionMarkUrls: Array<string> = [
      'https://example.com/feed?%3Ff=2&0=1',
      'https://example.com/feed?0=1&%3Ff=2',
      'https://example.com/feed?0=1&?f=2',
    ]

    it.each(sortedQuestionMarkUrls)('should give one key in any order (%s)', (value) => {
      const options: NormalizeOptions = { normalizeEncoding: true, sortQueryParams: true }
      const expected = 'https://example.com/feed?0=1&?f=2'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should strip a parameter behind a doubled question mark', () => {
      const value = 'https://example.com/feed??utm_source=x&id=5'
      const options: NormalizeOptions = { stripQueryParams: ['utm_source'] }
      const expected = 'https://example.com/feed?id=5'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should keep a doubled question mark no other option rewrites', () => {
      const value = 'https://example.com/feed??f=62'
      const options: NormalizeOptions = { normalizeEncoding: true }

      expect(normalizeUrl(value, options)).toBe(value)
    })
  })

  describe('stray percent in front of an escape', () => {
    const strayPercentUrls: Array<string> = [
      'https://example.com/feed?a=%0%41',
      'https://example.com/50%%320',
      'https://example.com/a/%2%45%2%45/b',
      'https://example.com/a#%0%41',
    ]

    it.each(strayPercentUrls)('should not build a new escape (%s)', (value) => {
      const options: NormalizeOptions = { normalizeEncoding: true }

      expect(normalizeUrl(value, options)).toBe(value)
    })

    it('should decode a digit that builds no escape', () => {
      const value = 'https://example.com/50%%32off'
      const options: NormalizeOptions = { normalizeEncoding: true }
      const expected = 'https://example.com/50%2off'

      expect(normalizeUrl(value, options)).toBe(expected)
    })
  })

  describe('query string stripping', () => {
    it('should strip entire query string when stripQuery is true', () => {
      const value = 'https://example.com/feed?a=1&b=2&c=3'
      const options = {
        ...defaultOptions,
        stripQuery: true,
      }
      const expected = 'example.com/feed'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should preserve query string by default', () => {
      const value = 'https://example.com/feed?id=123'
      const expected = 'example.com/feed?id=123'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })
  })

  describe('empty query removal', () => {
    it('should remove empty query string by default', () => {
      const value = 'https://example.com/feed?'
      const expected = 'example.com/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should remove empty query string when sortQueryParams is false', () => {
      const value = 'https://example.com/feed?'
      const options = {
        ...defaultOptions,
        sortQueryParams: false,
      }
      const expected = 'example.com/feed'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should remove empty query string followed by a fragment', () => {
      const value = 'https://example.com/feed?#top'
      const options = {
        ...defaultOptions,
        stripFragment: false,
      }
      const expected = 'example.com/feed#top'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should remove empty query string followed by a fragment holding a question mark', () => {
      const value = 'https://example.com/feed?#top?page=2'
      const options = {
        ...defaultOptions,
        stripFragment: false,
      }
      const expected = 'example.com/feed#top?page=2'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should preserve empty query string when stripEmptyQuery is false', () => {
      const value = 'https://example.com/feed?'
      const options = {
        ...defaultOptions,
        sortQueryParams: false,
        stripEmptyQuery: false,
      }
      const expected = 'example.com/feed?'

      expect(normalizeUrl(value, options)).toBe(expected)
    })
  })

  describe('query lowercasing', () => {
    it('should not lowercase query by default', () => {
      const value = 'https://example.com/feed?Format=RSS'
      const expected = 'example.com/feed?Format=RSS'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should lowercase query param names when lowercaseQuery is true', () => {
      const value = 'https://example.com/feed?Format=rss'
      const options = {
        ...defaultOptions,
        lowercaseQuery: true,
      }
      const expected = 'example.com/feed?format=rss'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should lowercase query param values when lowercaseQuery is true', () => {
      const value = 'https://example.com/feed?format=RSS'
      const options = {
        ...defaultOptions,
        lowercaseQuery: true,
      }
      const expected = 'example.com/feed?format=rss'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should lowercase both names and values when lowercaseQuery is true', () => {
      const value = 'https://example.com/feed?Format=RSS'
      const options = {
        ...defaultOptions,
        lowercaseQuery: true,
      }
      const expected = 'example.com/feed?format=rss'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should handle multiple query params', () => {
      const value = 'https://example.com/feed?A=X&B=Y'
      const options = {
        ...defaultOptions,
        lowercaseQuery: true,
      }
      const expected = 'example.com/feed?a=x&b=y'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should handle empty query value', () => {
      const value = 'https://example.com/feed?Key='
      const options = {
        ...defaultOptions,
        lowercaseQuery: true,
      }
      const expected = 'example.com/feed?key='

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should work with sortQueryParams', () => {
      const value = 'https://example.com/feed?Z=1&A=2'
      const options = {
        ...defaultOptions,
        lowercaseQuery: true,
        sortQueryParams: true,
      }
      const expected = 'example.com/feed?a=2&z=1'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should preserve raw encoding while lowercasing', () => {
      const value = 'https://example.com/feed?Path=A/B&When=12:00'
      const options = {
        ...defaultOptions,
        lowercaseQuery: true,
      }
      const expected = 'example.com/feed?path=a/b&when=12:00'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should leave percent escapes alone when lowercasing', () => {
      const value = 'https://example.com/feed?Q=A%26B'
      const options = {
        ...defaultOptions,
        lowercaseQuery: true,
      }
      const expected = 'example.com/feed?q=a%26b'

      expect(normalizeUrl(value, options)).toBe(expected)
    })
  })

  describe('percent encoding normalization', () => {
    it('should decode unnecessarily encoded safe chars by default', () => {
      const value = 'https://example.com/path%2Dto%2Dfeed'
      const expected = 'example.com/path-to-feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should normalize lowercase hex to uppercase', () => {
      const value = 'https://example.com/path%2fencoded'
      const expected = 'example.com/path%2Fencoded'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should keep unsafe characters encoded', () => {
      const value = 'https://example.com/hello%20world'
      const expected = 'example.com/hello%20world'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should keep reserved characters encoded', () => {
      const value = 'https://example.com/a%2Bb%3Dc%26d%2ce'
      const expected = 'example.com/a%2Bb%3Dc%26d%2Ce'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should decode unreserved characters and uppercase hex in the query', () => {
      const value = 'https://example.com/feed?q=%7e%41%e0'
      const expected = 'https://example.com/feed?q=~A%E0'

      expect(normalizeUrl(value, { normalizeEncoding: true })).toBe(expected)
    })

    it('should keep the escapes that shape a query', () => {
      const value = 'https://example.com/feed?a%3Db=c%26d%2Be%25f%23g'
      const expected = 'https://example.com/feed?a%3Db=c%26d%2Be%25f%23g'

      expect(normalizeUrl(value, { normalizeEncoding: true })).toBe(expected)
    })

    it('should decode an equals sign in a value, which a form decoder reads the same', () => {
      const value = 'https://example.com/feed?q=a%3Db'
      const expected = 'https://example.com/feed?q=a=b'

      expect(normalizeUrl(value, { normalizeEncoding: true })).toBe(expected)
    })

    it('should decode the reserved characters a query value holds as written', () => {
      const value =
        'https://backend.example.com/rss.xml?type=deviation&q=gallery%3Aalice%2F24250483'
      const expected = 'https://backend.example.com/rss.xml?type=deviation&q=gallery:alice/24250483'

      expect(normalizeUrl(value, { normalizeEncoding: true })).toBe(expected)
    })

    it('should give a query one spelling whichever characters it escapes', () => {
      const escaped = 'https://x.example.com/data/rss?tag=ponto%20verde%20%28spv%29%21%2A'
      const raw = 'https://x.example.com/data/rss?tag=ponto+verde+(spv)!*'

      expect(normalizeUrl(escaped, { normalizeEncoding: true })).toBe(
        normalizeUrl(raw, { normalizeEncoding: true }),
      )
    })

    it('should agree on a query that mixes raw and escaped spellings across pairs', () => {
      const mixed = 'https://w.example/index.php?title=Special:RecentChanges&target=Category%3AFoo'
      const escaped =
        'https://w.example/index.php?title=Special%3ARecentChanges&target=Category%3AFoo'

      expect(normalizeUrl(mixed, { normalizeEncoding: true })).toBe(
        normalizeUrl(escaped, { normalizeEncoding: true }),
      )
    })

    it('should keep an escaped semicolon, which a legacy server splits pairs on', () => {
      const value = 'https://example.com/feed?q=a%3Bb&r=c;d'
      const expected = 'https://example.com/feed?q=a%3Bb&r=c;d'

      expect(normalizeUrl(value, { normalizeEncoding: true })).toBe(expected)
    })

    it('should keep an encoded line break in a query value', () => {
      const value = 'https://example.com/feed?tag=north%0D%0Asouth'

      expect(normalizeUrl(value, { normalizeEncoding: true })).toBe(value)
    })

    it('should keep an encoded tab in a query value', () => {
      const value = 'https://example.com/feed?tag=north%09south'

      expect(normalizeUrl(value, { normalizeEncoding: true })).toBe(value)
    })

    it('should keep an encoded line break in a query name', () => {
      const value = 'https://example.com/feed?north%0Asouth=1'

      expect(normalizeUrl(value, { normalizeEncoding: true })).toBe(value)
    })

    it('should uppercase the hex of an encoded line break in a query', () => {
      const value = 'https://example.com/feed?tag=north%0d%0asouth'
      const expected = 'https://example.com/feed?tag=north%0D%0Asouth'

      expect(normalizeUrl(value, { normalizeEncoding: true })).toBe(expected)
    })

    it('should keep an encoded tab and line break in the path', () => {
      const value = 'https://example.com/north%09south%0D%0Aeast/feed'

      expect(normalizeUrl(value, { normalizeEncoding: true })).toBe(value)
    })

    it('should drop a raw tab and line break from the path and the query', () => {
      const value = 'https://example.com/no\trth/feed?tag=so\r\nuth'
      const expected = 'https://example.com/north/feed?tag=south'

      expect(normalizeUrl(value, { normalizeEncoding: true })).toBe(expected)
    })

    it('should keep an empty value, a bare name and repeated names in their order', () => {
      const value = 'https://example.com/feed?a=&b&c=1&c=2'

      expect(normalizeUrl(value, { normalizeEncoding: true })).toBe(value)
    })

    it('should keep a malformed escape and a lone percent as written', () => {
      const value = 'https://example.com/feed?q=%zz%'

      expect(normalizeUrl(value, { normalizeEncoding: true })).toBe(value)
    })

    it('should give the same query when normalized twice', () => {
      const values = [
        'https://x.example/rss?tag=fim+(de)+ano!&q=a%3Db',
        'https://example.com/feed?a=%E0%A4&b=%C3%A9+x',
        'https://example.com/feed?q=gallery%3Auser%2F1&n=a%26b%3Bc',
      ]

      for (const value of values) {
        const once = normalizeUrl(value, { normalizeEncoding: true })

        expect(normalizeUrl(once, { normalizeEncoding: true })).toBe(once)
      }
    })

    it('should keep a non-ASCII value in its UTF-8 escapes', () => {
      const value = 'https://example.com/feed?q=%c3%a9t%C3%A9'
      const expected = 'https://example.com/feed?q=%C3%A9t%C3%A9'

      expect(normalizeUrl(value, { normalizeEncoding: true })).toBe(expected)
    })

    it('should decode unreserved characters and uppercase hex in the fragment', () => {
      const value = 'https://example.com/feed#%7e%41%3a'
      const expected = 'https://example.com/feed#~A%3A'

      expect(normalizeUrl(value, { normalizeEncoding: true })).toBe(expected)
    })

    it('should keep an empty query when the fragment is encoded', () => {
      const value = 'https://example.com/feed?#%41'
      const expected = 'https://example.com/feed?#A'

      expect(normalizeUrl(value, { normalizeEncoding: true })).toBe(expected)
    })

    it('should preserve encoding when normalizeEncoding is false', () => {
      const value = 'https://example.com/path%2Dto%2Dfeed'
      const options = {
        ...defaultOptions,
        normalizeEncoding: false,
      }
      const expected = 'example.com/path%2Dto%2Dfeed'

      expect(normalizeUrl(value, options)).toBe(expected)
    })
  })

  describe('unicode normalization', () => {
    it('should normalize unicode in hostname by default', () => {
      const value = 'https://caf\u00e9.com/feed'
      const expected = 'xn--caf-dma.com/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should normalize unicode in pathname by default', () => {
      const value = 'https://example.com/cafe\u0301'
      const expected = 'example.com/caf%C3%A9'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should normalize unicode in query by default', () => {
      const value = 'https://example.com/feed?q=cafe\u0301'
      const expected = 'example.com/feed?q=caf%C3%A9'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should skip unicode normalization when normalizeUnicode is false', () => {
      const value = 'https://example.com/cafe\u0301'
      const options = {
        ...defaultOptions,
        normalizeUnicode: false,
      }
      const expected = 'example.com/cafe%CC%81'

      expect(normalizeUrl(value, options)).toBe(expected)
    })
  })

  describe('punycode normalization', () => {
    it('should convert IDN to punycode by default', () => {
      const value = 'https://münchen.example.com/feed'
      const expected = 'xn--mnchen-3ya.example.com/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })
  })

  describe('case normalization', () => {
    it('should lowercase hostname by default', () => {
      const value = 'https://EXAMPLE.COM/Feed'
      const expected = 'example.com/Feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should not lowercase pathname', () => {
      const value = 'https://example.com/UPPERCASE/Path'
      const expected = 'example.com/UPPERCASE/Path'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })
  })

  describe('combined normalizations', () => {
    it('should apply all default normalizations', () => {
      const value = 'https://user:pass@www.EXAMPLE.COM:443/path//to/feed/?z=2&a=1#section'
      const expected = 'user:pass@example.com/path/to/feed?a=1&z=2'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should apply minimal normalizations when all options are false', () => {
      const value = 'https://www.example.com:8080/feed/'
      const options: NormalizeOptions = {
        stripScheme: false,
        stripAuthentication: false,
        stripWww: false,
        stripTrailingSlash: false,
        stripRootSlash: false,
        collapseSlashes: false,
        stripFragment: false,
        sortQueryParams: false,
        stripQueryParams: [],
        stripEmptyQuery: false,
        normalizeUnicode: false,
      }
      const expected = 'https://www.example.com:8080/feed/'

      expect(normalizeUrl(value, options)).toBe(expected)
    })
  })

  describe('edge cases', () => {
    it('should handle URL without path', () => {
      const value = 'https://example.com'
      const expected = 'example.com'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should handle URL with only query', () => {
      const value = 'https://example.com?query=value'
      const expected = 'example.com/?query=value'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should handle IPv4 address hosts', () => {
      const value = 'https://192.168.1.1/feed'
      const expected = '192.168.1.1/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should handle IPv6 address hosts', () => {
      const value = 'https://[::1]/feed'
      const expected = '[::1]/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should handle special characters in query values', () => {
      const value = 'https://example.com/feed?q=hello+world&tag=%23test'
      const expected = 'example.com/feed?q=hello%20world&tag=%23test'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should handle multiple query params with same key', () => {
      const value = 'https://example.com/feed?a=1&a=2&a=3'
      const expected = 'example.com/feed?a=1&a=2&a=3'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should handle query param with no value', () => {
      const value = 'https://example.com/feed?key'
      const expected = 'example.com/feed?key'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should handle query param with empty value', () => {
      const value = 'https://example.com/feed?key='
      const expected = 'example.com/feed?key='

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should handle IDN with www prefix', () => {
      const value = 'https://www.münchen.de/feed'
      const expected = 'xn--mnchen-3ya.de/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should handle hash with special characters', () => {
      const value = 'https://example.com/feed#section/sub?param=1'
      const options = {
        ...defaultOptions,
        stripFragment: false,
      }
      const expected = 'example.com/feed#section/sub?param=1'

      expect(normalizeUrl(value, options)).toBe(expected)
    })

    it('should handle URL with only hash', () => {
      const value = 'https://example.com/#section'
      const expected = 'example.com'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should handle combining www strip with IDN', () => {
      const value = 'https://www.例え.jp/feed'
      const expected = 'xn--r8jz45g.jp/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })

    it('should preserve matrix parameters in path', () => {
      expect(normalizeUrl('https://example.com/feed;type=rss', defaultOptions)).toBe(
        'example.com/feed;type=rss',
      )
      expect(normalizeUrl('https://example.com/feed;a=1;b=2', defaultOptions)).toBe(
        'example.com/feed;a=1;b=2',
      )
    })

    it('should encode special characters in query param values', () => {
      expect(normalizeUrl('https://example.com/feed?expr=a=b', defaultOptions)).toBe(
        'example.com/feed?expr=a=b',
      )
      expect(normalizeUrl('https://example.com/feed?q=a%26b', defaultOptions)).toBe(
        'example.com/feed?q=a%26b',
      )
      expect(normalizeUrl('https://example.com/feed?q=日本語', defaultOptions)).toBe(
        'example.com/feed?q=%E6%97%A5%E6%9C%AC%E8%AA%9E',
      )
    })

    it('should handle unencoded and mixed encoding in path', () => {
      expect(normalizeUrl('https://example.com/path with spaces', defaultOptions)).toBe(
        'example.com/path%20with%20spaces',
      )
      expect(normalizeUrl('https://example.com/a%2Fb/c', defaultOptions)).toBe(
        'example.com/a%2Fb/c',
      )
    })
  })

  describe('invalid inputs', () => {
    it('should return original string for invalid URL', () => {
      const value = 'not a valid url'

      expect(normalizeUrl(value, defaultOptions)).toBe(value)
    })

    it('should return original string for empty string', () => {
      const value = ''

      expect(normalizeUrl(value, defaultOptions)).toBe(value)
    })

    it('should return original string for relative path', () => {
      const value = '/path/to/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(value)
    })

    it('should handle malformed URLs gracefully', () => {
      const value = 'https://example.com:not-a-port/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(value)
    })

    it('should convert IDN hostnames to punycode', () => {
      const value = 'https://münchen.example.com/feed'
      const expected = 'xn--mnchen-3ya.example.com/feed'

      expect(normalizeUrl(value, defaultOptions)).toBe(expected)
    })
  })
})

describe('foldUri', () => {
  it('should fold a schemeless localhost uri like its http form', () => {
    const value = 'localhost/ns/'
    const expected = 'localhost/ns'

    expect(foldUri(value)).toBe(expected)
  })

  it('should fold the scheme and a leading www', () => {
    const value = 'http://www.w3.org/2005/Atom'
    const expected = 'w3.org/2005/atom'

    expect(foldUri(value)).toBe(expected)
  })

  it('should fold a scheme with a semicolon for its colon', () => {
    const value = 'https;//www.w3.org/2005/Atom'
    const expected = 'w3.org/2005/atom'

    expect(foldUri(value)).toBe(expected)
  })

  it('should fold an https scheme', () => {
    const value = 'https://www.w3.org/2005/Atom'
    const expected = 'w3.org/2005/atom'

    expect(foldUri(value)).toBe(expected)
  })

  it('should fold a uri without a scheme', () => {
    const value = 'www.w3.org/2005/Atom'
    const expected = 'w3.org/2005/atom'

    expect(foldUri(value)).toBe(expected)
  })

  it('should fold a trailing slash', () => {
    const value = 'http://www.w3.org/2005/Atom/'
    const expected = 'w3.org/2005/atom'

    expect(foldUri(value)).toBe(expected)
  })

  it('should fold an empty trailing hash', () => {
    const value = 'http://purl.org/dc/elements/1.1/#'
    const expected = 'purl.org/dc/elements/1.1'

    expect(foldUri(value)).toBe(expected)
  })

  it('should fold the case of the whole uri', () => {
    const value = 'HTTP://WWW.W3.ORG/2005/ATOM'
    const expected = 'w3.org/2005/atom'

    expect(foldUri(value)).toBe(expected)
  })

  it('should fold surrounding whitespace', () => {
    const value = ' http://www.w3.org/2005/Atom '
    const expected = 'w3.org/2005/atom'

    expect(foldUri(value)).toBe(expected)
  })

  it('should fold a scheme missing its colon', () => {
    const value = 'http//www.w3.org/2005/Atom'
    const expected = 'w3.org/2005/atom'

    expect(foldUri(value)).toBe(expected)
  })

  it('should keep a fragment that is not empty', () => {
    const value = 'http://www.w3.org/1999/xhtml#vocab'
    const expected = 'w3.org/1999/xhtml#vocab'

    expect(foldUri(value)).toBe(expected)
  })

  it('should only lowercase a urn and drop its empty hash', () => {
    const value = 'urn:ietf:params:xml:ns:XMPP#'
    const expected = 'urn:ietf:params:xml:ns:xmpp'

    expect(foldUri(value)).toBe(expected)
  })

  it('should only lowercase a bare word', () => {
    const value = 'Self'
    const expected = 'self'

    expect(foldUri(value)).toBe(expected)
  })
})

describe('stripWww', () => {
  it('should strip a leading www label', () => {
    expect(stripWww('www.example.com')).toBe('example.com')
  })

  it('should keep a host without a www label', () => {
    expect(stripWww('blog.example.com')).toBe('blog.example.com')
  })

  it('should keep www inside a label', () => {
    expect(stripWww('wwwexample.com')).toBe('wwwexample.com')
  })

  it('should strip every leading www label', () => {
    expect(stripWww('www.www.example.com')).toBe('example.com')
  })

  it('should keep the last www label when only the top-level domain would remain', () => {
    expect(stripWww('www.www.com')).toBe('www.com')
  })

  it('should keep www when only the top-level domain would remain', () => {
    expect(stripWww('www.com')).toBe('www.com')
  })
})

describe('isIpAddress', () => {
  it('should accept an IPv4 address', () => {
    expect(isIpAddress('146.75.121.140')).toBe(true)
  })

  it('should accept an IPv6 address', () => {
    expect(isIpAddress('2606:4700::1111')).toBe(true)
  })

  it('should accept a bracketed IPv6 address from URL.hostname', () => {
    expect(isIpAddress('[2606:4700::1111]')).toBe(true)
  })

  it('should reject a domain', () => {
    expect(isIpAddress('example.com')).toBe(false)
  })

  it('should reject a single-label host', () => {
    expect(isIpAddress('localhost')).toBe(false)
  })
})

describe('isHostname', () => {
  it('should accept a dotted name', () => {
    expect(isHostname('example.com')).toBe(true)
  })

  it('should accept a hyphen inside a label', () => {
    expect(isHostname('a-b.example.co.uk')).toBe(true)
  })

  it('should accept a punycode label', () => {
    expect(isHostname('xn--bcher-kva.example')).toBe(true)
  })

  it('should accept an underscore in a label', () => {
    expect(isHostname('my_site.example.com')).toBe(true)
  })

  it('should accept an IPv4 address', () => {
    expect(isHostname('146.75.121.140')).toBe(true)
  })

  it('should accept a bracketed IPv6 address from URL.hostname', () => {
    expect(isHostname('[::1]')).toBe(true)
  })

  it('should accept a single-label host', () => {
    expect(isHostname('localhost')).toBe(true)
  })

  it('should accept a final dot', () => {
    expect(isHostname('example.com.')).toBe(true)
  })

  it('should accept a label of 63 characters', () => {
    expect(isHostname(`${'a'.repeat(63)}.example.com`)).toBe(true)
  })

  it('should reject a comma in a label', () => {
    expect(isHostname(',example.com')).toBe(false)
  })

  it('should reject a space in a label', () => {
    expect(isHostname('exa mple.com')).toBe(false)
  })

  it('should accept a label starting with a hyphen', () => {
    const value = '-example.com'

    expect(isHostname(value)).toBe(true)
  })

  it('should accept a label ending with a hyphen', () => {
    const value = 'example-.com'

    expect(isHostname(value)).toBe(true)
  })

  it('should accept a subdomain label ending with a hyphen', () => {
    const value = 'ok-.example.com'

    expect(isHostname(value)).toBe(true)
  })

  it('should accept a label starting with two hyphens', () => {
    const value = '--example.com'

    expect(isHostname(value)).toBe(true)
  })

  it('should reject an empty label', () => {
    expect(isHostname('example..com')).toBe(false)
  })

  it('should reject a label over 63 characters', () => {
    expect(isHostname(`${'a'.repeat(64)}.example.com`)).toBe(false)
  })

  it('should reject a lone dot', () => {
    expect(isHostname('.')).toBe(false)
  })

  it('should reject an empty string', () => {
    expect(isHostname('')).toBe(false)
  })

  it('should read 200 KB of labels', () => {
    const value = `${'a.'.repeat(100_000)},`

    expect(isHostname(value)).toBe(false)
  })
})

describe('createUrlSpellings', () => {
  it('should swap every plus sign in the query to %20 at once', () => {
    const value = 'https://example.com/search?q=a+b+c&tag=x+y'
    const expected = [value, 'https://example.com/search?q=a%20b%20c&tag=x%20y']

    expect(createUrlSpellings(value)).toEqual(expected)
  })

  it('should swap every %20 in the query to a plus sign at once', () => {
    const value = 'https://example.com/search?q=a%20b%20c'
    const expected = [value, 'https://example.com/search?q=a+b+c']

    expect(createUrlSpellings(value)).toEqual(expected)
  })

  it('should swap an at sign in the query to %40', () => {
    const value = 'https://example.com/feed?user=alice@example.org'
    const expected = [value, 'https://example.com/feed?user=alice%40example.org']

    expect(createUrlSpellings(value)).toEqual(expected)
  })

  it('should swap %40 in the query to an at sign', () => {
    const value = 'https://example.com/feed?user=alice%40example.org'
    const expected = [value, 'https://example.com/feed?user=alice@example.org']

    expect(createUrlSpellings(value)).toEqual(expected)
  })

  it('should swap a colon in the query to %3A', () => {
    const value = 'https://example.com/search?q=tag:news'
    const expected = [value, 'https://example.com/search?q=tag%3Anews']

    expect(createUrlSpellings(value)).toEqual(expected)
  })

  it('should swap %3A in the query to a colon', () => {
    const value = 'https://example.com/search?q=tag%3Anews'
    const expected = [
      value,
      'https://example.com/search?q=tag:news',
      'https://example.com/search?q=tag%3anews',
    ]

    expect(createUrlSpellings(value)).toEqual(expected)
  })

  it('should leave a colon in the path as written', () => {
    const value = 'https://example.com/tag:news/feed'

    expect(createUrlSpellings(value)).toEqual([value])
  })

  it('should uppercase lowercase percent-escape hex in the path and the query', () => {
    const value = 'https://example.com/caf%c3%a9/feed?q=a%2cb'
    const expected = [
      value,
      'https://example.com/caf%C3%A9/feed?q=a%2Cb',
      'https://example.com/caf%C3%A9/feed?q=a,b',
      'https://example.com/caf%c3%a9/feed?q=a,b',
    ]

    expect(createUrlSpellings(value)).toEqual(expected)
  })

  it('should lowercase uppercase percent-escape hex in the path and the query', () => {
    const value = 'https://example.com/caf%C3%A9/feed?q=a%2Cb'
    const expected = [
      value,
      'https://example.com/caf%C3%A9/feed?q=a,b',
      'https://example.com/caf%c3%a9/feed?q=a%2cb',
      'https://example.com/caf%c3%a9/feed?q=a,b',
    ]

    expect(createUrlSpellings(value)).toEqual(expected)
  })

  it('should give both hex cases for a url mixing them', () => {
    const value = 'https://example.com/caf%C3%a9/feed'
    const expected = [
      value,
      'https://example.com/caf%C3%A9/feed',
      'https://example.com/caf%c3%a9/feed',
    ]

    expect(createUrlSpellings(value)).toEqual(expected)
  })

  it('should include the lowercase-hex colon in the query for an uppercase-hex url', () => {
    const value = 'https://example.com/search?q=a%3Ab'

    expect(createUrlSpellings(value)).toContain('https://example.com/search?q=a%3ab')
  })

  it('should include the uppercase-hex colon in the query for a lowercase-hex url', () => {
    const value = 'https://example.com/search?q=a%3ab'

    expect(createUrlSpellings(value)).toContain('https://example.com/search?q=a%3Ab')
  })

  it('should lowercase the colon a query swap encodes in a url with an escape', () => {
    const value = 'https://example.com/caf%C3%A9/feed?q=a:b'

    expect(createUrlSpellings(value)).toContain('https://example.com/caf%c3%a9/feed?q=a%3ab')
  })

  it('should give no lowercase-hex spelling to a url without an escape', () => {
    const value = 'https://example.com/search?q=a:b'
    const expected = [value, 'https://example.com/search?q=a%3Ab']

    expect(createUrlSpellings(value)).toEqual(expected)
  })

  it('should return at most 24 spellings for a mixed-case url with every kind in the query', () => {
    const value = 'https://example.com/caf%C3%a9/feed?q=a+b:c@d'

    expect(createUrlSpellings(value)).toHaveLength(24)
  })

  it('should combine every spelling of two kinds in the query', () => {
    const value = 'https://example.com/feed?q=a+b&user=alice@example.org'
    const expected = [
      value,
      'https://example.com/feed?q=a%20b&user=alice%40example.org',
      'https://example.com/feed?q=a+b&user=alice%40example.org',
      'https://example.com/feed?q=a%20b&user=alice@example.org',
    ]

    expect(createUrlSpellings(value)).toEqual(expected)
  })

  it('should combine every spelling of three kinds in the query', () => {
    const value = 'https://example.com/feed?q=a+b:c@d'
    const expected = [
      value,
      'https://example.com/feed?q=a%20b%3Ac%40d',
      'https://example.com/feed?q=a+b:c%40d',
      'https://example.com/feed?q=a+b%3Ac@d',
      'https://example.com/feed?q=a+b%3Ac%40d',
      'https://example.com/feed?q=a%20b:c@d',
      'https://example.com/feed?q=a%20b:c%40d',
      'https://example.com/feed?q=a%20b%3Ac@d',
    ]

    expect(createUrlSpellings(value)).toEqual(expected)
  })

  it('should include the encoded colons with plus signs for a query written with colons and %20', () => {
    const value = 'https://example.com/search?q=by:spyed%20sort:time%20meta:all'

    expect(createUrlSpellings(value)).toContain(
      'https://example.com/search?q=by%3Aspyed+sort%3Atime+meta%3Aall',
    )
  })

  it('should combine the hex case with the query spellings and leave the rest of the path', () => {
    const value = 'https://example.com/caf%c3%a9/a+b:c@d/feed?q=a+b'
    const expected = [
      value,
      'https://example.com/caf%C3%A9/a+b:c@d/feed?q=a+b',
      'https://example.com/caf%c3%a9/a+b:c@d/feed?q=a%20b',
      'https://example.com/caf%C3%A9/a+b:c@d/feed?q=a%20b',
    ]

    expect(createUrlSpellings(value)).toEqual(expected)
  })

  it('should give both directions when the query holds both spellings', () => {
    const value = 'https://example.com/search?q=a+b%20c'
    const expected = [
      value,
      'https://example.com/search?q=a+b+c',
      'https://example.com/search?q=a%20b%20c',
    ]

    expect(createUrlSpellings(value)).toEqual(expected)
  })

  it('should return one spelling per combination however often each kind repeats', () => {
    const value = `https://example.com/search?q=${'a+b:'.repeat(1000)}`

    expect(createUrlSpellings(value)).toHaveLength(4)
  })

  it('should finish a 200 KB query of plus signs and colons', () => {
    const value = `https://example.com/search?q=${'+:'.repeat(100_000)}`

    expect(createUrlSpellings(value)).toEqual([
      value,
      `https://example.com/search?q=${'%20%3A'.repeat(100_000)}`,
      `https://example.com/search?q=${'+%3A'.repeat(100_000)}`,
      `https://example.com/search?q=${'%20:'.repeat(100_000)}`,
    ])
  })

  it('should leave an at sign in the path as written', () => {
    const value = 'https://example.com/@alice/feed'

    expect(createUrlSpellings(value)).toEqual([value])
  })

  it('should leave a plus sign and %20 in the path as written', () => {
    const value = 'https://example.com/a+b/c%20d/feed'

    expect(createUrlSpellings(value)).toEqual([value])
  })

  it('should leave the fragment as written', () => {
    const value = 'https://example.com/feed?q=a+b#c+d'
    const expected = [value, 'https://example.com/feed?q=a%20b#c+d']

    expect(createUrlSpellings(value)).toEqual(expected)
  })

  it('should leave a question mark in the fragment as written', () => {
    const value = 'https://example.com/feed#a?b+c'

    expect(createUrlSpellings(value)).toEqual([value])
  })

  it('should return the url alone when nothing can be spelled another way', () => {
    const value = 'https://example.com/feed?q=ab'

    expect(createUrlSpellings(value)).toEqual([value])
  })

  it('should spell a reserved character in the query both written and escaped', () => {
    const value = 'https://backend.example.com/rss.xml?type=deviation&q=gallery:alice/24250483'

    expect(createUrlSpellings(value)).toContain(
      'https://backend.example.com/rss.xml?type=deviation&q=gallery%3Aalice%2F24250483',
    )
  })

  it('should try the url, then the query written and encoded throughout, before any mix', () => {
    const value = 'https://example.com/feed?q=a%3Ab/c'
    const expected = [
      value,
      'https://example.com/feed?q=a:b/c',
      'https://example.com/feed?q=a%3Ab%2Fc',
    ]

    const spellings = createUrlSpellings(value)

    expect(spellings.slice(0, 3)).toEqual(expected)
  })

  it('should try every mix of four kinds in the query', () => {
    const value = 'https://example.com/feed?q=a:b/c,d(e'

    expect(createUrlSpellings(value)).toHaveLength(16)
  })

  it('should leave a slash in the path as written', () => {
    const value = 'https://example.com/a/b/feed?q=c:d'
    const spellings = createUrlSpellings(value)

    for (const spelling of spellings) {
      expect(spelling.startsWith('https://example.com/a/b/feed?')).toBe(true)
    }
  })

  it('should swap a dollar sign and an apostrophe in the query', () => {
    const value = "https://example.com/feed?q=a$b'c"

    expect(createUrlSpellings(value)).toContain('https://example.com/feed?q=a%24b%27c')
  })

  it('should try only the query written and encoded throughout past four kinds', () => {
    const value = 'https://example.com/feed?q=a:b/c,d(e)'
    const expected = [value, 'https://example.com/feed?q=a%3Ab%2Fc%2Cd%28e%29']

    expect(createUrlSpellings(value)).toEqual(expected)
  })

  it('should spell a raw query in the strict form a handler stores', () => {
    const value = 'https://alice.example.com/data/rss?tag=fim%20(de)%20ano!'

    expect(createUrlSpellings(value)).toContain(
      'https://alice.example.com/data/rss?tag=fim%20%28de%29%20ano%21',
    )
  })

  it('should spell an escaped reserved character in the query as written', () => {
    const value = 'https://x.example.com/data/rss?tag=ponto%20verde%20%28spv%29'

    expect(createUrlSpellings(value)).toContain(
      'https://x.example.com/data/rss?tag=ponto%20verde%20(spv)',
    )
  })
})

describe('createUrlVariants', () => {
  it('should return every scheme, www and trailing slash variant', () => {
    const expected = [
      'https://example.com/feed',
      'https://example.com/feed/',
      'https://www.example.com/feed',
      'https://www.example.com/feed/',
      'http://example.com/feed',
      'http://example.com/feed/',
      'http://www.example.com/feed',
      'http://www.example.com/feed/',
    ]

    expect(createUrlVariants('https://example.com/feed')).toEqual(expected)
  })

  it('should return the same variants for a URL with www and a trailing slash', () => {
    const expected = [
      'https://example.com/feed',
      'https://example.com/feed/',
      'https://www.example.com/feed',
      'https://www.example.com/feed/',
      'http://example.com/feed',
      'http://example.com/feed/',
      'http://www.example.com/feed',
      'http://www.example.com/feed/',
    ]

    expect(createUrlVariants('http://www.example.com/feed/')).toEqual(expected)
  })

  it('should skip the trailing slash after a file extension', () => {
    const expected = [
      'https://example.com/feed.xml',
      'https://www.example.com/feed.xml',
      'http://example.com/feed.xml',
      'http://www.example.com/feed.xml',
    ]

    expect(createUrlVariants('https://example.com/feed.xml')).toEqual(expected)
  })

  it('should skip the trailing slash after an uncommon file extension', () => {
    const expected = [
      'https://example.com/news.ashx',
      'https://www.example.com/news.ashx',
      'http://example.com/news.ashx',
      'http://www.example.com/news.ashx',
    ]

    expect(createUrlVariants('https://example.com/news.ashx')).toEqual(expected)
  })

  it('should keep the trailing slash a URL has after a file extension', () => {
    const expected = [
      'https://example.com/feed.xml',
      'https://example.com/feed.xml/',
      'https://www.example.com/feed.xml',
      'https://www.example.com/feed.xml/',
      'http://example.com/feed.xml',
      'http://example.com/feed.xml/',
      'http://www.example.com/feed.xml',
      'http://www.example.com/feed.xml/',
    ]

    expect(createUrlVariants('https://example.com/feed.xml/')).toEqual(expected)
  })

  it('should add the trailing slash after a segment ending in a version number', () => {
    const expected = [
      'https://example.com/rss/2.0',
      'https://example.com/rss/2.0/',
      'https://www.example.com/rss/2.0',
      'https://www.example.com/rss/2.0/',
      'http://example.com/rss/2.0',
      'http://example.com/rss/2.0/',
      'http://www.example.com/rss/2.0',
      'http://www.example.com/rss/2.0/',
    ]

    expect(createUrlVariants('https://example.com/rss/2.0')).toEqual(expected)
  })

  it('should add the trailing slash when only a directory has a dot', () => {
    const expected = [
      'https://example.com/v1.beta/feed',
      'https://example.com/v1.beta/feed/',
      'https://www.example.com/v1.beta/feed',
      'https://www.example.com/v1.beta/feed/',
      'http://example.com/v1.beta/feed',
      'http://example.com/v1.beta/feed/',
      'http://www.example.com/v1.beta/feed',
      'http://www.example.com/v1.beta/feed/',
    ]

    expect(createUrlVariants('https://example.com/v1.beta/feed')).toEqual(expected)
  })

  it('should return one path variant for the root path', () => {
    const expected = [
      'https://example.com/',
      'https://www.example.com/',
      'http://example.com/',
      'http://www.example.com/',
    ]

    expect(createUrlVariants('https://example.com')).toEqual(expected)
  })

  it('should keep the query', () => {
    const expected = [
      'https://example.com/feed?format=rss',
      'https://example.com/feed/?format=rss',
      'https://www.example.com/feed?format=rss',
      'https://www.example.com/feed/?format=rss',
      'http://example.com/feed?format=rss',
      'http://example.com/feed/?format=rss',
      'http://www.example.com/feed?format=rss',
      'http://www.example.com/feed/?format=rss',
    ]

    expect(createUrlVariants('https://example.com/feed?format=rss')).toEqual(expected)
  })

  it('should keep the port', () => {
    const expected = [
      'https://example.com:8080/feed.xml',
      'https://www.example.com:8080/feed.xml',
      'http://example.com:8080/feed.xml',
      'http://www.example.com:8080/feed.xml',
    ]

    expect(createUrlVariants('https://example.com:8080/feed.xml')).toEqual(expected)
  })

  it('should keep the credentials', () => {
    const expected = [
      'https://user:secret@example.com/feed.xml',
      'https://user:secret@www.example.com/feed.xml',
      'http://user:secret@example.com/feed.xml',
      'http://user:secret@www.example.com/feed.xml',
    ]

    expect(createUrlVariants('https://user:secret@example.com/feed.xml')).toEqual(expected)
  })

  it('should skip the www variant for a subdomain', () => {
    const expected = ['https://blog.example.com/feed.xml', 'http://blog.example.com/feed.xml']

    expect(createUrlVariants('https://blog.example.com/feed.xml')).toEqual(expected)
  })

  it('should skip the www variant for an IP address', () => {
    const expected = ['https://192.0.2.1/feed.xml', 'http://192.0.2.1/feed.xml']

    expect(createUrlVariants('https://192.0.2.1/feed.xml')).toEqual(expected)
  })

  it('should skip the www variant for a single-label host', () => {
    const expected = ['https://localhost/feed.xml', 'http://localhost/feed.xml']

    expect(createUrlVariants('https://localhost/feed.xml')).toEqual(expected)
  })

  it('should keep the trailing slash variant for a subdomain', () => {
    const expected = [
      'https://blog.example.com/rss',
      'https://blog.example.com/rss/',
      'http://blog.example.com/rss',
      'http://blog.example.com/rss/',
    ]

    expect(createUrlVariants('https://blog.example.com/rss')).toEqual(expected)
  })

  it('should keep the www of a subdomain spelled with one', () => {
    const expected = [
      'https://journals.library.example.com/articles',
      'https://journals.library.example.com/articles/',
      'https://www.journals.library.example.com/articles',
      'https://www.journals.library.example.com/articles/',
      'http://journals.library.example.com/articles',
      'http://journals.library.example.com/articles/',
      'http://www.journals.library.example.com/articles',
      'http://www.journals.library.example.com/articles/',
    ]

    expect(createUrlVariants('https://www.journals.library.example.com/articles')).toEqual(expected)
  })

  it('should keep the www variant for a registered name under a two-label suffix', () => {
    const expected = [
      'https://example.co.uk/feed.xml',
      'https://www.example.co.uk/feed.xml',
      'http://example.co.uk/feed.xml',
      'http://www.example.co.uk/feed.xml',
    ]

    expect(createUrlVariants('https://example.co.uk/feed.xml')).toEqual(expected)
  })

  it('should return an empty array for a scheme other than http and https', () => {
    expect(createUrlVariants('ftp://example.com/feed.xml')).toHaveLength(0)
  })

  it('should return an empty array for a string that is not a URL', () => {
    expect(createUrlVariants('not a url')).toHaveLength(0)
  })
})

describe('getRegistrableDomain', () => {
  it('should read the suffix of a host of 100000 labels', () => {
    const value = `https://${'a.'.repeat(100000)}example.co.uk/`

    expect(getRegistrableDomain(value, { suffixes: ['uk', 'co.uk'] })).toBe('example.co.uk')
  })

  it('should read a suffix rule written in Unicode on a host of many labels', () => {
    const value = `https://${'a.'.repeat(1000)}example.公司.cn/`

    expect(getRegistrableDomain(value, { suffixes: ['cn', '公司.cn'] })).toBe(
      'example.xn--55qx5d.cn',
    )
  })

  it('should return the host when it is already registrable', () => {
    expect(getRegistrableDomain('https://example.com/feed')).toBe('example.com')
  })

  it('should drop a subdomain', () => {
    expect(getRegistrableDomain('https://blog.example.com/feed')).toBe('example.com')
  })

  it('should drop several subdomains', () => {
    expect(getRegistrableDomain('https://feeds.blog.example.com/atom')).toBe('example.com')
  })

  it('should group blogs on a hosting platform', () => {
    expect(getRegistrableDomain('https://alice.example.org/feed')).toBe('example.org')
    expect(getRegistrableDomain('https://bob.example.org/feed')).toBe('example.org')
  })

  it('should keep the registrable label under a country code suffix', () => {
    expect(getRegistrableDomain('https://news.example.co.uk/feed')).toBe('example.co.uk')
    expect(getRegistrableDomain('https://example.co.uk/feed')).toBe('example.co.uk')
    expect(getRegistrableDomain('https://shop.example.com.au/feed')).toBe('example.com.au')
    expect(getRegistrableDomain('https://dept.example.ac.uk/feed')).toBe('example.ac.uk')
  })

  // A two-letter suffix alone does not make the label before it a public suffix.
  it('should not mistake a short domain for a country code suffix', () => {
    expect(getRegistrableDomain('https://blog.example.io/feed')).toBe('example.io')
  })

  it('should not read a two-letter ending that names no country as a country code', () => {
    const value = 'https://news.example.co.zz/feed'
    const expected = 'co.zz'

    expect(getRegistrableDomain(value)).toBe(expected)
  })

  it('should ignore a port', () => {
    expect(getRegistrableDomain('https://example.com:8080/feed')).toBe('example.com')
    expect(getRegistrableDomain('https://test.domain.co.uk:8080/feed')).toBe('domain.co.uk')
  })

  it('should return an IP address unchanged', () => {
    expect(getRegistrableDomain('https://146.75.121.140/feed')).toBe('146.75.121.140')
    expect(getRegistrableDomain('https://[2606:4700::1111]/feed')).toBe('[2606:4700::1111]')
  })

  it('should drop the trailing dot of a fully qualified host', () => {
    expect(getRegistrableDomain('https://www.example.com./feed')).toBe('example.com')
    expect(getRegistrableDomain('https://example.com./feed')).toBe('example.com')
  })

  it('should return a single-label host unchanged', () => {
    expect(getRegistrableDomain('http://localhost/feed')).toBe('localhost')
  })

  it('should accept a URL instance', () => {
    expect(getRegistrableDomain(new URL('https://blog.example.com/feed'))).toBe('example.com')
  })

  it('should return undefined for an unparseable URL', () => {
    expect(getRegistrableDomain('not a url')).toBeUndefined()
  })

  it('should lowercase the host of a non-HTTP URL', () => {
    expect(getRegistrableDomain('foo://WWW.Example.COM/')).toBe('example.com')
  })

  describe('with suffixes', () => {
    const suffixes = [
      'example',
      'co.example',
      '*.wild.example',
      '!keep.wild.example',
      'bücher.example',
    ]

    it('should keep the label before a multi-label rule', () => {
      const value = 'https://shop.co.example/feed'

      expect(getRegistrableDomain(value, { suffixes })).toBe('shop.co.example')
    })

    it('should treat a wildcard rule as matching any one label', () => {
      const value = 'https://a.b.wild.example/feed'

      expect(getRegistrableDomain(value, { suffixes })).toBe('a.b.wild.example')
    })

    it('should let an exception rule win over a wildcard', () => {
      const value = 'https://www.keep.wild.example/feed'

      expect(getRegistrableDomain(value, { suffixes })).toBe('keep.wild.example')
    })

    it('should fall back to the last label when no rule matches', () => {
      const value = 'https://blog.example.test/feed'

      expect(getRegistrableDomain(value, { suffixes })).toBe('example.test')
    })

    it('should return a host that is itself a public suffix unchanged', () => {
      const value = 'https://co.example/feed'

      expect(getRegistrableDomain(value, { suffixes })).toBe('co.example')
    })

    it('should match a rule written in Unicode against a punycode host', () => {
      const value = 'https://shop.bücher.example/feed'

      expect(getRegistrableDomain(value, { suffixes })).toBe('shop.xn--bcher-kva.example')
    })

    it('should match a rule written in uppercase', () => {
      const value = 'https://shop.co.example/feed'
      const options = { suffixes: ['CO.EXAMPLE'] }

      expect(getRegistrableDomain(value, options)).toBe('shop.co.example')
    })

    it('should drop every subdomain above the registrable domain', () => {
      const value = 'https://feeds.blog.example.com/atom'
      const options = { suffixes: ['com'] }

      expect(getRegistrableDomain(value, options)).toBe('example.com')
    })
  })
})

describe('isBrandDomainOf', () => {
  it('should return true for a host on the brand domain', () => {
    const value = 'https://alice.example.com/feed'

    expect(isBrandDomainOf(value, 'example')).toBe(true)
  })

  it('should return true for the brand under another ending', () => {
    const value = 'https://alice.example.de/feed'

    expect(isBrandDomainOf(value, 'example')).toBe(true)
  })

  it('should return true for the brand under a country code suffix', () => {
    const value = 'https://alice.example.com.br/feed'

    expect(isBrandDomainOf(value, 'example')).toBe(true)
  })

  it('should return true for the bare brand domain', () => {
    const value = 'https://example.org'

    expect(isBrandDomainOf(value, 'example')).toBe(true)
  })

  it('should return true for any brand in a list', () => {
    const value = 'https://alice.example.net/'

    expect(isBrandDomainOf(value, ['test', 'example'])).toBe(true)
  })

  it('should match the brand in any case', () => {
    const value = 'https://Alice.EXAMPLE.com/'

    expect(isBrandDomainOf(value, 'example')).toBe(true)
  })

  it('should return false for another registrable domain', () => {
    const value = 'https://alice.example-shop.com/'

    expect(isBrandDomainOf(value, 'example')).toBe(false)
  })

  it('should return false for the brand as a subdomain of another domain', () => {
    const value = 'https://example.test.com/'

    expect(isBrandDomainOf(value, 'example')).toBe(false)
  })

  it('should return true for a single-label host matching the brand', () => {
    const value = 'http://localhost/'

    expect(isBrandDomainOf(value, 'localhost')).toBe(true)
  })

  it('should return false for a single-label host missing its last character', () => {
    const value = 'http://localhost/'

    expect(isBrandDomainOf(value, 'localhos')).toBe(false)
  })

  it('should return false for an IP address', () => {
    const value = 'http://127.0.0.1/'

    expect(isBrandDomainOf(value, '127')).toBe(false)
  })

  it('should return false for a URL with no host', () => {
    const value = 'not a url'

    expect(isBrandDomainOf(value, 'example')).toBe(false)
  })

  it('should return true for the brand under a two-label country ending outside the common labels', () => {
    const value = 'https://www.example.it.ao/url'

    expect(isBrandDomainOf(value, 'example')).toBe(true)
  })

  it('should return true for the brand under a generic ending of any length', () => {
    const value = 'https://www.example.cat/'

    expect(isBrandDomainOf(value, 'example')).toBe(true)
  })

  it('should return true for a brand on a short domain under a country code', () => {
    const value = 'https://www.abc.de/'

    expect(isBrandDomainOf(value, 'abc')).toBe(true)
  })

  it('should return true for a short brand under a two-label country ending', () => {
    const value = 'https://news.abc.co.uk/'

    expect(isBrandDomainOf(value, 'abc')).toBe(true)
  })

  it('should read the ending from suffix rules when given', () => {
    const value = 'https://alice.example.it.ao/'

    expect(isBrandDomainOf(value, 'example', { suffixes: ['ao'] })).toBe(false)
    expect(isBrandDomainOf(value, 'example', { suffixes: ['ao', 'it.ao'] })).toBe(true)
  })

  it('should return false for the brand under a two-letter ending that names no country', () => {
    const value = 'https://alice.example.co.zz/feed'

    expect(isBrandDomainOf(value, 'example')).toBe(false)
  })
})

describe('isRegionHostOf', () => {
  const domain = 'example.com'

  it('should return true for a region code label in front of the domain', () => {
    const value = 'https://mx.example.com/feed'

    expect(isRegionHostOf(value, domain)).toBe(true)
  })

  it('should return true for a URL instance', () => {
    const value = new URL('https://mx.example.com/feed')

    expect(isRegionHostOf(value, domain)).toBe(true)
  })

  it('should return true for a region code outside ISO 3166', () => {
    const value = 'https://uk.example.com/feed'

    expect(isRegionHostOf(value, domain)).toBe(true)
  })

  it('should return true for a numeric region code', () => {
    const value = 'https://419.example.com/feed'

    expect(isRegionHostOf(value, domain)).toBe(true)
  })

  it('should return true for a domain given in mixed case', () => {
    const value = 'https://mx.example.com/feed'
    const mixedCaseDomain = 'Example.COM'

    expect(isRegionHostOf(value, mixedCaseDomain)).toBe(true)
  })

  it('should return true for a fully qualified host with a trailing dot', () => {
    const value = 'https://mx.example.com./feed'

    expect(isRegionHostOf(value, domain)).toBe(true)
  })

  it('should return true for a domain given with a trailing dot', () => {
    const value = 'https://mx.example.com/feed'
    const dottedDomain = 'example.com.'

    expect(isRegionHostOf(value, dottedDomain)).toBe(true)
  })

  it('should return false for a two-letter label that names no region', () => {
    const value = 'https://go.example.com/feed'

    expect(isRegionHostOf(value, domain)).toBe(false)
  })

  it('should return false for a region code label behind another label', () => {
    const value = 'https://www.mx.example.com/feed'

    expect(isRegionHostOf(value, domain)).toBe(false)
  })

  it('should return false for a host that only ends with the domain', () => {
    const value = 'https://mxexample.com/feed'

    expect(isRegionHostOf(value, domain)).toBe(false)
  })

  it('should return false for a region code label on another domain', () => {
    const value = 'https://mx.example.org/feed'

    expect(isRegionHostOf(value, domain)).toBe(false)
  })

  it('should return false for a bare host, which is no URL', () => {
    const value = 'mx.example.com'

    expect(isRegionHostOf(value, domain)).toBe(false)
  })
})

describe('composeFragment', () => {
  it('should escape an equals sign in a name and a question mark that opens the first one', () => {
    const value = { '?a=b': '1' }
    const expected = '#%3Fa%3Db=1'

    expect(composeFragment(value)).toBe(expected)
  })

  it('should prefix a single parameter with a hash', () => {
    const value = { t: '30' }
    const expected = '#t=30'

    expect(composeFragment(value)).toBe(expected)
  })

  it('should join several parameters in the order given', () => {
    const value = {
      t: '30',
      autoplay: 1,
    }
    const expected = '#t=30&autoplay=1'

    expect(composeFragment(value)).toBe(expected)
  })

  it('should escape a name and a value as composeQuery does', () => {
    const value = { 'a&b c': 'x%y+z#w@v' }
    const expected = '#a%26b%20c=x%25y%2Bz%23w@v'

    expect(composeFragment(value)).toBe(expected)
    expect(composeQuery(value)).toBe('?a%26b%20c=x%25y%2Bz%23w@v')
  })

  it('should leave out a parameter whose value is empty', () => {
    const value = {
      t: '30',
      autoplay: '',
    }
    const expected = '#t=30'

    expect(composeFragment(value)).toBe(expected)
  })

  it('should return an empty string for an empty record', () => {
    expect(composeFragment({})).toBe('')
  })

  it('should return an empty string when nothing is passed', () => {
    expect(composeFragment()).toBe('')
  })
})

describe('filterQuery', () => {
  const isKept = (name: string) => {
    return name === 'file' || name.startsWith('size[')
  }

  it('should keep only the pairs the predicate accepts, in the order written', () => {
    const value = new URL('https://example.com/embed?utm_source=feed&file=a.ts&ref=home')
    const expected = '?file=a.ts'

    expect(filterQuery(value, isKept)).toBe(expected)
  })

  it('should keep a repeated parameter once per pair', () => {
    const value = new URL('https://example.com/embed?file=a.ts&file=b.ts')
    const expected = '?file=a.ts&file=b.ts'

    expect(filterQuery(value, isKept)).toBe(expected)
  })

  it('should keep a bracketed name as written', () => {
    const value = new URL('https://example.com/embed?size[w]=fit')
    const expected = '?size[w]=fit'

    expect(filterQuery(value, isKept)).toBe(expected)
  })

  it('should return an empty string when nothing is kept', () => {
    const value = new URL('https://example.com/embed?utm_source=feed')
    const expected = ''

    expect(filterQuery(value, isKept)).toBe(expected)
  })

  it('should return an empty string for a url with no query', () => {
    const value = new URL('https://example.com/embed')
    const expected = ''

    expect(filterQuery(value, isKept)).toBe(expected)
  })

  it('should hand the predicate a non-UTF-8 escape as written', () => {
    const value = new URL('https://example.com/embed?%E9=1&file=a.ts')
    const isKeptName = (name: string) => name === '%E9'
    const expected = '?%E9=1'

    expect(filterQuery(value, isKeptName)).toBe(expected)
  })

  it('should read the first name past a second opening question mark', () => {
    const value = new URL('https://example.com/embed??file=a.ts&utm_source=feed')
    const expected = '??file=a.ts'

    expect(filterQuery(value, isKept)).toBe(expected)
  })

  it('should keep the question mark of a name that moves to the front', () => {
    const value = new URL('https://example.com/embed?utm_source=feed&?file=a.ts')
    const isKeptName = (name: string) => name === '?file'
    const expected = '?%3Ffile=a.ts'

    expect(filterQuery(value, isKeptName)).toBe(expected)
  })
})

describe('hasQueryParam', () => {
  it('should find a valueless flag', () => {
    expect(hasQueryParam('live&t=30', 'live')).toBe(true)
  })

  it('should find a name in any case', () => {
    expect(hasQueryParam(new URL('https://example.com/?LIVE'), 'live')).toBe(true)
  })

  it('should find a parameter with a value', () => {
    expect(hasQueryParam('t=30', 't')).toBe(true)
  })

  it('should return false for a missing parameter', () => {
    expect(hasQueryParam('t=30', 'live')).toBe(false)
  })

  it('should return false for an undefined source', () => {
    expect(hasQueryParam(undefined, 'live')).toBe(false)
  })
})

describe('hasFragmentParam', () => {
  it('should find a valueless flag', () => {
    expect(hasFragmentParam('#autoplay&t=30', 'autoplay')).toBe(true)
  })

  it('should find a name in any case', () => {
    expect(hasFragmentParam(new URL('https://example.com/#AUTOPLAY'), 'autoplay')).toBe(true)
  })

  it('should read the fragment, not the query', () => {
    expect(hasFragmentParam(new URL('https://example.com/?autoplay#t=30'), 'autoplay')).toBe(false)
  })

  it('should return false for an undefined source', () => {
    expect(hasFragmentParam(undefined, 'autoplay')).toBe(false)
  })
})

describe('getHostname', () => {
  it('should return the hostname of a url', () => {
    const value = 'https://blog.example.com/feed.xml'
    const expected = 'blog.example.com'

    expect(getHostname(value)).toBe(expected)
  })

  it('should drop the trailing dot of a fully qualified hostname', () => {
    const value = 'https://example.com./feed.xml'
    const expected = 'example.com'

    expect(getHostname(value)).toBe(expected)
  })

  it('should read a parsed url', () => {
    const value = new URL('https://example.com./feed.xml')
    const expected = 'example.com'

    expect(getHostname(value)).toBe(expected)
  })

  it('should return undefined for a url without a hostname', () => {
    const value = 'mailto:editor@example.com'

    expect(getHostname(value)).toBeUndefined()
  })

  it('should return undefined for an invalid url', () => {
    const value = 'not a url'

    expect(getHostname(value)).toBeUndefined()
  })
})

describe('parseHttpUrl', () => {
  it('should parse an http url', () => {
    const value = 'http://example.com/feed.xml'
    const expected = 'http://example.com/feed.xml'

    const url = parseHttpUrl(value)

    expect(url?.href).toBe(expected)
  })

  it('should parse an https url', () => {
    const value = 'https://example.com/feed.xml'
    const expected = 'https://example.com/feed.xml'

    const url = parseHttpUrl(value)

    expect(url?.href).toBe(expected)
  })

  it('should resolve a relative url against the base', () => {
    const value = '/feed.xml'
    const expected = 'https://example.com/feed.xml'

    const url = parseHttpUrl(value, 'https://example.com/blog/')

    expect(url?.href).toBe(expected)
  })

  it('should normalize a single-slash scheme', () => {
    const value = 'http:/example.com/post'
    const expected = 'http://example.com/post'

    const url = parseHttpUrl(value)

    expect(url?.href).toBe(expected)
  })

  it('should return undefined for another scheme', () => {
    const value = 'ftp://example.com/feed.xml'

    expect(parseHttpUrl(value)).toBeUndefined()
  })

  it('should return undefined for an invalid url', () => {
    const value = 'not a url'

    expect(parseHttpUrl(value)).toBeUndefined()
  })

  it('should return undefined for undefined', () => {
    expect(parseHttpUrl(undefined)).toBeUndefined()
  })
})

describe('getWwwPair', () => {
  it('should pair a bare host with its www form', () => {
    const value = 'example.com'
    const expected = ['example.com', 'www.example.com']

    expect(getWwwPair(value)).toEqual(expected)
  })

  it('should pair a www host with its bare form, bare first', () => {
    const value = 'www.example.com'
    const expected = ['example.com', 'www.example.com']

    expect(getWwwPair(value)).toEqual(expected)
  })

  it('should lowercase the host', () => {
    const value = 'WWW.Example.com'
    const expected = ['example.com', 'www.example.com']

    expect(getWwwPair(value)).toEqual(expected)
  })

  it('should return only the host when only the top-level domain would remain', () => {
    const value = 'www.com'
    const expected = ['www.com']

    expect(getWwwPair(value)).toEqual(expected)
  })

  it('should return only the host for an IP address', () => {
    const value = '127.0.0.1'
    const expected = ['127.0.0.1']

    expect(getWwwPair(value)).toEqual(expected)
  })

  it('should return only the host for a single label', () => {
    const value = 'localhost'
    const expected = ['localhost']

    expect(getWwwPair(value)).toEqual(expected)
  })
})

describe('getQueryPairs', () => {
  it('should read the pairs of a url in order', () => {
    const value = new URL('https://example.com/feed?page=2&sort=new')
    const expected: Array<[string, string]> = [
      ['page', '2'],
      ['sort', 'new'],
    ]

    expect(getQueryPairs(value)).toEqual(expected)
  })

  it('should read the pairs of a query string', () => {
    const value = '?page=2&sort=new'
    const expected: Array<[string, string]> = [
      ['page', '2'],
      ['sort', 'new'],
    ]

    expect(getQueryPairs(value)).toEqual(expected)
  })

  it('should decode names and values as a form', () => {
    const value = '?q=feed+reader&tag%5B%5D=rss'
    const expected: Array<[string, string]> = [
      ['q', 'feed reader'],
      ['tag[]', 'rss'],
    ]

    expect(getQueryPairs(value)).toEqual(expected)
  })

  it('should keep an escape that is not UTF-8 as written', () => {
    const value = '?%E9=1'
    const expected: Array<[string, string]> = [['%E9', '1']]

    expect(getQueryPairs(value)).toEqual(expected)
  })

  it('should read a valueless pair as an empty value', () => {
    const value = '?live'
    const expected: Array<[string, string]> = [['live', '']]

    expect(getQueryPairs(value)).toEqual(expected)
  })

  it('should keep a repeated name once per value', () => {
    const value = '?tag=rss&tag=atom'
    const expected: Array<[string, string]> = [
      ['tag', 'rss'],
      ['tag', 'atom'],
    ]

    expect(getQueryPairs(value)).toEqual(expected)
  })

  it('should return no pairs for a url without a query', () => {
    const value = new URL('https://example.com/feed')

    expect(getQueryPairs(value)).toHaveLength(0)
  })
})

describe('repairUrl then resolveUrl on random strings', () => {
  // biome-ignore format: One fragment per line would hide what the list covers.
  const fragments = [
    'http', 'https', 'feed:', 'htp', 'httpss', 'tps', 'hp', ':', '//', '/', '///', '.', '..', '...',
    'www.', 'www', 'example', '.com', 'a', '?', '&', '&amp;', '&amp;amp;', '&#38;', '=', '#', '%20',
    '%2F', '%3A%2F%2F', '3A2F2F', ' ', '\t', '\n', '\u00a0', '\u0001', '@', 'x=1', 'url=', '-', ':80', 'é', '[',
    ']', '\\', '\\/', '\\u0026', '\\u003d', '\\u00e9', '\\x26', '¥', '¥u0026', '+', '%', ',', ')', "'", '"', '\\"', '”', '″', '%22', '%E2%80%9D', ';', 'mailto:', 'localhost', '10.0.0.1', '(s)',
    'http://example.com/', '//example.com/', 'http//example.com/',
  ]

  // A fixed seed, so a failing string fails again on the next run.
  const generateStrings = (count: number): Array<string> => {
    let seed = 12345

    const pick = (limit: number): number => {
      seed ^= seed << 13
      seed ^= seed >>> 17
      seed ^= seed << 5

      return (seed >>> 0) % limit
    }

    return Array.from({ length: count }, () => {
      return Array.from({ length: 1 + pick(9) }, () => fragments[pick(fragments.length)]).join('')
    })
  }

  const values = generateStrings(20_000)

  const baseUrls: Array<string | undefined> = [undefined, 'https://example.org/blog/post']

  it.each(baseUrls)('should answer a second run with the same url for the base %s', (baseUrl) => {
    const changed = values.filter((value) => {
      const repaired = repairUrl(value, baseUrl)
      const resolved = resolveUrl(repaired, baseUrl)

      if (repairUrl(repaired, baseUrl) !== repaired) {
        return true
      }

      return !!resolved && resolveUrl(repairUrl(resolved, baseUrl), baseUrl) !== resolved
    })
    const expected: Array<string> = []

    expect(changed).toEqual(expected)
  })
})
