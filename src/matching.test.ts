import { describe, expect, it } from 'bun:test'
import {
  anyWordMatchesAnyOf,
  endsWithAnyOf,
  escapeRegex,
  execOn,
  getAnyOf,
  includesAnyOf,
  isAnyOf,
  isLooseMatch,
  startsWithAnyOf,
  toPatternList,
} from './matching.js'

const watchPathRegex = /\/watch\/(\w+)/
const exampleRegex = /example/
const repeatedLetterRegex = /x*/
const globalIdRegex = /id=(\d+)/g

const normalizeMimeType = (type: string): string => {
  return type.split(';')[0].trim().toLowerCase()
}

const lowercase = (text: string): string => {
  return text.toLowerCase()
}

describe('isAnyOf', () => {
  it('should return true when value exactly matches one of the patterns', () => {
    const value = 'application/rss+xml'
    const patterns = ['application/rss+xml', 'application/atom+xml']

    expect(isAnyOf(value, patterns)).toBe(true)
  })

  it('should return true when value matches pattern with case-insensitive match', () => {
    const value = 'APPLICATION/RSS+XML'
    const patterns = ['application/rss+xml']

    expect(isAnyOf(value, patterns)).toBe(true)
  })

  it('should return true when value has whitespace and matches after trim', () => {
    const value = '  application/rss+xml  '
    const patterns = ['application/rss+xml']

    expect(isAnyOf(value, patterns)).toBe(true)
  })

  it('should return true when using custom parser', () => {
    const value = 'application/rss+xml; charset=utf-8'
    const patterns = ['application/rss+xml']

    expect(isAnyOf(value, patterns, normalizeMimeType)).toBe(true)
  })

  it('should apply the custom parser to the patterns', () => {
    const value = 'feed'
    const patterns = ['FEED']

    expect(isAnyOf(value, patterns, lowercase)).toBe(true)
  })

  it('should keep a padded pattern apart when the custom parser does not trim', () => {
    const value = 'sig'
    const patterns = [' sig']

    expect(isAnyOf(value, patterns, lowercase)).toBe(false)
  })

  it('should trim U+0085 around the value', () => {
    const value = '\u0085application/rss+xml\u0085'
    const patterns = ['application/rss+xml']

    expect(isAnyOf(value, patterns)).toBe(true)
  })

  it('should match a regex in the original case of a value trimmed of U+0085', () => {
    const value = '\u0085Foo\u0085'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = [/^Foo$/]

    expect(isAnyOf(value, patterns)).toBe(true)
  })

  it('should match a regex against the custom parser output', () => {
    const value = 'application/rss+xml; charset=utf-8'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = [/^application\/rss\+xml$/]

    expect(isAnyOf(value, patterns, normalizeMimeType)).toBe(true)
  })

  it('should not retry a regex in the original case under a custom parser', () => {
    const value = 'Foo'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = [/^Foo$/]

    expect(isAnyOf(value, patterns, lowercase)).toBe(false)
  })

  it('should return false when value only partially matches', () => {
    const value = 'application/rss+xml; charset=utf-8'
    const patterns = ['application/rss+xml']

    expect(isAnyOf(value, patterns)).toBe(false)
  })

  it('should return false when value does not match any pattern', () => {
    const value = 'text/html'
    const patterns = ['application/rss+xml', 'application/atom+xml']

    expect(isAnyOf(value, patterns)).toBe(false)
  })

  it('should return false when patterns array is empty', () => {
    const value = 'application/rss+xml'
    const patterns: Array<string> = []

    expect(isAnyOf(value, patterns)).toBe(false)
  })

  it('should handle empty string value', () => {
    const value = ''
    const patterns = ['application/rss+xml']

    expect(isAnyOf(value, patterns)).toBe(false)
  })

  it('should handle whitespace-only value', () => {
    const value = '   '
    const patterns = ['application/rss+xml']

    expect(isAnyOf(value, patterns)).toBe(false)
  })

  it('should handle undefined value', () => {
    const value = undefined
    const patterns = ['application/rss+xml']

    expect(isAnyOf(value, patterns)).toBe(false)
  })

  it('should handle null value', () => {
    const value = null
    const patterns = ['application/rss+xml']

    expect(isAnyOf(value, patterns)).toBe(false)
  })

  it('should handle value with tab characters', () => {
    const value = 'application/rss+xml\t'
    const patterns = ['application/rss+xml']

    expect(isAnyOf(value, patterns)).toBe(true)
  })

  it('should handle pattern with leading whitespace', () => {
    const value = 'application/rss+xml'
    const patterns = ['  application/rss+xml']

    expect(isAnyOf(value, patterns)).toBe(true)
  })

  it('should handle pattern with trailing whitespace', () => {
    const value = 'application/rss+xml'
    const patterns = ['application/rss+xml  ']

    expect(isAnyOf(value, patterns)).toBe(true)
  })

  it('should return true when last pattern matches', () => {
    const value = 'application/json'
    const patterns = ['application/rss+xml', 'application/atom+xml', 'application/json']

    expect(isAnyOf(value, patterns)).toBe(true)
  })

  it('should handle empty pattern in array', () => {
    const value = ''
    const patterns = ['', 'application/rss+xml']

    expect(isAnyOf(value, patterns)).toBe(true)
  })

  it('should return true when value matches a RegExp pattern', () => {
    const value = 'application/rss+xml'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = [/^application\/rss/]

    expect(isAnyOf(value, patterns)).toBe(true)
  })

  it('should return false when value does not match a RegExp pattern', () => {
    const value = 'text/html'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = [/^application\/rss/]

    expect(isAnyOf(value, patterns)).toBe(false)
  })

  it('should return false for an undefined value against a RegExp pattern', () => {
    const value = undefined
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patternRegex = /undefined/

    expect(isAnyOf(value, patternRegex)).toBe(false)
  })

  it('should return true when value matches a single string pattern', () => {
    const value = 'APPLICATION/RSS+XML'
    const pattern = 'application/rss+xml'

    expect(isAnyOf(value, pattern)).toBe(true)
  })

  it('should return false when value does not match a single string pattern', () => {
    const value = 'text/html'
    const pattern = 'application/rss+xml'

    expect(isAnyOf(value, pattern)).toBe(false)
  })

  it('should return true when value matches a single RegExp pattern', () => {
    const value = 'application/rss+xml'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patternRegex = /^application\/rss/

    expect(isAnyOf(value, patternRegex)).toBe(true)
  })

  it('should match a global regex on every call', () => {
    const patterns = [/feed/g]

    expect(isAnyOf('feed', patterns)).toBe(true)
    expect(isAnyOf('feed', patterns)).toBe(true)
  })

  it('should match a regex in the original case of the value', () => {
    const value = 'Foo'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = [/^Foo$/]

    expect(isAnyOf(value, patterns)).toBe(true)
  })

  it('should still match a lowercase regex against an uppercase value', () => {
    const value = '/RSS/'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = [/^\/rss\/$/]

    expect(isAnyOf(value, patterns)).toBe(true)
  })
})

describe('isLooseMatch', () => {
  it('should return true for values differing only in case', () => {
    const value = 'PressRoom42'
    const other = 'pressroom42'

    expect(isLooseMatch(value, other)).toBe(true)
  })

  it('should return true for values differing only in surrounding whitespace', () => {
    const value = ' webcomic '
    const other = 'webcomic'

    expect(isLooseMatch(value, other)).toBe(true)
  })

  it('should return true for values differing only in surrounding U+0085', () => {
    const value = '\u0085webcomic\u0085'
    const other = 'webcomic'

    expect(isLooseMatch(value, other)).toBe(true)
  })

  it('should return true for a whitespace-only value and an empty value', () => {
    const value = ' \u0085 '
    const other = ''

    expect(isLooseMatch(value, other)).toBe(true)
  })

  it('should return false for different values', () => {
    const value = 'pinterest'
    const other = 'pintrest'

    expect(isLooseMatch(value, other)).toBe(false)
  })

  it('should return false when value is undefined', () => {
    const other = 'pinterest'

    expect(isLooseMatch(undefined, other)).toBe(false)
  })

  it('should return false when other is undefined', () => {
    const value = 'pinterest'

    expect(isLooseMatch(value, undefined)).toBe(false)
  })

  it('should return false when value is null', () => {
    const other = 'pinterest'

    expect(isLooseMatch(null, other)).toBe(false)
  })

  it('should return false when other is null', () => {
    const value = 'pinterest'

    expect(isLooseMatch(value, null)).toBe(false)
  })

  it('should return false when both values are undefined', () => {
    expect(isLooseMatch(undefined, undefined)).toBe(false)
  })

  it('should return true for two empty strings', () => {
    const value = ''
    const other = ''

    expect(isLooseMatch(value, other)).toBe(true)
  })
})

describe('getAnyOf', () => {
  it('should return the entry the value matches', () => {
    const value = 'Top'
    const patterns = ['hot', 'top']

    expect(getAnyOf(value, patterns)).toBe('top')
  })

  it('should return the entry in its own spelling', () => {
    const value = 'active'
    const patterns = ['Active', 'Hot']

    expect(getAnyOf(value, patterns)).toBe('Active')
  })

  it('should return undefined when value does not match any entry', () => {
    const value = 'new'
    const patterns = ['hot', 'top']

    expect(getAnyOf(value, patterns)).toBeUndefined()
  })

  it('should return the entry when using custom parser', () => {
    const value = 'application/rss+xml; charset=utf-8'
    const patterns = ['application/rss+xml']

    expect(getAnyOf(value, patterns, normalizeMimeType)).toBe('application/rss+xml')
  })

  it('should apply the custom parser to the entries', () => {
    const value = 'top'
    const patterns = ['Hot', 'Top']

    expect(getAnyOf(value, patterns, lowercase)).toBe('Top')
  })

  it('should return the entry when value has U+0085 around it', () => {
    const value = '\u0085Top\u0085'
    const patterns = ['hot', 'top']

    expect(getAnyOf(value, patterns)).toBe('top')
  })

  it('should return the entry when value has surrounding whitespace', () => {
    const value = '  Top '
    const patterns = ['hot', 'top']

    expect(getAnyOf(value, patterns)).toBe('top')
  })

  it('should return the first entry when several match', () => {
    const value = 'top'
    const patterns = ['TOP', 'top']

    expect(getAnyOf(value, patterns)).toBe('TOP')
  })

  it('should not call the parser for an undefined value', () => {
    const value = undefined
    const patterns = ['hot']
    const parser = (input: string) => input.trim()

    expect(getAnyOf(value, patterns, parser)).toBeUndefined()
  })

  it('should handle undefined value', () => {
    const value = undefined
    const patterns = ['hot']

    expect(getAnyOf(value, patterns)).toBeUndefined()
  })

  it('should handle null value', () => {
    const value = null
    const patterns = ['hot']

    expect(getAnyOf(value, patterns)).toBeUndefined()
  })
})

describe('includesAnyOf', () => {
  it('should return true when value includes one of the patterns', () => {
    const value = 'application/rss+xml'
    const patterns = ['application/rss+xml', 'application/atom+xml']

    expect(includesAnyOf(value, patterns)).toBe(true)
  })

  it('should accept a single pattern', () => {
    const value = 'application/rss+xml; charset=utf-8'

    expect(includesAnyOf(value, 'rss+xml')).toBe(true)
  })

  it('should return true when value includes pattern with case-insensitive match', () => {
    const value = 'APPLICATION/RSS+XML'
    const patterns = ['application/rss+xml']

    expect(includesAnyOf(value, patterns)).toBe(true)
  })

  it('should return true when patterns have mixed case', () => {
    const value = 'subscribe to our feed'
    const patterns = ['RSS', 'Feed']

    expect(includesAnyOf(value, patterns)).toBe(true)
  })

  it('should return true when value partially includes pattern', () => {
    const value = 'application/rss+xml; charset=utf-8'
    const patterns = ['rss+xml']

    expect(includesAnyOf(value, patterns)).toBe(true)
  })

  it('should return true when using custom parser', () => {
    const value = 'application/rss+xml; charset=utf-8'
    const patterns = ['application/rss+xml']

    expect(includesAnyOf(value, patterns, normalizeMimeType)).toBe(true)
  })

  it('should apply the custom parser to the patterns', () => {
    const value = 'my podcast feed'
    const patterns = ['Feed']

    expect(includesAnyOf(value, patterns, lowercase)).toBe(true)
  })

  it('should keep a padded pattern apart when the custom parser does not trim', () => {
    const value = 'design'
    const patterns = [' sig']

    expect(includesAnyOf(value, patterns, lowercase)).toBe(false)
  })

  it('should trim patterns by default', () => {
    const value = 'design'
    const patterns = [' sig']

    expect(includesAnyOf(value, patterns)).toBe(true)
  })

  it('should return false when value does not include any pattern', () => {
    const value = 'text/html'
    const patterns = ['application/rss+xml', 'application/atom+xml']

    expect(includesAnyOf(value, patterns)).toBe(false)
  })

  it('should return false when patterns array is empty', () => {
    const value = 'application/rss+xml'
    const patterns: Array<string> = []

    expect(includesAnyOf(value, patterns)).toBe(false)
  })

  it('should handle empty string value', () => {
    const value = ''
    const patterns = ['application/rss+xml']

    expect(includesAnyOf(value, patterns)).toBe(false)
  })

  it('should handle undefined value', () => {
    const value = undefined
    const patterns = ['application/rss+xml']

    expect(includesAnyOf(value, patterns)).toBe(false)
  })

  it('should handle null value', () => {
    const value = null
    const patterns = ['application/rss+xml']

    expect(includesAnyOf(value, patterns)).toBe(false)
  })

  it('should return true when multiple patterns match', () => {
    const value = 'application/rss+xml feed'
    const patterns = ['rss', 'feed', 'atom']

    expect(includesAnyOf(value, patterns)).toBe(true)
  })

  it('should handle special characters in patterns', () => {
    const value = 'Subscribe via RSS/Atom'
    const patterns = ['RSS/Atom']

    expect(includesAnyOf(value, patterns)).toBe(true)
  })

  it('should handle whitespace-only value', () => {
    const value = '   '
    const patterns = ['rss']

    expect(includesAnyOf(value, patterns)).toBe(false)
  })

  it('should handle pattern with numbers', () => {
    const value = 'RSS 2.0 feed'
    const patterns = ['2.0']

    expect(includesAnyOf(value, patterns)).toBe(true)
  })

  it('should return false when pattern is empty string', () => {
    expect(includesAnyOf('anything', [''])).toBe(false)
  })

  it('should return true when value matches a RegExp pattern', () => {
    const value = '/rss/now.xml'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = [/\/rss\//]

    expect(includesAnyOf(value, patterns)).toBe(true)
  })

  it('should return false when value does not match a RegExp pattern', () => {
    const value = '/blog/post.html'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = [/\/rss\//]

    expect(includesAnyOf(value, patterns)).toBe(false)
  })

  it('should handle mixed string and RegExp patterns', () => {
    const value = '/rss/now.xml'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = ['atom', /\/rss\//]

    expect(includesAnyOf(value, patterns)).toBe(true)
  })

  it('should match a global regex on every call', () => {
    const patterns = [/feed/g]

    expect(includesAnyOf('rss feed', patterns)).toBe(true)
    expect(includesAnyOf('rss feed', patterns)).toBe(true)
  })

  it('should match a regex in the original case of the value', () => {
    const value = 'Hello World'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = [/World/]

    expect(includesAnyOf(value, patterns)).toBe(true)
  })
})

describe('startsWithAnyOf', () => {
  it('should return true when value starts with a pattern', () => {
    const value = 'feed.xml'
    const patterns = ['feed', 'rss']

    expect(startsWithAnyOf(value, patterns)).toBe(true)
  })

  it('should accept a single pattern', () => {
    const value = 'feed.xml'

    expect(startsWithAnyOf(value, 'feed')).toBe(true)
  })

  it('should return false for an undefined value', () => {
    expect(startsWithAnyOf(undefined, ['feed'])).toBe(false)
  })

  it('should return false for a null value', () => {
    expect(startsWithAnyOf(null, ['feed'])).toBe(false)
  })

  it('should return false when value does not start with any pattern', () => {
    const value = 'index.html'
    const patterns = ['feed', 'rss']

    expect(startsWithAnyOf(value, patterns)).toBe(false)
  })

  it('should return false when pattern appears later in the value', () => {
    const value = 'my-feed.xml'
    const patterns = ['feed']

    expect(startsWithAnyOf(value, patterns)).toBe(false)
  })

  it('should match case-insensitively', () => {
    const value = 'FEED.XML'
    const patterns = ['feed']

    expect(startsWithAnyOf(value, patterns)).toBe(true)
  })

  it('should match patterns case-insensitively', () => {
    const value = 'feed.xml'
    const patterns = ['FEED']

    expect(startsWithAnyOf(value, patterns)).toBe(true)
  })

  it('should return false for empty patterns array', () => {
    const value = 'feed.xml'
    const patterns: Array<string> = []

    expect(startsWithAnyOf(value, patterns)).toBe(false)
  })

  it('should return false for empty value', () => {
    const value = ''
    const patterns = ['feed', 'rss']

    expect(startsWithAnyOf(value, patterns)).toBe(false)
  })

  it('should return false when pattern is empty string', () => {
    expect(startsWithAnyOf('anything', [''])).toBe(false)
  })

  it('should trim the value and patterns by default', () => {
    const value = ' feed.xml'
    const patterns = ['feed ']

    expect(startsWithAnyOf(value, patterns)).toBe(true)
  })

  it('should apply the custom parser to the value and patterns', () => {
    const value = 'Feed.xml'
    const patterns = ['FEED']

    expect(startsWithAnyOf(value, patterns, lowercase)).toBe(true)
  })

  it('should keep a padded pattern apart when the custom parser does not trim', () => {
    const value = 'feed.xml'
    const patterns = [' feed']

    expect(startsWithAnyOf(value, patterns, lowercase)).toBe(false)
  })

  it('should return true when value matches a RegExp pattern', () => {
    const value = '/rss/now.xml'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = [/\/rss\//]

    expect(startsWithAnyOf(value, patterns)).toBe(true)
  })

  it('should return false when value does not match a RegExp pattern', () => {
    const value = '/blog/post.html'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = [/\/rss\//]

    expect(startsWithAnyOf(value, patterns)).toBe(false)
  })

  it('should handle mixed string and RegExp patterns', () => {
    const value = '/rss/now.xml'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = ['.html', /\/rss\//]

    expect(startsWithAnyOf(value, patterns)).toBe(true)
  })

  it('should match a global regex on every call', () => {
    const patterns = [/feed/g]

    expect(startsWithAnyOf('feed.xml', patterns)).toBe(true)
    expect(startsWithAnyOf('feed.xml', patterns)).toBe(true)
  })

  it('should match a regex in the original case of the value', () => {
    const value = 'Hello World'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = [/^Hello/]

    expect(startsWithAnyOf(value, patterns)).toBe(true)
  })
})

describe('endsWithAnyOf', () => {
  it('should return true when value ends with a pattern', () => {
    const value = '/blog/feed.xml'
    const patterns = ['.xml', '.rss']

    expect(endsWithAnyOf(value, patterns)).toBe(true)
  })

  it('should accept a single pattern', () => {
    const value = '/blog/feed.xml'

    expect(endsWithAnyOf(value, '.xml')).toBe(true)
  })

  it('should return false for an undefined value', () => {
    expect(endsWithAnyOf(undefined, ['.xml'])).toBe(false)
  })

  it('should return false for a null value', () => {
    expect(endsWithAnyOf(null, ['.xml'])).toBe(false)
  })

  it('should return false when value does not end with any pattern', () => {
    const value = '/blog/index.html'
    const patterns = ['.xml', '.rss']

    expect(endsWithAnyOf(value, patterns)).toBe(false)
  })

  it('should match case-insensitively', () => {
    const value = '/blog/FEED.XML'
    const patterns = ['.xml', '.rss']

    expect(endsWithAnyOf(value, patterns)).toBe(true)
  })

  it('should match patterns case-insensitively', () => {
    const value = '/blog/feed.xml'
    const patterns = ['.XML', '.RSS']

    expect(endsWithAnyOf(value, patterns)).toBe(true)
  })

  it('should return false for empty patterns array', () => {
    const value = '/blog/feed.xml'
    const patterns: Array<string> = []

    expect(endsWithAnyOf(value, patterns)).toBe(false)
  })

  it('should return false for empty value', () => {
    const value = ''
    const patterns = ['.xml', '.rss']

    expect(endsWithAnyOf(value, patterns)).toBe(false)
  })

  it('should match full pattern at end', () => {
    const value = '/feed'
    const patterns = ['/feed', '/rss']

    expect(endsWithAnyOf(value, patterns)).toBe(true)
  })

  it('should return false when pattern is empty string', () => {
    expect(endsWithAnyOf('anything', [''])).toBe(false)
  })

  it('should trim the value and patterns by default', () => {
    const value = '/blog/feed.xml\u0085'
    const patterns = [' .xml']

    expect(endsWithAnyOf(value, patterns)).toBe(true)
  })

  it('should apply the custom parser to the value and patterns', () => {
    const value = '/blog/feed.XML'
    const patterns = ['.Xml']

    expect(endsWithAnyOf(value, patterns, lowercase)).toBe(true)
  })

  it('should keep a padded pattern apart when the custom parser does not trim', () => {
    const value = '/blog/feed.xml'
    const patterns = ['.xml ']

    expect(endsWithAnyOf(value, patterns, lowercase)).toBe(false)
  })

  it('should return true when value matches a RegExp pattern', () => {
    const value = '/rss/now.xml'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = [/\/rss\//]

    expect(endsWithAnyOf(value, patterns)).toBe(true)
  })

  it('should return false when value does not match a RegExp pattern', () => {
    const value = '/blog/post.html'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = [/\/rss\//]

    expect(endsWithAnyOf(value, patterns)).toBe(false)
  })

  it('should handle mixed string and RegExp patterns', () => {
    const value = '/rss/now.xml'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = ['.html', /\/rss\//]

    expect(endsWithAnyOf(value, patterns)).toBe(true)
  })

  it('should match a global regex on every call', () => {
    const patterns = [/feed/g]

    expect(endsWithAnyOf('main.feed', patterns)).toBe(true)
    expect(endsWithAnyOf('main.feed', patterns)).toBe(true)
  })

  it('should match a regex in the original case of the value', () => {
    const value = 'Hello World'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = [/World$/]

    expect(endsWithAnyOf(value, patterns)).toBe(true)
  })
})

describe('anyWordMatchesAnyOf', () => {
  it('should return true when a word matches a pattern', () => {
    const value = 'alternate feed'
    const patterns = ['feed', 'rss']

    expect(anyWordMatchesAnyOf(value, patterns)).toBe(true)
  })

  it('should return true when multiple words match patterns', () => {
    const value = 'alternate rss feed'
    const patterns = ['feed', 'rss']

    expect(anyWordMatchesAnyOf(value, patterns)).toBe(true)
  })

  it('should return false when no words match patterns', () => {
    const value = 'alternate stylesheet'
    const patterns = ['feed', 'rss']

    expect(anyWordMatchesAnyOf(value, patterns)).toBe(false)
  })

  it('should match case-insensitively', () => {
    const value = 'ALTERNATE FEED'
    const patterns = ['feed', 'rss']

    expect(anyWordMatchesAnyOf(value, patterns)).toBe(true)
  })

  it('should match patterns case-insensitively', () => {
    const value = 'alternate feed'
    const patterns = ['FEED', 'RSS']

    expect(anyWordMatchesAnyOf(value, patterns)).toBe(true)
  })

  it('should not match partial words', () => {
    const value = 'feedburner'
    const patterns = ['feed']

    expect(anyWordMatchesAnyOf(value, patterns)).toBe(false)
  })

  it('should handle multiple whitespace characters', () => {
    const value = 'alternate   feed\trss'
    const patterns = ['rss']

    expect(anyWordMatchesAnyOf(value, patterns)).toBe(true)
  })

  it('should return false for empty patterns array', () => {
    const value = 'alternate feed'
    const patterns: Array<string> = []

    expect(anyWordMatchesAnyOf(value, patterns)).toBe(false)
  })

  it('should return false for empty value', () => {
    const value = ''
    const patterns = ['feed', 'rss']

    expect(anyWordMatchesAnyOf(value, patterns)).toBe(false)
  })

  it('should return true when a word matches a RegExp pattern', () => {
    const value = 'alternate feed'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = [/^feed$/]

    expect(anyWordMatchesAnyOf(value, patterns)).toBe(true)
  })

  it('should return false when no word matches a RegExp pattern', () => {
    const value = 'alternate stylesheet'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = [/^feed$/]

    expect(anyWordMatchesAnyOf(value, patterns)).toBe(false)
  })

  it('should handle mixed string and RegExp patterns', () => {
    const value = 'sponsored episode notes'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = [/^ad(vert)?s?$/, 'sponsored']

    expect(anyWordMatchesAnyOf(value, patterns)).toBe(true)
  })

  it('should trim patterns before comparing', () => {
    const value = 'alternate feed'
    const patterns = ['  FEED  ']

    expect(anyWordMatchesAnyOf(value, patterns)).toBe(true)
  })

  it('should handle leading and trailing whitespace in value', () => {
    const value = '  alternate feed  '
    const patterns = ['feed']

    expect(anyWordMatchesAnyOf(value, patterns)).toBe(true)
  })

  it('should match a global regex on every call', () => {
    const patterns = [/feed/g]

    expect(anyWordMatchesAnyOf('feed', patterns)).toBe(true)
    expect(anyWordMatchesAnyOf('feed', patterns)).toBe(true)
  })

  it('should trim U+0085 around a word', () => {
    const value = 'alternate feed\u0085'
    const patterns = ['feed']

    expect(anyWordMatchesAnyOf(value, patterns)).toBe(true)
  })

  it('should apply the custom parser to the words and patterns', () => {
    const value = 'alternate Feed'
    const patterns = ['FEED']

    expect(anyWordMatchesAnyOf(value, patterns, lowercase)).toBe(true)
  })

  it('should not match a blank pattern against leading whitespace', () => {
    expect(anyWordMatchesAnyOf(' hello', ['  '])).toBe(false)
    expect(anyWordMatchesAnyOf(' hello', [''])).toBe(false)
  })

  it('should match a regex in the original case of a word', () => {
    const value = 'Hello World'
    // biome-ignore lint/performance/useTopLevelRegex: Test-specific pattern.
    const patterns = [/^World$/]

    expect(anyWordMatchesAnyOf(value, patterns)).toBe(true)
  })
})

describe('escapeRegex', () => {
  it('should escape every regex metacharacter', () => {
    // biome-ignore lint/suspicious/noTemplateCurlyInString: The metacharacters are the subject here, not a placeholder.
    const value = '.*+?^${}()|[]\\-'
    const expected = '\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\|\\[\\]\\\\\\x2d'

    expect(escapeRegex(value)).toBe(expected)
  })

  it('should stay valid inside and outside a character class under every flag', () => {
    // biome-ignore lint/suspicious/noTemplateCurlyInString: The metacharacters are the subject here, not a placeholder.
    const value = '.*+?^${}()|[]\\/-&&!!##%%,,::;;<<==>>@@``~~'

    for (const flags of ['', 'u', 'v']) {
      const literalRegex = new RegExp(`^${escapeRegex(value)}$`, flags)
      const classRegex = new RegExp(`^[${escapeRegex(value)}]+$`, flags)

      expect(literalRegex.test(value)).toBe(true)
      expect(classRegex.test(value)).toBe(true)
      expect(classRegex.test('a')).toBe(false)
    }
  })

  it('should stay valid under the u and v flags', () => {
    const value = 'a-b'

    const unicodeRegex = new RegExp(`^${escapeRegex(value)}$`, 'u')
    const unicodeSetsRegex = new RegExp(`^${escapeRegex(value)}$`, 'v')

    expect(unicodeRegex.test(value)).toBe(true)
    expect(unicodeSetsRegex.test(value)).toBe(true)
  })

  it('should leave a value with no metacharacters unchanged', () => {
    const value = 'utm_source'

    expect(escapeRegex(value)).toBe(value)
  })

  it('should return a source that matches the literal it escaped', () => {
    const value = 'pixel.gif?a=1'
    const escapedRegex = new RegExp(`^${escapeRegex(value)}$`)

    expect(escapedRegex.test(value)).toBe(true)
    expect(escapedRegex.test('pixelXgif?a=1')).toBe(false)
  })

  it('should stay safe to interpolate into a character class', () => {
    const value = 'a-z'

    expect(new RegExp(`^[${escapeRegex(value)}]+$`).test('a-z')).toBe(true)
    expect(new RegExp(`^[${escapeRegex(value)}]+$`).test('m')).toBe(false)
  })

  it('should return an empty string for an empty value', () => {
    expect(escapeRegex('')).toBe('')
  })
})

describe('execOn', () => {
  it('should return the match with its capture group', () => {
    const value = 'https://example.com/watch/abc123'
    const capture = execOn(watchPathRegex, value)?.[1]
    const expected = 'abc123'

    expect(capture).toBe(expected)
  })

  it('should return undefined when the regex does not match', () => {
    const value = 'https://example.com/about'

    expect(execOn(watchPathRegex, value)).toBeUndefined()
  })

  it('should return undefined for an undefined value', () => {
    expect(execOn(watchPathRegex, undefined)).toBeUndefined()
  })

  it('should return undefined for a null value', () => {
    expect(execOn(watchPathRegex, null)).toBeUndefined()
  })

  it('should return undefined for a missing value when the regex matches an empty string', () => {
    expect(execOn(repeatedLetterRegex, undefined)).toBeUndefined()
  })

  it('should match an empty string value when the regex matches an empty string', () => {
    const value = ''
    const match = execOn(repeatedLetterRegex, value)?.[0]
    const expected = ''

    expect(match).toBe(expected)
  })

  it('should match a global regex from the start on every call', () => {
    const value = 'id=42'
    const expected = '42'

    execOn(globalIdRegex, value)

    const capture = execOn(globalIdRegex, value)?.[1]

    expect(capture).toBe(expected)
  })
})

describe('toPatternList', () => {
  it('should wrap a string in a list', () => {
    const value = 'example.com'
    const expected = ['example.com']

    expect(toPatternList(value)).toEqual(expected)
  })

  it('should wrap a regex in a list', () => {
    const value = exampleRegex
    const expected = [exampleRegex]

    expect(toPatternList(value)).toEqual(expected)
  })

  it('should return a list as it is', () => {
    const value = ['example.com', exampleRegex]

    expect(toPatternList(value)).toBe(value)
  })
})
