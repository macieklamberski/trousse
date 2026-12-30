import { isFunction, isNonEmptyString, isNullish, isString } from './is.js'
import { isRegion } from './locales.js'
import { includesAnyOf, isAnyOf, toPatternList } from './matching.js'
import { setKey } from './objects.js'
import type { RepairUrlFn, ResolveUrlFn } from './types/hooks.js'
import type { Nullish } from './types/is.js'
import type { Pattern } from './types/matching.js'
import type {
  HostPattern,
  NormalizeOptions,
  ParamOptions,
  ParamSource,
  RegistrableDomainOptions,
} from './types/urls.js'
import { stripBlankEdges } from './utils/blank.js'
import { encodedInvisible, invisibleClass } from './utils/invisible.js'
import { decodeReferences, escapedAmpersandRegex } from './utils/references.js'
import { feedSchemes } from './utils/schemes.js'

const httpSchemes = ['http:', 'https:']

// A base for parsing a relative url: `.invalid` never resolves, so no host list can match it.
// See: https://www.rfc-editor.org/rfc/rfc6761#section-6.4.
export const placeholderBaseUrl = 'https://placeholder.invalid'

export const parseUrl = (value: Nullish<string | URL>, base?: string | URL): URL | undefined => {
  if (isNullish(value)) {
    return
  }

  if (value instanceof URL && base === undefined) {
    return value
  }

  // URL.parse returns null for invalid input, which skips the cost of a thrown error. Node 18 and
  // 20 lack it, so the constructor stays as the fallback.
  if (URL.parse) {
    // biome-ignore lint/plugin/useParseUrl: This is parseUrl.
    return URL.parse(value, base) ?? undefined
  }

  // biome-ignore lint/plugin/useParseUrl: This is parseUrl.
  try {
    // biome-ignore lint/plugin/noBareNewUrl: This is parseUrl.
    return new URL(value, base)
  } catch {}
}

// A path opening on two slashes names a host, so it is no bare path.
const barePathRegex = /^\/(?![/\\])/

// The non-empty segments of a URL's path, or of a bare path such as `/a/b`.
export const getPathSegments = (value: string | URL): Array<string> => {
  const isBarePath = isString(value) && barePathRegex.test(stripUrlIgnorableChars(value))
  const base = isBarePath ? placeholderBaseUrl : undefined

  // biome-ignore lint/plugin/useGetPathSegments: This is getPathSegments.
  return parseUrl(value, base)?.pathname.split('/').filter(Boolean) ?? []
}

// The origin a url can be rebuilt on. A url with no host, such as `javascript:/@user/123`, or with
// a scheme the URL standard does not know, has an opaque origin, which serializes as `null`.
export const getOrigin = (value: Nullish<string | URL>): string | undefined => {
  // biome-ignore lint/plugin/useGetOrigin: This is getOrigin.
  const origin = parseUrl(value)?.origin

  if (!origin || origin === 'null') {
    return
  }

  return origin
}

// A fully qualified `example.com.` ends in a dot that no domain pattern carries.
// See: https://www.rfc-editor.org/rfc/rfc1034#section-3.1.
export const getHostname = (url: string | URL): string | undefined => {
  const hostname = parseUrl(url)?.hostname

  if (!hostname) {
    return
  }

  return hostname.endsWith('.') ? hostname.slice(0, -1) : hostname
}

const nonAsciiRegex = /[\u0080-\uffff]/

// A domain pattern is read the way getHostname reads a hostname: trimmed, without the trailing dot
// of `example.com.`, and in punycode, as URL.hostname holds a Unicode domain like `bücher.de`.
// See: https://url.spec.whatwg.org/#concept-domain-to-ascii.
const normalizeDomain = (domain: string): string => {
  const trimmed = domain.trim()
  const bare = trimmed.endsWith('.') ? trimmed.slice(0, -1).trimEnd() : trimmed

  if (!nonAsciiRegex.test(bare)) {
    return bare
  }

  return parseUrl(`http://${bare}`)?.hostname ?? bare
}

// A DNS name holds at most 127 labels, so it has at most 126 parents.
// See: https://datatracker.ietf.org/doc/html/rfc1035#section-2.3.4.
const maxParentDomains = 126

// The domains a hostname is a strict subdomain of, longest first: `b.example.com`, `example.com`
// and `com` for `a.b.example.com`. Only the shortest 126 are kept, so a crafted host of
// thousands of labels costs one pass, not one pass per label.
export const getParentDomains = (hostname: string): Array<string> => {
  const dots: Array<number> = []

  for (let index = hostname.indexOf('.'); index !== -1; index = hostname.indexOf('.', index + 1)) {
    dots.push(index)
  }

  return dots.slice(-maxParentDomains).map((index) => hostname.slice(index + 1))
}

const keepValue = (value: string): string => value

const lowerDomainCacheLimit = 1000
const lowerDomainCache = new Map<string, string>()

// A domain pattern as isHostOf, isSubdomainOf and getSubdomain compare it, normalized and
// lowercased once per distinct pattern. The cache empties when full, so patterns built per call
// cannot grow it.
const toLowerDomain = (domain: string): string => {
  let lowerDomain = lowerDomainCache.get(domain)

  if (lowerDomain === undefined) {
    lowerDomain = normalizeDomain(domain).toLowerCase()

    if (lowerDomainCache.size >= lowerDomainCacheLimit) {
      lowerDomainCache.clear()
    }

    lowerDomainCache.set(domain, lowerDomain)
  }

  return lowerDomain
}

// Whether the hostname ends in `.${domain}`, both lowercased by the caller. An empty domain leaves
// only the dot.
const endsWithDomain = (lowerHostname: string, lowerDomain: string): boolean => {
  return lowerHostname.at(-lowerDomain.length - 1) === '.' && lowerHostname.endsWith(lowerDomain)
}

// A RegExp entry is tested against the whole hostname, as isAnyOf tests it, so anchor it to match
// whole domains: `/^example\.(?:com|[a-z]{2})$/` for `example.com` and `example.de`.
export const isHostOf = (url: string | URL, hosts: Pattern | ReadonlyArray<Pattern>): boolean => {
  const hostname = getHostname(url)

  if (!hostname) {
    return false
  }

  // The hostname is lowercased once for the whole list, which isAnyOf would repeat for every entry,
  // so a string entry is lowercased here and compared through a parser that keeps both as they are.
  const lowerHostname = hostname.toLowerCase()

  for (const host of toPatternList(hosts)) {
    if (host instanceof RegExp) {
      if (isAnyOf(hostname, host)) {
        return true
      }

      continue
    }

    if (isAnyOf(lowerHostname, toLowerDomain(host), keepValue)) {
      return true
    }
  }

  return false
}

// A RegExp entry is tested against each parent domain of the hostname, so `/^example\.[a-z]{2}$/`
// matches `alice.example.de` and not `example.de` itself.
export const isSubdomainOf = (
  url: string | URL,
  domains: Pattern | ReadonlyArray<Pattern>,
): boolean => {
  const hostname = getHostname(url)

  if (!hostname) {
    return false
  }

  const lowerHostname = hostname.toLowerCase()
  const patterns: Array<RegExp> = []

  for (const domain of toPatternList(domains)) {
    if (domain instanceof RegExp) {
      patterns.push(domain)
      continue
    }

    if (endsWithDomain(lowerHostname, toLowerDomain(domain))) {
      return true
    }
  }

  if (patterns.length === 0) {
    return false
  }

  return getParentDomains(hostname).some((parent) => isAnyOf(parent, patterns))
}

// See: https://fetch.spec.whatwg.org/#http-scheme.
export const isHttpUrl = (url: string | URL): boolean => {
  const scheme = parseUrl(url)?.protocol

  if (!scheme) {
    return false
  }

  return httpSchemes.includes(scheme)
}

export const parseHttpUrl = (
  value: Nullish<string | URL>,
  base?: string | URL,
): URL | undefined => {
  const url = parseUrl(value, base)

  if (!url || !httpSchemes.includes(url.protocol)) {
    return
  }

  return url
}

export const isHostOrSubdomainOf = (
  url: string | URL,
  domains: Pattern | ReadonlyArray<Pattern>,
): boolean => {
  return isHostOf(url, domains) || isSubdomainOf(url, domains)
}

// Whether a url sits on one of the patterns' hosts, on a path its pattern allows. The host is
// parsed, so a host named in another url's query or path never matches. A url with no host of its
// own, such as a path, reads against a placeholder host no pattern names.
export const matchesHostPattern = (
  value: string,
  patterns: ReadonlyArray<HostPattern>,
): boolean => {
  const url = parseUrl(value, placeholderBaseUrl)

  if (!url) {
    return false
  }

  return patterns.some((pattern) => {
    // search ignores lastIndex, so a global or sticky path regex matches every url alike.
    return (
      isHostOrSubdomainOf(url, pattern.host) &&
      (!pattern.path || url.pathname.search(pattern.path) !== -1)
    )
  })
}

// A browser trims C0 controls and spaces from both ends, so \x01javascript: runs. Inside the
// url it drops only tabs and newlines: java\tscript: runs, java script: is a relative path.
// See: https://url.spec.whatwg.org/#concept-basic-url-parser.
const c0ControlOrSpaceClass = '[\\x00-\\x20]+' // C0 controls and space

// The lookbehind starts the trailing match only at the head of a run, so a long run of inner
// spaces is read once.
const urlEdgeCharsRegex = new RegExp(
  `^${c0ControlOrSpaceClass}|(?<![\\x00-\\x20])${c0ControlOrSpaceClass}$`,
  'g',
)
const urlTabOrNewlineRegex = /[\t\n\r]/g

// The url as a browser reads its scheme, for testing it against a scheme regex.
export const stripUrlIgnorableChars = (url: string): string => {
  return url.replace(urlEdgeCharsRegex, '').replace(urlTabOrNewlineRegex, '')
}

const javascriptSchemeRegex = /^javascript:/i

const deadHrefs = ['', '#']

// An empty, bare # or javascript: href looks clickable and goes nowhere. Both tests read the href
// as a browser does, so `\x01#` is a bare # and a lone NBSP is a relative path.
export const isDeadHref = (href: string): boolean => {
  const read = stripUrlIgnorableChars(href)

  return deadHrefs.includes(read) || javascriptSchemeRegex.test(read)
}

// The labels in front of the first domain the hostname is a subdomain of, lowercased: `alice` for
// `alice.example.com`, `a.b` for `a.b.example.com`. A URL of another scheme keeps the case of its
// hostname, so it is lowercased here, as `isSubdomainOf` compares. Entries are tried in list order.
// A RegExp entry that matches several parent domains takes the longest, so
// `/^(?:blog\.)?example\.com$/` reads `alice` from `alice.blog.example.com`, not `alice.blog`.
export const getSubdomain = (
  url: string | URL,
  domains: Pattern | ReadonlyArray<Pattern>,
): string | undefined => {
  const hostname = getHostname(url)?.toLowerCase()

  if (!hostname) {
    return
  }

  let parents: Array<string> | undefined

  for (const domain of toPatternList(domains)) {
    if (isString(domain)) {
      const name = toLowerDomain(domain)

      // An empty entry names no domain, so `example.com..` yields no label.
      if (name && endsWithDomain(hostname, name)) {
        return hostname.slice(0, -name.length - 1)
      }

      continue
    }

    if (!parents) {
      parents = getParentDomains(hostname)
    }

    const parent = parents.find((candidate) => isAnyOf(candidate, domain))

    if (parent) {
      return hostname.slice(0, -parent.length - 1)
    }
  }
}

// A path segment arrives percent-encoded, unlike a query value, which `searchParams` decodes. A
// malformed escape such as `%E0` returns undefined, so `decodePathSegment(value) ?? value` keeps it.
// See: https://www.rfc-editor.org/rfc/rfc3986#section-2.1.
export const decodePathSegment = (segment: string | undefined): string | undefined => {
  if (segment === undefined) {
    return
  }

  try {
    // biome-ignore lint/plugin/useDecodePercent: A malformed escape returns undefined here, where decodePercent keeps it.
    return decodeURIComponent(segment)
  } catch {}
}

const escapeRunRegex = /(?:%[0-9A-Fa-f]{2})+/g

// The byte count of the UTF-8 sequence a lead byte starts, or 0 for a byte no sequence starts with.
// See: https://www.rfc-editor.org/rfc/rfc3629#section-4.
export const getSequenceLength = (byte: number): number => {
  if (byte < 0x80) {
    return 1
  }

  if (byte >= 0xc2 && byte < 0xe0) {
    return 2
  }

  if (byte >= 0xe0 && byte < 0xf0) {
    return 3
  }

  if (byte >= 0xf0 && byte < 0xf5) {
    return 4
  }

  return 0
}

const decodeEscapeRun = (run: string): string => {
  try {
    // biome-ignore lint/plugin/useDecodePercent: This is part of decodePercent.
    return decodeURIComponent(run)
  } catch {}

  const count = run.length / 3
  let decoded = ''
  let index = 0

  while (index < count) {
    const start = index * 3
    const length = getSequenceLength(Number.parseInt(run.slice(start + 1, start + 3), 16))

    if (length && index + length <= count) {
      try {
        // biome-ignore lint/plugin/useDecodePercent: This is part of decodePercent.
        decoded += decodeURIComponent(run.slice(start, start + length * 3))
        index += length
        continue
      } catch {}
    }

    decoded += run.slice(start, start + 3)
    index += 1
  }

  return decoded
}

// Decodes every escape that forms valid UTF-8 and keeps the rest as written, where
// `decodeURIComponent` throws and `URLSearchParams` writes U+FFFD. A `%` without two hex digits, or
// a byte of a legacy charset such as `%E9` for é in Latin-1, stays, so the url keeps its bytes.
export const decodePercent = (value: string): string => {
  if (!value.includes('%')) {
    return value
  }

  return value.replace(escapeRunRegex, decodeEscapeRun)
}

// The escape of a character below U+0100 as one byte, as `%09` for a tab or `%2A` for `*`.
export const toPercentEscape = (character: string): string => {
  return `%${character.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`
}

const decodeComparablePathSegment = (segment: string): string => {
  return decodePercent(segment).replaceAll('%', '%25').replaceAll('/', '%2F')
}

// A path decoded segment by segment, so `%40` and `@` compare equal. A decoded `%` and `/` are
// written back as `%25` and `%2F`, so `%252F` stays apart from `%2F` and no segment splits.
export const decodePath = (path: string): string => {
  if (!path.includes('%')) {
    return path
  }

  return path.split('/').map(decodeComparablePathSegment).join('/')
}

// Decode base64 into the raw binary string (one character per byte). `atob` drops whitespace, so a
// space a feed left in the value is skipped. A caller reading the value from a query keeps a raw
// `+` as written, since a form decoder turns it into a space this cannot tell from whitespace.
export const decodeBase64Binary = (value: string): string | undefined => {
  try {
    // biome-ignore lint/plugin/useDecodeBase64: This is decodeBase64Binary.
    return atob(value)
  } catch {}
}

const utf8Decoder = /* @__PURE__ */ new TextDecoder('utf-8', { fatal: true })

// Whether a binary string, one character per byte as `atob` returns it, holds valid UTF-8. A
// target that has to be UTF-8 text, such as a feed url, can refuse bytes `decodeBase64` would
// keep as `%XX` for a legacy charset.
export const isUtf8Binary = (binary: string): boolean => {
  try {
    utf8Decoder.decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)))

    return true
  } catch {
    return false
  }
}

// Each byte goes through `decodePercent` as an escape, so a UTF-8 sequence decodes and a byte of a
// legacy charset stays as `%XX`, where `TextDecoder` would write U+FFFD.
export const decodeBase64 = (value: string): string | undefined => {
  const binary = decodeBase64Binary(value)

  if (binary === undefined) {
    return
  }

  let encoded = ''

  for (let index = 0; index < binary.length; index++) {
    const byte = binary.charCodeAt(index)

    if (byte < 0x80 && !binary.startsWith('%', index)) {
      encoded += binary[index]
      continue
    }

    encoded += toPercentEscape(binary[index])
  }

  return decodePercent(encoded)
}

const toBase64 = (base64Url: string): string => {
  return base64Url.replaceAll('-', '+').replaceAll('_', '/')
}

export const decodeBase64Url = (value: string): string | undefined => {
  return decodeBase64(toBase64(value))
}

export const decodeBase64UrlBinary = (value: string): string | undefined => {
  return decodeBase64Binary(toBase64(value))
}

const pathSegmentEscapeRegex = /[/?#\\\s]/g

// A decoded value written into a url path stays one segment. Only the characters that would open
// a new segment, a query or a fragment, and whitespace are escaped, so an `@`, `=`, `:` or `%` the
// value holds reads as written. A url parser reads `\` as `/` in an http path, so it is escaped.
export const encodePathSegment = (value: string): string => {
  return value.replace(pathSegmentEscapeRegex, (character) => encodeURIComponent(character))
}

type ParamPairs = Array<[string, string]>

// A query or fragment name or value decoded as a form: a `+` is a space and an escaped `%2B` a
// plus, and an escape that is no UTF-8 stays as written, as `decodePercent` keeps it.
export const decodeFormPart = (part: string): string => {
  return decodePercent(part.replaceAll('+', ' '))
}

// URLSearchParams drops a `?` opening its text, so `page??utm_source=x` reads `utm_source` once
// the url's own `?` is gone, and `#?a=1` reads `a` once the `#` is.
const dropOpeningQuestionMark = (text: string): string => {
  return text.startsWith('?') ? text.slice(1) : text
}

const readPairs = (
  text: string | undefined,
  prefix: string,
  options?: ParamOptions,
): Array<[string, string]> | undefined => {
  if (text === undefined) {
    return
  }

  const pairs: Array<[string, string]> = []
  const unprefixed = text.startsWith(prefix) ? text.slice(1) : text
  const body = dropOpeningQuestionMark(unprefixed)

  for (const pair of body.split('&')) {
    if (!pair) {
      continue
    }

    const separator = pair.indexOf('=')

    // A valueless flag such as `?live` reads as an empty value, as URLSearchParams reads it.
    if (separator === -1) {
      pairs.push([decodeFormPart(pair), ''])
      continue
    }

    const name = decodeFormPart(pair.slice(0, separator))
    const value = pair.slice(separator + 1)

    pairs.push([name, options?.decodeValues === false ? value : decodeFormPart(value)])
  }

  return pairs
}

const readQuerySource = (
  source: ParamSource | undefined,
  options?: ParamOptions,
): ParamPairs | undefined => {
  return readPairs(source instanceof URL ? source.search : source, '?', options)
}

// Every pair of a url's query or a query string, its name and value decoded as a form, in order.
export const getQueryPairs = (source: string | URL): Array<[string, string]> => {
  return readPairs(source instanceof URL ? source.search : source, '?') ?? []
}

const readFragmentSource = (
  source: ParamSource | undefined,
  options?: ParamOptions,
): ParamPairs | undefined => {
  return readPairs(source instanceof URL ? source.hash : source, '#', options)
}

const readParamValues = (
  params: ParamPairs | undefined,
  name: string,
  options?: ParamOptions,
): Array<string> => {
  const values: Array<string> = []

  if (!params) {
    return values
  }

  const lowercaseName = name.toLowerCase()

  for (const [key, value] of params) {
    // biome-ignore lint/plugin/useAnyOfOrSameText: The name is folded once before the loop, and isAnyOf would fold and trim both sides per pair.
    if (key.toLowerCase() !== lowercaseName) {
      continue
    }

    const read = options?.trimValues === false ? value : value.trim()

    // An empty value reads as missing by default, so a `??` fallback moves on to its next source.
    if (read || options?.preserveEmptyValues) {
      values.push(read)
    }
  }

  return values
}

const hasParam = (params: ParamPairs | undefined, name: string): boolean => {
  if (!params) {
    return false
  }

  const lowercaseName = name.toLowerCase()

  for (const [key] of params) {
    // biome-ignore lint/plugin/useAnyOfOrSameText: The name is folded once before the loop, and isAnyOf would fold and trim both sides per pair.
    if (key.toLowerCase() === lowercaseName) {
      return true
    }
  }

  return false
}

const readParams = (
  params: ParamPairs | undefined,
  names: ReadonlyArray<string>,
  options?: ParamOptions,
): Record<string, string> => {
  const picked: Record<string, string> = {}

  for (const name of names) {
    const value = readParamValues(params, name, options)[0]

    if (value !== undefined) {
      setKey(picked, name, value)
    }
  }

  return picked
}

// Whether a query parameter whose name matches in any case is present, valueless or not, as a
// flag such as `?live` is read. A string source is bare query text, never a url: pass a url as `URL`.
export const hasQueryParam = (source: ParamSource | undefined, name: string): boolean => {
  return hasParam(readQuerySource(source), name)
}

// Every value of a query parameter whose name matches in any case, `?V=` for `v`, in query order,
// each trimmed, with an empty one left out. A string source is bare query text, never a url: pass
// a url as `URL`.
export const getQueryParamValues = (
  source: ParamSource | undefined,
  name: string,
  options?: ParamOptions,
): Array<string> => {
  return readParamValues(readQuerySource(source, options), name, options)
}

// The first non-empty value of a query parameter whose name matches in any case, trimmed. A
// valueless flag such as `?live` reads as missing: test it with `hasQueryParam`. A string source
// is bare query text, never a url: pass a url as `URL`.
export const getQueryParam = (
  source: ParamSource | undefined,
  name: string,
  options?: ParamOptions,
): string | undefined => {
  return getQueryParamValues(source, name, options)[0]
}

// The first value of each named query parameter present, matched in any case and keyed by the
// name as passed. A string source is bare query text, never a url: pass a url as `URL`.
export const getQueryParams = (
  source: ParamSource | undefined,
  names: ReadonlyArray<string>,
  options?: ParamOptions,
): Record<string, string> => {
  return readParams(readQuerySource(source, options), names, options)
}

// Whether a fragment parameter is present, read as `hasQueryParam` reads a query. A string source
// is bare fragment text, with or without its `#`, never a url.
export const hasFragmentParam = (source: ParamSource | undefined, name: string): boolean => {
  return hasParam(readFragmentSource(source), name)
}

// Every value of a fragment parameter, `#t=30&t=60`, read as `getQueryParamValues` reads a query.
// A string source is bare fragment text, with or without its `#`, never a url.
export const getFragmentParamValues = (
  source: ParamSource | undefined,
  name: string,
  options?: ParamOptions,
): Array<string> => {
  return readParamValues(readFragmentSource(source, options), name, options)
}

// The first value of a fragment parameter, read as `getQueryParam` reads a query. A string
// source is bare fragment text, with or without its `#`, never a url.
export const getFragmentParam = (
  source: ParamSource | undefined,
  name: string,
  options?: ParamOptions,
): string | undefined => {
  return getFragmentParamValues(source, name, options)[0]
}

// The first value of each named fragment parameter, read as `getQueryParams` reads a query. A
// string source is bare fragment text, with or without its `#`, never a url.
export const getFragmentParams = (
  source: ParamSource | undefined,
  names: ReadonlyArray<string>,
  options?: ParamOptions,
): Record<string, string> => {
  return readParams(readFragmentSource(source, options), names, options)
}

const queryValueEscapeRegex = /[&#%+\s]/g
const queryNameEscapeRegex = /[&#%+=\s]/g
const openingQuestionMarkRegex = /^\?/
const escapedOpeningQuestionMarkRegex = /^%3F/

// A query reader drops a `?` that opens the text, so a name starting with one would lose it.
const escapeOpeningQuestionMark = (query: string): string => {
  return query.replace(openingQuestionMarkRegex, '%3F')
}

// A value of `true` writes the name alone, a flag such as `?xml` that `hasQueryParam` reads.
type QueryValue = string | number | true

const composePairs = (params: Record<string, QueryValue> | undefined): string => {
  const escapeName = (name: string) => {
    return name.replace(queryNameEscapeRegex, (character) => encodeURIComponent(character))
  }
  const escapeValue = (value: string) => {
    return value.replace(queryValueEscapeRegex, (character) => encodeURIComponent(character))
  }
  const pairs: Array<string> = []

  for (const [name, value] of Object.entries(params ?? {})) {
    if (value === true) {
      pairs.push(escapeName(name))
      continue
    }

    const text = String(value)

    if (!text) {
      continue
    }

    pairs.push(`${escapeName(name)}=${escapeValue(text)}`)
  }

  return escapeOpeningQuestionMark(pairs.join('&'))
}

// Name and value pairs joined into a query ready to append, or an empty string for none. A pair
// with an empty value is left out, and one valued `true` is written as the name alone. Query
// readers hand back a decoded value, so a `%` or `+` it holds is escaped again, along with
// whitespace and what would end a name, a pair or the query. An `@` stays as written.
export const composeQuery = (params?: Record<string, QueryValue>): string => {
  const pairs = composePairs(params)

  return pairs ? `?${pairs}` : ''
}

// The pairs of `composeQuery`, escaped the same way, joined into a fragment ready to append.
export const composeFragment = (params?: Record<string, QueryValue>): string => {
  const pairs = composePairs(params)

  return pairs ? `#${pairs}` : ''
}

// The url's query with only the pairs whose name the predicate keeps, ready to append, or an empty
// string for none. Each pair stays as written, so a repeated name and a bracketed one such as
// `size[w]` come back unchanged.
export const filterQuery = (url: URL, isKept: (name: string) => boolean): string => {
  const pairs = url.search.slice(1).split('&')
  const keptPairs = pairs.filter((pair, index) => {
    const named = index === 0 ? dropOpeningQuestionMark(pair) : pair
    const separator = named.indexOf('=')
    const name = decodeFormPart(separator === -1 ? named : named.slice(0, separator))

    return !!name && isKept(name)
  })

  if (keptPairs.length === 0) {
    return ''
  }

  const query = keptPairs.join('&')

  return `?${keptPairs[0] === pairs[0] ? query : escapeOpeningQuestionMark(query)}`
}

// Keyed by the array itself, so an array changed after its first use keeps its old set.
const strippedParamsCache = new WeakMap<ReadonlyArray<string>, Set<string>>()

const getStrippedParamsSet = (params: ReadonlyArray<string>): Set<string> => {
  let cached = strippedParamsCache.get(params)

  if (!cached) {
    cached = new Set(params.map((param) => param.toLowerCase()))
    strippedParamsCache.set(params, cached)
  }

  return cached
}

const ipv4Regex = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/

// IPv6 addresses have 2-7 colons with hex segments. This is intentionally loose - URL constructor
// validates the actual format, this just filters obvious non-IPv6 strings like single-label
// hostnames. URL.hostname wraps the address in brackets, so either bracket is optional.
const ipv6Regex = /^\[?([0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}\]?$/i

const wwwPrefixRegex = /^(?:www\.)+(?=.*\.)/
// Dot-separated labels of 1 to 63 letters, digits, `_` and `-`, with one optional final dot.
const hostnameRegex = /^[a-z0-9_-]{1,63}(?:\.[a-z0-9_-]{1,63})*\.?$/i
// A dot, a letter, then up to five letters or digits: `.xml` and `.ashx`, not the `.0` of `/rss/2.0`.
const fileExtensionRegex = /\.[a-z][a-z0-9]{0,5}$/i

// Only an unreserved character means the same encoded and literal. A reserved one like `+` or `,`
// can carry meaning to the server once decoded.
// See: https://www.rfc-editor.org/rfc/rfc3986#section-6.2.2.2.
const unreservedCharsRegex = /[a-zA-Z0-9._~-]/
const schemePrefixRegex = /^https?:\/\//
const percentEscapeOrLettersRegex = /%[0-9A-Fa-f]{2}|[A-Z]+/g
const plusRegex = /\+/g
const httpSchemeRegex = /^http:\/\//i
const httpsSchemeRegex = /^https:\/\//i

// A run after `scheme:` or `scheme%3A` belongs to a url carried in the path, `/web/{ts}/https://…`.
const repeatedSlashesRegex = /(?<!:|%3a)\/{2,}/gi

const leadingWhitespaceChars = [' ', '\t', '\n']
const httpsLetter = 's'
const relativeLeadChars = ['/', '.', '?', '#']
const localhostRegex = /^localhost(?:[:/?#]|$)/i
const portRegex = /^\d+(?:[/?#]|$)/

// A bare `www.` host with a colon and no port, as in `www.example.com:/ep.mp3`. A dotted name
// without `www.` stays, since an app scheme such as `com.example.app:/callback` reads the same.
// `www.https://example.com` names no host: the text before its colon ends in a scheme.
const wwwEmptyPortRegex = /^(www\.(?!https?:\/\/)[^/?#:@]+):(?=[/?#]|$)/i
const schemeColonRegex = /^[^/]*:/
// Ends the scheme and the host, so a colon or a dot behind it belongs to the path or the query.
const hostEndRegex = /[/?#]/
const escapedHostEndRegex = /%(?:2F|3F|23)/i
const missingColonSchemeRegex = /^https?[;\s=.\\]*\/\//i

// A URL with a port or only dots where its host belongs, as `http://:8080/feed` and
// `https:///./tags`. Without the separator, the port or the first folder would read as the host.
const missingHostRegex = /^https?:\/{2,}(?:\.+|:\d+)(?:[/?#]|$)/i

// Fast path: valid http(s):// followed by hostname char (excludes lone 'w' to avoid partial 'www').
const validUrlRegex = /^https?:\/\/(?:www\.|[a-vx-z0-9])/i

// A space a CMS left after the scheme also comes percent-encoded, as `%20` or `%C2%A0`. No host
// starts with one, so `http://%20example.com` is the space form of `http:// example.com`.
const separatorChar = String.raw`(?:[:;\s=.\\/]|%20|%c2%a0)`

// A separator between a scheme and the rest carries at least one character that cannot appear in a
// hostname. A run of dots alone is a label boundary, so the host `tp.example` is not
// `tp://example`.
const schemeSeparator = String.raw`\.*[:;\s=\\/]${separatorChar}*`

// After the leading scheme a lone `/` is a path separator, not a typo, so the relative path
// `/hp/support` is not `hp://support`. That separator needs a colon or at least two characters.
const leadingSchemeSeparator = String.raw`\.*(?::${separatorChar}*|[;\s=\\/]${separatorChar}+)`

// A `www` with a slash for its dot, as in `http://www/example.com`, is followed by a dotted name.
// Without one, `www` is the whole host, as in `http://www/wiki`.
const misplacedWwwPattern = String.raw`www(?:\.|/(?=[./]*[^./?#\\][^/?#\\]*[.。．｡]))[./]*`

// Doubled/nested scheme pattern - captures the INNER scheme which takes precedence.
// Matches: http:http://, https:https://, http://https//, htp://ttps://, etc. An inner match
// followed by `:` and a digit is a host with a port, as in `http://tps:8080`, and one followed by
// an `@` before any `/?#\` is part of a username, as in `https://http:secret@host` or
// `https://http=user@host`. Both are skipped.
const doubledSchemeRegex = /* @__PURE__ */ new RegExp(
  String.raw`^\/?[htps]{2,7}${leadingSchemeSeparator}([htps]{2,7})(?!:\d|[^/?#\\]*@)(${schemeSeparator})(${misplacedWwwPattern})?`,
  'i',
)

// Single malformed scheme pattern - for typos, wrong separators, etc. Must start with h (or /h)
// to be HTTP-like. Allows colons within letters (http:s//).
const singleMalformedRegex = /* @__PURE__ */ new RegExp(
  String.raw`^\/?(h[htps():]{1,10}|t{1,2}ps?)(${leadingSchemeSeparator})(${misplacedWwwPattern})?`,
  'i',
)

// Without a colon, only a token spelled with both `t` and `p` reads as a scheme, so the host `hp`
// in `http://hp/support` and the relative path `hp//x` stay as they are.
const isSchemeToken = (token: string, separator: string): boolean => {
  return (
    `${token}${separator}`.includes(':') || (includesAnyOf(token, 't') && includesAnyOf(token, 'p'))
  )
}

// A `,` or `.` after a single slash can be a decoded `%2C` or `%2E`: a `%2F%2F` that lost one `F`
// takes the first host letter as its second hex digit, so `%2F%2cexample.com` decodes to
// `/,example.com`. The host then has two readings, `example.com` and `cexample.com`, and the url
// stays as written.
const brokenSlashEscapeRegex = /^[^/]*\/[,.]/

// A path, or an empty port before a path, a query, a fragment or the end, follows a host: `/x`,
// `:/x`, `:?b=1`, `:#x` and `:`.
const hostSeparatorRegex = /^\.*(?:[\\/]|:(?:[\\/](?!\s*[\\/])|[?#]|$))/

// Inside a URL, a token without both `t` and `p` can be the host, as in `http://hp:/x` and
// `http://hp/::1`. It is a scheme only where a colon follows it and no host could stand there.
const isInnerSchemeToken = (token: string, separator: string, rest: string): boolean => {
  return (
    isSchemeToken(token, '') ||
    (separator.includes(':') && !hostSeparatorRegex.test(`${separator}${rest}`))
  )
}

// Repairs a malformed http or https scheme: typos such as `htp://`, a missing, doubled or split
// colon, wrong separators or extra slashes, a doubled scheme, junk after it, `http(s)://`, and a
// misplaced `www` or one missing its dot.
export const fixMalformedScheme = (url: string): string => {
  const doubledMatch = doubledSchemeRegex.exec(url)
  const isDoubled =
    !!doubledMatch &&
    isInnerSchemeToken(doubledMatch[1], doubledMatch[2], url.slice(doubledMatch[0].length))

  // Dots before a full URL, as in `http://./https://example.com`, leave that URL as the one reading.
  if (missingHostRegex.test(url) && !(isDoubled && doubledMatch[2].includes(':'))) {
    return url
  }

  // Fast path: valid URL without doubled scheme.
  if (validUrlRegex.test(url) && !doubledMatch) {
    return url
  }

  if (isDoubled) {
    const inner = doubledMatch[1]
    const www = doubledMatch[3]
    const rest = url.slice(doubledMatch[0].length)

    if (brokenSlashEscapeRegex.test(`${doubledMatch[2]}${rest}`)) {
      return url
    }
    const scheme = includesAnyOf(inner, httpsLetter) ? 'https://' : 'http://'

    return `${scheme}${www ? 'www.' : ''}${rest}`
  }

  const singleMatch = singleMalformedRegex.exec(url)

  if (singleMatch && isSchemeToken(singleMatch[1], singleMatch[2])) {
    const fullMatch = singleMatch[0]
    const www = singleMatch[3]
    const rest = url.slice(fullMatch.length)

    if (brokenSlashEscapeRegex.test(`${singleMatch[2]}${rest}`)) {
      return url
    }
    const scheme = includesAnyOf(fullMatch, httpsLetter) ? 'https://' : 'http://'

    return `${scheme}${www ? 'www.' : ''}${rest}`
  }

  return url
}

const authorityRegex = /^(?:[a-z][a-z\d+.-]*:)?\/\/[^/?#\\]*/i
const doubledDotRegex = /(?<!\.)\.\.(?!\.)/g
const hostPortRegex = /:\d*$/
const invisibleEndRegex = /* @__PURE__ */ new RegExp(
  `(?:${invisibleClass}|${encodedInvisible})$`,
  'iu',
)

// The longest escape of an invisible character, `%E2%80%8B`.
const invisibleEscapeLength = 9

// No host holds an invisible character, so one behind the name or the port was pasted with the
// link, literal or encoded. One regex over the whole run gives up on a long one in Bun.
const trimInvisibleHostTail = (host: string): string => {
  const port = hostPortRegex.exec(host)?.[0] ?? ''
  let end = host.length - port.length
  let match: RegExpExecArray | null

  do {
    match = invisibleEndRegex.exec(host.slice(Math.max(0, end - invisibleEscapeLength), end))
    end -= match?.[0].length ?? 0
  } while (match)

  return `${host.slice(0, end)}${port}`
}

// A host name never ends in one of these: a run of them is punctuation from the text around a link.
const trailingHostJunkChars = [
  ')',
  ',',
  "'",
  '&',
  ':', // An empty port, which the URL parser drops
]

// Repairs a host whose junk has one reading. Only the host between `//` and the first `/`, `?`, `#`
// or `\` is read, so the path, the query, the fragment and a url carried in them stay as written.
export const fixMalformedHost = (url: string): string => {
  const authority = authorityRegex.exec(url)?.[0]

  if (!authority) {
    return url
  }

  const hostStart = Math.max(authority.indexOf('//') + 2, authority.lastIndexOf('@') + 1)
  const host = trimInvisibleHostTail(authority.slice(hostStart))
  const rest = url.slice(authority.length)
  let hostEnd = host.length

  while (hostEnd > 0 && trailingHostJunkChars.includes(host.charAt(hostEnd - 1))) {
    hostEnd--
  }

  // An empty label holds no name, so a doubled dot is one label separator and a dot opening the
  // host separates nothing. A run of three or more dots is an ellipsis marking text cut off, which
  // has no single reading, so it stays as written.
  let fixedHost = host.slice(0, hostEnd).replace(doubledDotRegex, '.')

  if (fixedHost.startsWith('.') && !fixedHost.startsWith('..')) {
    fixedHost = fixedHost.slice(1)
  }

  // A repair that leaves the host ending in a dot has stripped it back to a label that was cut off,
  // as in `www.example..` or `example.com.)`, so the host stays as written but for an invisible
  // tail. A final dot the publisher wrote comes back the same way.
  if (fixedHost.endsWith('.')) {
    return `${url.slice(0, hostStart)}${host}${rest}`
  }

  // A comma opening the host can be a decoded `%2C` whose `C` was the host's first letter, so
  // `,example.com` reads as `example.com` or `cexample.com`.
  if (!fixedHost || fixedHost.startsWith(',')) {
    return url
  }

  return `${url.slice(0, hostStart)}${fixedHost}${rest}`
}

// A site address a CMS put in front of a link that was already complete. Only the same host twice,
// `www.` aside, has one reading. The dot keeps `http://apphttp/app`, whose host is `apphttp`.
const repeatedHostRegex =
  /^(?:https?:)?\/\/(?:www\.)?(?=[^/?#\\]*\.)([^/?#\\@]+)(https?)(?::|%3A)?\/+(?=(?:www\.)?\1(?:(?::\d+)?(?:[/?#]|$)|https?(?::|%3A)?\/))/i

// Turns `http://example.comhttps://example.com/feed` into `https://example.com/feed`.
const dropRepeatedHost = (url: string): string => {
  return url.replace(repeatedHostRegex, (_match, _host, scheme) => `${scheme.toLowerCase()}://`)
}

// A url carried inside another one, as a value or bare, holds its own `?` and `&`. The scheme can
// arrive percent-encoded, as in `?url=https%3A//host/a?b=1`, or be left off, as in `?url=//host/a`.
// The lookbehind starts a match only at the head of a scheme-char run, so a long run is read once.
// The run can open with chars a scheme cannot start with, so they are skipped to the first letter.
const nestedUrlRegex =
  /(?<![a-z\d+.-])([\d+.-]*)[a-z][a-z\d+.-]*(?::|%3A)(?:\/\/|%2F%2F)|(?<=[=?&])(?:\/\/|%2F%2F)/i

// The offset of the first nested url in the value, or -1.
const findNestedUrl = (value: string): number => {
  const match = nestedUrlRegex.exec(value)

  return match ? match.index + (match[1]?.length ?? 0) : -1
}

const httpOrSchemeRelativeRegex = /^(?:https?:)?\/\//i
const slugTailRegex = /[/.-]/
// The lookbehind starts a match only at the head of a whitespace run, so a long run is read once.
const lostSeparatorRegex = /(?<!\s)\s+(?=[A-Za-z_][\w.-]*=)/g
const slashClosedValueRegex = /(=[^&/=]+)\/+(?=&|$)/g

// Repairs a query glued onto a url. The first `&` in the path before any `?` opens the query,
// whatever follows it, and a `?` inside a `name=value` pair becomes `&`. A `?` after a name with no
// `=` stays, and nothing from a nested url on is touched. Whitespace in place of the `&` before a
// pair, as in `h=abc123 portrait=0`, becomes `&`, and a `/` closing a value with no other slash, as
// in `set_id=123/&text=`, is dropped. A query carrying a url keeps its whitespace and slashes.
// A parameter name is a bare word. A tail after a path `&` that holds no `=` but a slash, a hyphen
// or a dot is the rest of a slug or a file name, as in `/company/pack-&-cool-ltd` or
// `/a&b/img.jpg`, so the `&` is content, not glue. An empty tail or a bare name is still glue: a
// player id followed by a flag, as in `/v/{id}&feature`, is the shape 268 feeds carry, and a slug
// such as `/resource/R&B` is the rarer price.
// A fragment written as pairs, as in `#t=98?wmode=opaque`, gets the same `?` repair as a query:
// a `?` after a pair has its value becomes `&`. Nothing from a nested url on is touched.
const fixFragmentPairs = (fragment: string): string => {
  const nestedOffset = findNestedUrl(fragment)
  const ownEnd = nestedOffset === -1 ? fragment.length : nestedOffset
  let fixed = ''
  let hasValue = false

  for (let index = 0; index < ownEnd; index++) {
    const character = fragment[index]

    if (character === '?' && hasValue) {
      fixed += '&'
      hasValue = false
      continue
    }

    if (character === '&') {
      hasValue = false
    }

    if (character === '=') {
      hasValue = true
    }

    fixed += character
  }

  return `${fixed}${fragment.slice(ownEnd)}`
}

const isGlueTail = (head: string, glueIndex: number, pathEnd: number): boolean => {
  const tail = head.slice(glueIndex + 1, pathEnd).split('&')[0] ?? ''

  return tail.includes('=') || !slugTailRegex.test(tail)
}

export const fixMalformedQuery = (url: string): string => {
  // A `data:` or `javascript:` value carries no query, so its `&` and `?` are content.
  if (!httpOrSchemeRelativeRegex.test(url)) {
    return url
  }

  const hashIndex = url.indexOf('#')
  const hasFragment = hashIndex !== -1
  const head = hasFragment ? url.slice(0, hashIndex) : url
  const fragment = hasFragment ? fixFragmentPairs(url.slice(hashIndex)) : ''

  // Nothing from a nested url on is read: it keeps its own `?` and `&`.
  const authorityEnd = head.indexOf('//') + 2
  const nestedOffset = findNestedUrl(head.slice(authorityEnd))
  const hasNestedUrl = nestedOffset !== -1
  const ownEnd = hasNestedUrl ? authorityEnd + nestedOffset : head.length

  const markIndex = head.indexOf('?')
  const hasMark = markIndex !== -1 && markIndex < ownEnd

  // An `&` before the path is part of the credentials or the host, as in `https://a&b@host/`.
  const pathIndex = head.indexOf('/', authorityEnd)
  const pathEnd = hasMark ? markIndex : ownEnd
  const hasPath = pathIndex !== -1 && pathIndex < pathEnd
  const glueIndex = hasPath ? head.indexOf('&', pathIndex) : -1
  const isGlued = glueIndex !== -1 && glueIndex < pathEnd && isGlueTail(head, glueIndex, pathEnd)

  if (!isGlued && !hasMark) {
    return `${head}${fragment}`
  }

  const queryIndex = isGlued ? glueIndex : markIndex
  // An `&` directly before the `?` opens an empty tail, as in `{id}&?rel=0`.
  const isEmptyTail = isGlued && head[glueIndex + 1] === '?'
  const queryStart = queryIndex + (isEmptyTail ? 2 : 1)
  let query = ''
  let hasValue = false

  for (let index = queryStart; index < ownEnd; index++) {
    const character = head[index]
    // Behind a glued tail the publisher's own `?` still starts parameters, as in `{id}&t?rel=0`.
    const isOwnMark = isGlued && index === markIndex
    const isSeparator = character === '?' && (hasValue || isOwnMark)

    if (isSeparator) {
      query += '&'
      hasValue = false
      continue
    }

    if (character === '&') {
      hasValue = false
    }

    if (character === '=') {
      hasValue = true
    }

    query += character
  }

  if (!hasNestedUrl) {
    query = query.replace(lostSeparatorRegex, '&').replace(slashClosedValueRegex, '$1')
  }

  return `${head.slice(0, queryIndex)}?${query}${head.slice(ownEnd)}${fragment}`
}

// A page that escapes its markup twice leaves `&amp;` in the attribute, so every pair after it
// reads as `amp;{name}`. Some publishers write `&#038;`, `&#38;` or `&#x26;` for `&`, and one
// escaped twice leaves it raw, where a url parser reads its `#` as the start of the fragment and
// drops every pair after it. One that percent-encodes its `#` leaves `&%23038;`.
export const fixEscapedAmpersands = (url: string): string => {
  return url.replace(escapedAmpersandRegex, '&')
}

// A space as written or escaped, and a tab or line break escaped, since a url parser drops one
// written. `+` reads as a space in a query only. The lookbehind starts a match only at the head of
// a run, so a long run is read once.
const segmentEdgeSpace = '(?:\\s|%(?:09|0A|0D|20))'
const valueEdgeSpace = '(?:\\s|\\+|%(?:09|0A|0D|20))'

const segmentEdgeSpaceRegex = new RegExp(
  `^${segmentEdgeSpace}+|(?<!${segmentEdgeSpace})${segmentEdgeSpace}+$`,
  'gi',
)
const valueEdgeSpaceRegex = new RegExp(
  `^${valueEdgeSpace}+|(?<!${valueEdgeSpace})${valueEdgeSpace}+$`,
  'gi',
)

// A value of whitespace alone stays, so no segment collapses into its neighbours.
const trimEdgeSpace = (value: string, regex: RegExp): string => {
  return value.replace(regex, '') || value
}

const trimPairValue = (pair: string, regex: RegExp): string => {
  const equalsIndex = pair.indexOf('=')

  if (equalsIndex === -1) {
    return pair
  }

  const value = trimEdgeSpace(pair.slice(equalsIndex + 1), regex)

  return `${pair.slice(0, equalsIndex + 1)}${value}`
}

// The start of an absolute url, its colon plain, escaped or missing.
const urlScheme = String.raw`https?(?:\\?:|%3a|//)|${feedSchemes.join('|')}`

const invisibleLeadRegex = /* @__PURE__ */ new RegExp(
  `^(?:${invisibleClass}|${encodedInvisible})+(?=${urlScheme})`,
  'iu',
)

// The url without the invisible characters in front of its scheme, literal or encoded, as in
// `%20https://example.com`. No site names a folder that way, so they were pasted with the url.
export const trimUrlStart = (url: string): string => {
  return url.replace(invisibleLeadRegex, '')
}

// The url with whitespace stripped from both ends of every path segment, query value and fragment
// pair value, as in `user_id=123@N03 &tags=`, `/photos/name%20/` or `#t=30%20`. A `+` in a fragment
// is a literal plus, so it stays. Names and the host stay as written.
export const trimUrlValues = (url: string): string => {
  // A `data:` or `javascript:` value carries no path or query to trim.
  if (!httpOrSchemeRelativeRegex.test(url)) {
    return url
  }

  const hashIndex = url.indexOf('#')
  const head = hashIndex === -1 ? url : url.slice(0, hashIndex)
  const markIndex = head.indexOf('?')
  const beforeQuery = markIndex === -1 ? head : head.slice(0, markIndex)
  const pathIndex = beforeQuery.indexOf('/', beforeQuery.indexOf('//') + 2)
  const authority = pathIndex === -1 ? beforeQuery : beforeQuery.slice(0, pathIndex)
  const segments = pathIndex === -1 ? [] : beforeQuery.slice(pathIndex).split('/')
  const path = segments.map((segment) => trimEdgeSpace(segment, segmentEdgeSpaceRegex)).join('/')
  const pairs = markIndex === -1 ? [] : head.slice(markIndex + 1).split('&')
  const query =
    markIndex === -1
      ? ''
      : `?${pairs.map((pair) => trimPairValue(pair, valueEdgeSpaceRegex)).join('&')}`
  const fragmentPairs = hashIndex === -1 ? [] : url.slice(hashIndex + 1).split('&')
  const trimmedFragment =
    hashIndex === -1
      ? ''
      : `#${fragmentPairs.map((pair) => trimPairValue(pair, segmentEdgeSpaceRegex)).join('&')}`

  return `${authority}${path}${query}${trimmedFragment}`
}

export const resolveFeedScheme = (url: string, scheme: 'http' | 'https' = 'https'): string => {
  // Feed schemes start with f, r, p, or i, so anything else returns before lowercasing the whole
  // URL. `| 32` lowercases an ASCII letter.
  const firstCharCode = url.charCodeAt(0) | 32

  if (
    firstCharCode !== 102 && // f
    firstCharCode !== 114 && // r
    firstCharCode !== 112 && // p
    firstCharCode !== 105 // i
  ) {
    return url
  }

  const urlLower = url.toLowerCase()

  for (const prefix of feedSchemes) {
    if (!urlLower.startsWith(prefix)) {
      continue
    }

    // Case 1: Wrapping scheme (e.g., feed:https://example.com).
    if (urlLower.startsWith(`${prefix}http://`) || urlLower.startsWith(`${prefix}https://`)) {
      return url.slice(prefix.length)
    }

    // Case 2: Replacing scheme (e.g., feed://example.com).
    if (urlLower.startsWith(`${prefix}//`)) {
      return `${scheme}:${url.slice(prefix.length)}`
    }
  }

  return url
}

// Adds a scheme to a scheme-relative URL like `//example.com` or a bare domain like
// `example.com/feed`. A path, a query, a fragment, or a host with no dot, such as `//Users/x`,
// stays as it is.
export const addMissingScheme = (url: string, scheme: 'http' | 'https' = 'https'): string => {
  // A bracketed IPv6 host holds colons, which the scheme check below would read as a scheme.
  if (url.startsWith('[')) {
    return parseUrl(`${scheme}://${url}`) ? `${scheme}://${url}` : url
  }

  if (wwwEmptyPortRegex.test(url)) {
    return `${scheme}://${url.replace(wwwEmptyPortRegex, '$1')}`
  }

  // Skip if URL already has a real scheme. A scheme may hold a dot, as the registered `z39.50r`
  // and app schemes such as `com.example.app` do, so a dotted name reads as a host only when a
  // port follows the colon, as in `example.com:8080`.
  // See: https://www.rfc-editor.org/rfc/rfc3986#section-3.1.
  const colonIndex = url.indexOf(':')

  if (colonIndex > 0) {
    const beforeColon = url.slice(0, colonIndex)
    const isHostWithPort = beforeColon.includes('.') && portRegex.test(url.slice(colonIndex + 1))
    const hasScheme =
      !isHostWithPort && !hostEndRegex.test(beforeColon) && !localhostRegex.test(url)

    if (hasScheme) {
      return url
    }
  }

  // Case 1: Scheme-relative URL (//example.com).
  if (url.startsWith('//') && !url.startsWith('///')) {
    const parsed = parseUrl(`${scheme}:${url}`)

    if (!parsed) {
      return url
    }

    const hostname = parsed.hostname

    if (hostname.includes('.') || hostname === 'localhost' || isIpAddress(hostname)) {
      return parsed.href
    }

    return url
  }

  // Case 2: Bare domain (example.com/feed).
  // Skip if is a path, a query or a fragment.
  if (relativeLeadChars.includes(url.charAt(0))) {
    return url
  }

  // Dot must be in the hostname, not in the path, the query or the fragment.
  // An escaped slash in front of an `@` belongs to a username, not behind the host.
  const authority = url.split(hostEndRegex, 1)[0]
  const host = authority.includes('@') ? authority : authority.split(escapedHostEndRegex, 1)[0]
  const hasDotInHost = host.includes('.')

  // Exception: localhost is valid without a dot.
  if (!hasDotInHost && !localhostRegex.test(url)) {
    return url
  }

  const firstChar = url.charAt(0)

  if (leadingWhitespaceChars.includes(firstChar)) {
    return url
  }

  return `${scheme}://${url}`
}

// Swaps an existing http or https scheme on a URL. Scheme-relative URLs (`//host`) and other
// schemes (`mailto:`, `data:`, `ftp://`) are left unchanged, and so is any later `http://` inside
// the path or query.
export const upgradeScheme = (url: string, scheme: 'http' | 'https' = 'https'): string => {
  const sourceRegex = scheme === 'https' ? httpSchemeRegex : httpsSchemeRegex

  if (!sourceRegex.test(url)) {
    return url
  }

  const parsed = parseUrl(url)

  if (!parsed) {
    return url.replace(sourceRegex, `${scheme}://`)
  }

  // The setter drops a port that is the new scheme's default, so `http://a.com:443` becomes
  // `https://a.com/`, and `https://a.com:443` arrives already parsed to `https://a.com/`.
  // See: https://url.spec.whatwg.org/#scheme-state.
  parsed.protocol = scheme

  return parsed.href
}

// A url copied out of a JavaScript or JSON string keeps its escapes, as in `http:\/\/example.com\/a`
// or `https:\u002F\u002Fexample.com`, at times behind a second scheme. Only a value whose scheme
// slashes are escaped loses its other backslashes, so one inside an ordinary url stays.
const escapedSchemeRegex = /^(?:https?:\/\/)?https?\\?:(?:\\\/|\\u002f){2}/i
const escapedPunctuationRegex = /\\([^0-9A-Za-z])/g
const escapedCodeUnitRegex = /\\u([0-9A-Fa-f]{4})/g

// A quote mark or a prime, plain or as a percent escape. An editor that curls quotes ends a pair
// with a prime behind a digit, as in `”https://example.com/1″`.
const quoteMark = `["'“”„‘’′″]|%22|%27|%e2%80%(?:9[89cde]|b[23])`
const quoteMarkRegex = /* @__PURE__ */ new RegExp(quoteMark, 'i')
const openingQuoteRegex = /* @__PURE__ */ new RegExp(
  String.raw`^\\*(?:${quoteMark})(?=${urlScheme}|//)`,
  'i',
)
// The slash of a self-closing tag joins the value of an attribute that curly quotes leave unquoted.
const closingQuoteRegex = /* @__PURE__ */ new RegExp(`(?:${quoteMark})/?$`, 'i')
const trailingBackslashesRegex = /(?<!\\)\\+$/

// Markup escaped twice, or written with curly quotes, leaves its quotes in the attribute value, as
// in `"https://example.com/a"`. One with another quote inside stays, since it can be cut out of a
// longer piece of markup.
const dropWrappingQuotes = (url: string): string => {
  if (!openingQuoteRegex.test(url) || !closingQuoteRegex.test(url)) {
    return url
  }

  const inner = url.replace(openingQuoteRegex, '').replace(closingQuoteRegex, '')

  return quoteMarkRegex.test(inner) ? url : inner.replace(trailingBackslashesRegex, '')
}

// A character left as a JSON or script escape in a url whose slashes are plain, as in
// `?w=300\u0026h=200` or `?w=300\x26h=200`. Past 7F a `\xNN` is a byte of an unknown encoding.
// Shift_JIS shows a backslash as a yen sign, and some texts keep that sign.
const escapedCharacterRegex = /(?<![\\¥])[\\¥]+(?:u([0-9A-Fa-f]{4})|x([0-7][0-9A-Fa-f]))/g
// Read again, a decoded `%`, `\` or `¥` would start a new escape and a blank would be trimmed.
const keptEscapeRegex = /[\p{C}\p{Z}%\\¥]/u
// The url parser ends a host at a backslash, so a character decoded there would join the host.
const escapedAuthorityEndRegex =
  /^(?:[A-Za-z][A-Za-z\d+.-]*:[\\/]*|[\\/]{2,})[^/?#\\¥]+[\\¥]+(?:u[0-9A-Fa-f]{4}|x[0-7][0-9A-Fa-f])/
// With no base, a bare `example.com` can be a host, since typed input gets its scheme later.
const escapedBareHostEndRegex =
  /^[^/?#\\¥.]+\.[^/?#\\¥]*[\\¥]+(?:u[0-9A-Fa-f]{4}|x[0-7][0-9A-Fa-f])/

const decodeEscapedCharacters: RepairUrlFn = (url, baseUrl) => {
  const hasEscapedHostEnd =
    escapedAuthorityEndRegex.test(url) || (!baseUrl && escapedBareHostEndRegex.test(url))

  if (hasEscapedHostEnd) {
    return url
  }

  const decodedUrl = url.replace(escapedCharacterRegex, (match, unit, byte) => {
    const character = String.fromCharCode(Number.parseInt(unit ?? byte, 16))

    return keptEscapeRegex.test(character) ? match : character
  })

  // An escaped `&` can open a reference, as in `\u0026amp;`.
  return decodeReferences(decodedUrl)
}

// A url whose percent signs were stripped starts with `https3A2F2F`. A later `2F`, `3F` or `3A`
// can be a lost `/`, `?` or `:` or part of the host, so only a value without one has one reading.
const strippedEscapeSchemeRegex = /^(https?)3A2F2F/i
const strippedDelimiterRegex = /2F|3F|3A/i

// A url escaped whole, as in `https%3A%2F%2Fexample.com%2Fa`, would join the base as a path. A raw
// `/`, `?`, `#` or `&` was never escaped, so the escapes behind it belong to the url.
const encodedUrlRegex = /^https?(?:%3A|:)%2F%2F[^/?#&]*/i
const controlCharRegex = /\p{Cc}/gu
// With its slashes raw, only the colon was escaped, and an escape further on belongs to the url.
const encodedColonRegex = /^(https?)%3A(?=\/\/)/i
// A host holds no `/`, `?` or `#`, so an escaped one behind it, as in `https://example.com%2Fa`,
// was escaped with the rest of the url. In front of an `@` it belongs to a username.
const encodedTailRegex =
  /^((?:https?:)?\/\/(?:[^/?#\\%]*@)?(?![^/?#\\@]*@)[^/?#\\&%]+)(%(?:2F|3F|23)[^/?#\\&]*)/i

// One slash after the scheme, then a folder, as in `https:/blog/post`, or a query, as in `http:/?p=1`.
// A host has a dot, a port, a username or the name `localhost`, and `www`, `http` and an escaped blank
// belong to a broken scheme.
const folderSchemeRegex =
  /^https?:(?=\/(?:\?|(?!(?:localhost|www|https?)(?:[/?#]|$)|[htps]{2,7}\/\/|%(?:[02]|C2%A0|E2%8[01]))(?=[\p{L}\p{N}%_~-])((?:[^\s/\\?#:.@%。．｡]|%(?!2E))+)(?:[/?#]|$)))/iu

// Whether a one-slash url names a folder or a query on `baseUrl`, and not a host.
const isFolderAfterScheme = (url: string, baseUrl: string): boolean => {
  const match = folderSchemeRegex.exec(url)

  if (!match) {
    return false
  }

  // A site on a bare host, such as `http://nas/`, links to itself by that name.
  if (match[1] && isHostOf(baseUrl, match[1])) {
    return false
  }

  return parseHttpUrl(baseUrl) !== undefined
}

// The url parser reads a backslash as a slash.
const ownHostRegex = /^[\\/]{2}/

// A control character stays escaped, since neither markup nor a database text column takes a NUL.
const decodeEscapedUrl = (url: string): string => {
  return decodePercent(url).replace(controlCharRegex, encodeURIComponent)
}

const applyRepairs: RepairUrlFn = (url, baseUrl) => {
  // The repair steps below match from the start of the string, so surrounding whitespace goes
  // first. Every blank character goes, NBSP, U+FEFF and U+0085 too, which the URL parser keeps
  // as part of the URL. See: https://url.spec.whatwg.org/#concept-basic-url-parser.
  let repairedUrl = stripBlankEdges(url)

  repairedUrl = decodeReferences(repairedUrl)
  repairedUrl = trimUrlStart(repairedUrl)
  repairedUrl = dropWrappingQuotes(repairedUrl)

  // INFO: An invisible character at the end of a path, as in `/about%20`, stays. On a link to another
  // site it is nearly always a paste mistake, but a site also publishes its own pages under such
  // names, and those answer 404 without it. Nothing here tells the two apart.
  // repairedUrl = repairedUrl.replace(new RegExp(`(?:${encodedInvisible})+$`, 'i'), '')

  // A reference can spell the backslash of a JavaScript escape, and the escape can spell `&`.
  if (escapedSchemeRegex.test(repairedUrl)) {
    repairedUrl = repairedUrl
      .replace(escapedCodeUnitRegex, (_, code) => String.fromCharCode(Number.parseInt(code, 16)))
      .replace(escapedPunctuationRegex, '$1')
    repairedUrl = decodeReferences(repairedUrl)
  }

  // The url parser drops a tab or line break anywhere, which can join a split reference, `&\namp;`.
  // One behind a backslash continues a script string, so it goes with its backslash above.
  repairedUrl = repairedUrl.replace(urlTabOrNewlineRegex, '')
  repairedUrl = decodeReferences(repairedUrl)

  repairedUrl = repairedUrl.replace(encodedUrlRegex, decodeEscapedUrl)
  repairedUrl = repairedUrl.replace(encodedColonRegex, '$1:')
  repairedUrl = repairedUrl.replace(encodedTailRegex, (_match, origin, tail) => {
    return `${origin}${decodeEscapedUrl(tail)}`
  })

  const strippedEscapeScheme = strippedEscapeSchemeRegex.exec(repairedUrl)

  if (strippedEscapeScheme) {
    const rest = repairedUrl.slice(strippedEscapeScheme[0].length)

    // With two readings the value is not given a scheme, so no caller reads it as a host.
    if (strippedDelimiterRegex.test(rest)) {
      return decodeEscapedCharacters(repairedUrl, baseUrl)
    }

    repairedUrl = `${strippedEscapeScheme[1].toLowerCase()}://${rest}`
  }

  repairedUrl = resolveFeedScheme(repairedUrl)

  // A browser reads `https:/blog/post` on an https page as a path on its host, but takes `blog` for
  // the host when the two schemes differ. Without the scheme it is a path on the base in both.
  if (baseUrl && isFolderAfterScheme(repairedUrl, baseUrl)) {
    repairedUrl = repairedUrl.replace(folderSchemeRegex, '')
  }

  // With a base, a browser reads an href with no colon before its first `/` as a relative path,
  // so `tps//x` and `/http://other.com/x` stay on the base host. Only an exact `http` or `https`
  // then `//`, as in `http//x`, reads as a scheme.
  if (!baseUrl || schemeColonRegex.test(repairedUrl) || missingColonSchemeRegex.test(repairedUrl)) {
    repairedUrl = fixMalformedScheme(repairedUrl)
  }

  repairedUrl = dropRepeatedHost(repairedUrl)
  repairedUrl = fixMalformedHost(repairedUrl)

  // Only a repaired scheme shows where the host ends.
  repairedUrl = decodeEscapedCharacters(repairedUrl, baseUrl)

  // With no base, `example.com/feed` and `feed.xml` have the same shape, so a bare value stays as
  // written: the caller resolves it against a base or adds the scheme to typed input itself.
  if (!baseUrl) {
    if (repairedUrl.startsWith('//')) {
      return addMissingScheme(repairedUrl)
    }

    return repairedUrl
  }

  // With a base, `//host` and a relative path resolve against it. A reference left on another scheme
  // is missing its own, as `localhost:8080/feed` reads as the `localhost:` scheme. A relative path
  // names no host, so `feed.xml` on a `file:` base stays.
  const resolved = parseUrl(repairedUrl, baseUrl)
  const hasOwnHost = ownHostRegex.test(stripUrlIgnorableChars(repairedUrl))

  if (resolved && !isHttpUrl(resolved) && (hasOwnHost || parseUrl(repairedUrl))) {
    return addMissingScheme(repairedUrl)
  }

  // The parser takes the scheme from the base and any run of slashes, so the host of `//=example.com`
  // and `///example.com,` is read for junk only after the join.
  if (resolved && hasOwnHost) {
    const joinedUrl = resolved.href
    const repairedJoinedUrl = applyRepairs(joinedUrl)

    return repairedJoinedUrl === joinedUrl ? repairedUrl : repairedJoinedUrl
  }

  return repairedUrl
}

// Repairs a raw reference from markup or user input where the broken form has one reading, so the
// repaired url is safe to write out. It checks no scheme: resolving the url drops `javascript:`.
// One repair can uncover another, so they run until none applies and a second call changes nothing.
export const repairUrl: RepairUrlFn = (url, baseUrl) => {
  let repairedUrl = url

  for (let pass = 0; pass < 10; pass++) {
    const nextUrl = applyRepairs(repairedUrl, baseUrl)

    if (nextUrl === repairedUrl) {
      return repairedUrl
    }

    repairedUrl = nextUrl
  }

  // Ten passes settle every link a page writes. A half repaired one would change on a second call.
  return url
}

// Joins a relative or protocol-relative reference to the base and answers only with an http(s)
// url. An absolute url comes back as written, since the parser's href would encode a space and
// lowercase a host before a caller could read them. It repairs nothing: run repairUrl first.
export const resolveUrl: ResolveUrlFn = (url, baseUrl) => {
  // An empty href would resolve to the base itself.
  if (!isNonEmptyString(url)) {
    return
  }

  const standalone = parseUrl(url)

  // An invalid base fails the parse even for an absolute href, so the href is parsed again alone.
  const resolved = baseUrl ? (parseUrl(url, baseUrl) ?? standalone) : standalone

  if (!resolved || !isHttpUrl(resolved)) {
    return
  }

  // With a base, `https:/x` is a path on the base host, so only an href the base leaves unchanged
  // is absolute.
  if (standalone?.href === resolved.href) {
    return url
  }

  return resolved.href
}

const pathSlashRunRegex = /^https?:\/\/[^/?#]+(?=\/)[^?#]*\/\//i

// A server answers a run of slashes in the path as one slash, and a reader of the path by position
// refuses it. A url carried in the path keeps its `//`. Only an http(s) url with a run is
// reparsed, so every other value stays byte-identical.
export const collapseSlashRuns = (url: string): string => {
  if (!pathSlashRunRegex.test(url)) {
    return url
  }

  return normalizeUrl(url, { collapseSlashes: true })
}

// An escaped hex digit that would form a new escape once decoded, as in `%4%31` or `%%341`.
const escapedHexDigitPattern = '%(?:3\\d|[46][1-6])'
const joiningEscapePattern = `(?:(?<=%[\\da-f])${escapedHexDigitPattern}|(?<=%)${escapedHexDigitPattern}(?=[\\da-f]|${escapedHexDigitPattern}))`

const joiningEscapeRegex = /* @__PURE__ */ new RegExp(`(${joiningEscapePattern})`, 'gi')

// The escapes that hold a query's shape stay escaped: a pair separator, the `;` a legacy server
// also splits pairs on, a fragment start, a percent and a plus, and in a name the `=` that would
// end it. So do a tab and a line break, since the url parser drops a raw one.
const valueShapeEscapeRegex = /* @__PURE__ */ new RegExp(
  `(%(?:09|0A|0D|26|23|25|2B|3B)|${joiningEscapePattern})`,
  'gi',
)
const nameShapeEscapeRegex = /* @__PURE__ */ new RegExp(
  `(%(?:09|0A|0D|26|23|25|2B|3B|3D)|${joiningEscapePattern})`,
  'gi',
)

const decodeQueryPart = (part: string, shapeRegex: RegExp): string => {
  return part
    .replace(plusRegex, '%20')
    .split(shapeRegex)
    .map((chunk, index) => (index % 2 ? chunk.toUpperCase() : decodePercent(chunk)))
    .join('')
}

// A query spelled the way servers read it: form-urlencoded pairs, each name and value decoded, so
// `q=gallery%3Auser%2F1` and `q=gallery:user/1` agree, while `%26` and `%3D` keep a value whole.
// A raw `+` is a space, as a form decoder reads it. The URL serializer re-escapes what it must.
const canonicalizeQuery = (search: string): string => {
  if (!search.includes('%') && !search.includes('+')) {
    return search
  }

  const pairs = search
    .slice(1)
    .split('&')
    .map((pair) => {
      const at = pair.indexOf('=')

      if (at === -1) {
        return decodeQueryPart(pair, nameShapeEscapeRegex)
      }

      const name = decodeQueryPart(pair.slice(0, at), nameShapeEscapeRegex)
      const value = decodeQueryPart(pair.slice(at + 1), valueShapeEscapeRegex)

      return `${name}=${value}`
    })
  const query = pairs.join('&')

  return `?${search.startsWith('??') ? query : escapeOpeningQuestionMark(query)}`
}

const decodeAndNormalizeEncoding = (value: string): string => {
  if (!value.includes('%')) {
    return value
  }

  // Decodes unnecessarily percent-encoded characters and normalizes encoding to uppercase.
  const decodeChunk = (chunk: string): string => {
    return chunk.replace(percentEscapeRegex, (hex) => {
      const charCode = Number.parseInt(hex.slice(1), 16)
      const char = String.fromCharCode(charCode)

      if (unreservedCharsRegex.test(char)) {
        return char
      }

      // Keep encoded but normalize to uppercase.
      return hex.toUpperCase()
    })
  }

  return value
    .split(joiningEscapeRegex)
    .map((chunk, index) => (index % 2 ? chunk.toUpperCase() : decodeChunk(chunk)))
    .join('')
}

// Applies the form-urlencoded rules for a key or value by hand. `new URLSearchParams(pair)` turns
// a malformed escape like `%E0` into U+FFFD, which would sort distinct malformed keys as one.
const decodeQueryComponent = (component: string): string => {
  if (!component.includes('%') && !component.includes('+')) {
    return component
  }

  const spaced = component.replace(plusRegex, ' ')

  try {
    // biome-ignore lint/plugin/useDecodePercent: A malformed component stays whole here, where decodePercent would decode its valid escapes.
    return decodeURIComponent(spaced)
  } catch {
    return spaced
  }
}

const decodeQueryKey = (pair: string): string => {
  const separatorIndex = pair.indexOf('=')

  return decodeQueryComponent(separatorIndex === -1 ? pair : pair.slice(0, separatorIndex))
}

const decodeQueryValue = (pair: string): string | undefined => {
  const separatorIndex = pair.indexOf('=')

  if (separatorIndex === -1) {
    return
  }

  return decodeQueryComponent(pair.slice(separatorIndex + 1))
}

// Orders two pairs by their decoded key, comparing code units the way searchParams.sort does.
// See: https://url.spec.whatwg.org/#dom-urlsearchparams-sort.
const compareQueryPairs = (a: string, b: string): number => {
  const keyA = decodeQueryKey(a)
  const keyB = decodeQueryKey(b)

  if (keyA < keyB) {
    return -1
  }

  if (keyA > keyB) {
    return 1
  }

  return 0
}

const splitQuery = (search: string): Array<string> => {
  return dropOpeningQuestionMark(search.slice(1)).split('&')
}

// Lowercases the literal characters of a pair while leaving percent escapes alone, so the raw
// encoding survives, hex case included.
const lowercaseQueryPair = (pair: string): string => {
  return pair.replace(percentEscapeOrLettersRegex, (match) => {
    return match.startsWith('%') ? match : match.toLowerCase()
  })
}

// Builds a key for comparing URLs, not a URL to fetch. Several options produce a string a server
// may answer differently, or one no URL parser reads back the same.
// See: https://www.rfc-editor.org/rfc/rfc3986#section-6.
export const normalizeUrl = (url: string, options: NormalizeOptions): string => {
  // The parser percent-encodes the path, query and fragment and already applies NFC to the host,
  // so NFC only has an effect on the raw string.
  const parsed = parseUrl(options.normalizeUnicode ? url.normalize('NFC') : url)

  if (!parsed) {
    return url
  }

  // Before stripWww, which keeps `www.com` whole only once the dot is gone.
  if (options.stripHostTrailingDot && parsed.hostname.endsWith('.')) {
    parsed.hostname = parsed.hostname.slice(0, -1)
  }

  // Every write to a URL part reparses the URL, so a part already in its final form is not written.
  if (options.stripAuthentication && (parsed.username || parsed.password)) {
    parsed.username = ''
    parsed.password = ''
  }

  if (options.stripWww && parsed.hostname.startsWith('www.')) {
    parsed.hostname = stripWww(parsed.hostname)
  }

  // A bare `#` reads as an empty hash, so href tells whether there is one to drop.
  if (options.stripFragment && parsed.href.includes('#')) {
    parsed.hash = ''
  }

  let pathname = parsed.pathname

  if (options.normalizeEncoding) {
    pathname = decodeAndNormalizeEncoding(pathname)
  }

  if (options.collapseSlashes) {
    pathname = pathname.replace(repeatedSlashesRegex, '/')
  }

  if (options.stripTrailingSlash && pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1)
  }

  if (pathname !== parsed.pathname) {
    parsed.pathname = pathname
  }

  // Writing an empty search or hash drops the bare `?` or `#` a URL ends with.
  if (options.normalizeEncoding && parsed.search.length > 1) {
    const canonical = canonicalizeQuery(parsed.search)

    if (canonical !== parsed.search) {
      parsed.search = canonical
    }

    const uppercased = parsed.search.replace(percentEscapeRegex, (hex) => hex.toUpperCase())

    if (uppercased !== parsed.search) {
      parsed.search = uppercased
    }
  }

  if (options.normalizeEncoding && parsed.hash.includes('%')) {
    parsed.hash = decodeAndNormalizeEncoding(parsed.hash)
  }

  // A bare `?` reads as an empty search, so href tells whether there is one to drop.
  if (options.stripQuery && (parsed.search || parsed.href.includes('?'))) {
    parsed.search = ''
  }

  // Query parameters are edited as raw `key=value` pairs. Going through searchParams instead
  // would re-serialize the whole query as form data on any write, so a query a server routes on
  // literally, like `?/feeds/atom10.xml`, would come back as `?%2Ffeeds%2Fatom10.xml=` and stop
  // resolving to the feed.
  if (parsed.search && (options.stripQueryParams || options.lowercaseQuery)) {
    let pairs = splitQuery(parsed.search)

    // Remove tracking/specified parameters, a list matching case-insensitively. An empty pair goes
    // too, or a stripped `?a=1&utm_source=x&` would keep a separator `?a=1` lacks.
    if (isFunction(options.stripQueryParams)) {
      const isStripped = options.stripQueryParams
      pairs = pairs.filter((pair) => {
        return pair && !isStripped(decodeQueryKey(pair), decodeQueryValue(pair), parsed)
      })
    } else if (options.stripQueryParams) {
      const strippedSet = getStrippedParamsSet(options.stripQueryParams)
      pairs = pairs.filter((pair) => pair && !strippedSet.has(decodeQueryKey(pair).toLowerCase()))
    }

    if (options.lowercaseQuery) {
      pairs = pairs.map(lowercaseQueryPair)
    }

    const query = escapeOpeningQuestionMark(pairs.join('&'))

    if (`?${query}` !== parsed.search) {
      parsed.search = query
    }
  }

  // Sort query parameters. A query holding one pair is already in order, so only a query with a
  // separator is worth splitting. Empty pairs go out first, or they sort ahead of everything and
  // turn `?b=1&` into `?&b=1`.
  if (options.sortQueryParams && parsed.search.includes('&')) {
    let pairs = splitQuery(parsed.search).filter(Boolean)

    // Only the first name escapes its opening `?`, and sorting can move that pair.
    if (options.normalizeEncoding) {
      pairs = pairs.map((pair) => pair.replace(escapedOpeningQuestionMarkRegex, '?'))
    }

    const query = escapeOpeningQuestionMark(pairs.sort(compareQueryPairs).join('&'))

    if (`?${query}` !== parsed.search) {
      parsed.search = query
    }
  }

  // A bare `?` reads as an empty search, and writing an empty search drops it.
  if (options.stripEmptyQuery && !parsed.search && parsed.href.includes('?')) {
    parsed.search = ''
  }

  let result = parsed.href

  // Strip root slash: URL.href always includes "/" for root paths.
  if (options.stripRootSlash && result === `${parsed.origin}/`) {
    result = parsed.origin
  }

  if (options.stripScheme) {
    result = result.replace(schemePrefixRegex, '')
  }

  return result
}

const emptyFragmentRegex = /#$/

// Folds an identifier URI, such as an XML namespace or a link relation IRI, into one key for every
// spelling that names it: with or without the scheme, a leading `www.`, a trailing slash or an empty
// trailing `#`, in any case, with a broken scheme repaired. A URI that is not http, such as a urn,
// is only lowercased and loses an empty `#`.
export const foldUri = (uri: string): string => {
  // repairUrl adds no scheme to `localhost/ns`, and normalizeUrl only folds a url it can parse.
  const repaired = addMissingScheme(repairUrl(uri)).toLowerCase()
  const normalized = normalizeUrl(repaired, {
    stripScheme: true,
    stripWww: true,
    stripTrailingSlash: true,
  })

  return normalized.replace(emptyFragmentRegex, '')
}

// Strips every leading `www` label. A host whose only other label is the top-level domain, like
// `www.com`, keeps its last `www`.
export const stripWww = (hostname: string): string => {
  return hostname.replace(wwwPrefixRegex, '')
}

// A host and its `www.` form, bare first and in lowercase, so either spelling of a configured host
// matches. A host with no `www.` form comes back alone: `www.com`, which stripWww keeps, an IP
// address and a single label such as `localhost`.
export const getWwwPair = (hostname: string): Array<string> => {
  const bare = stripWww(hostname.toLowerCase())

  if (bare.startsWith('www.') || !bare.includes('.') || isIpAddress(bare)) {
    return [bare]
  }

  return [bare, `www.${bare}`]
}

// Expects a URL.hostname: it checks the shape only, so `999.1.1.1`, which the URL parser rejects,
// passes. URL.hostname wraps an IPv6 address in brackets, so they are accepted here.
export const isIpAddress = (hostname: string): boolean => {
  if (ipv4Regex.test(hostname)) {
    return true
  }

  // Every IPv6 address holds at least two colons, so a host without one skips the regex.
  if (!hostname.includes(':')) {
    return false
  }

  return ipv6Regex.test(hostname)
}

// Expects a URL.hostname. The URL parser accepts any host free of forbidden code points, such as
// `,example.com`. This passes an IP address or dot-separated labels of 1 to 63 letters, digits, `_`
// and `-`. A label may start or end with `-`, which RFC 1123 refuses but live hosts use, as in
// `ok-.example.com`. A single label and a final dot pass.
export const isHostname = (host: string): boolean => {
  if (hostnameRegex.test(host)) {
    return true
  }

  return isIpAddress(host)
}

// The forms one address is commonly reachable under: each scheme, with and without `www.`, with
// and without a trailing slash. A path ending in a file extension gets no trailing slash variant.
export const createUrlVariants = (url: string): Array<string> => {
  const parsed = parseUrl(url)

  if (!parsed || !isHttpUrl(parsed)) {
    return []
  }

  const hostname = stripWww(parsed.hostname)
  const hostnames = [hostname]

  const isRegisteredName = getRegistrableDomain(parsed) === hostname
  const hasWww = isHostOf(parsed, wwwPrefixRegex)

  // A subdomain such as `blog.example.com` gets a `www.` form only when the URL is spelled with
  // one, since a wildcard certificate for `*.example.com` does not cover `www.blog.example.com`.
  if ((isRegisteredName || hasWww) && hostname.includes('.') && !isIpAddress(hostname)) {
    hostnames.push(`www.${hostname}`)
  }

  const hasTrailingSlash = parsed.pathname.endsWith('/')
  const pathname = hasTrailingSlash ? parsed.pathname.slice(0, -1) : parsed.pathname
  const pathnames = [pathname]

  if (pathname && (hasTrailingSlash || !fileExtensionRegex.test(pathname))) {
    pathnames.push(`${pathname}/`)
  }

  const variants: Array<string> = []

  for (const scheme of ['https:', 'http:']) {
    for (const variantHostname of hostnames) {
      for (const variantPathname of pathnames) {
        // biome-ignore lint/plugin/noBareNewUrl: Copies a parsed url, so this cannot throw.
        const variant = new URL(parsed.href)
        variant.protocol = scheme
        variant.hostname = variantHostname
        variant.pathname = variantPathname
        variants.push(variant.href)
      }
    }
  }

  return variants
}

// Query spellings a server reads as the same value, each swapped as a whole in either direction.
// The path keeps its spelling: some servers answer 404 for a path `@` written as `%40`.
const sameQuerySpellings: Array<[string, string]> = [
  ['+', '%20'],
  [':', '%3A'],
  ['@', '%40'],
  ['/', '%2F'],
  [',', '%2C'],
  ['(', '%28'],
  [')', '%29'],
  ['*', '%2A'],
  ['!', '%21'],
  ["'", '%27'],
  ['$', '%24'],
]

const percentEscapeRegex = /%[0-9a-f]{2}/gi

// A url written without an escape gets no lowercase form, so it costs no extra lookup.
const addLowercaseHexSpellings = (url: string, spellings: Array<string>): Array<string> => {
  if (url.search(percentEscapeRegex) === -1) {
    return [...new Set(spellings)]
  }

  const lowercaseHexSpellings = spellings.map((spelling) => {
    return spelling.replace(percentEscapeRegex, (hex) => hex.toLowerCase())
  })

  return [...new Set([...spellings, ...lowercaseHexSpellings])]
}

// A query with more than this many characters from `sameQuerySpellings` tries only all of them
// written and all of them encoded, since each one doubles the lookups a feed not yet stored costs.
// On 77,983 stored feed queries holding a reserved character, 99.2% spell each character one way
// and hold at most this many, or are written or encoded throughout.
const maxMixedQuerySpellings = 4

const respellQuery = (
  spelling: string,
  queryIndex: number,
  pairs: Array<[string, string]>,
  toEncoded: boolean,
): string => {
  const fragmentIndex = spelling.indexOf('#')
  const queryEnd = fragmentIndex === -1 ? spelling.length : fragmentIndex
  let query = spelling.slice(queryIndex, queryEnd)

  for (const [written, encoded] of pairs) {
    query = toEncoded ? query.replaceAll(written, encoded) : query.replaceAll(encoded, written)
  }

  return `${spelling.slice(0, queryIndex)}${query}${spelling.slice(queryEnd)}`
}

// The url, then the spellings that serve the same feed: percent-escape hex as written, uppercased
// or lowercased, the query with every character of `sameQuerySpellings` written and then encoded,
// and, for a query holding few of them, every mix of each one written or encoded. The path keeps
// its spelling apart from the hex case.
export const createUrlSpellings = (url: string): Array<string> => {
  const uppercaseHexUrl = url.replace(percentEscapeRegex, (hex) => hex.toUpperCase())
  const hashIndex = url.indexOf('#')
  const queryEnd = hashIndex === -1 ? url.length : hashIndex
  const queryIndex = url.indexOf('?')

  if (queryIndex === -1 || queryIndex > queryEnd) {
    return addLowercaseHexSpellings(url, [...new Set([url, uppercaseHexUrl])])
  }

  const query = uppercaseHexUrl.slice(queryIndex, queryEnd)
  const present = sameQuerySpellings.filter(([written, encoded]) => {
    return query.includes(written) || query.includes(encoded)
  })
  const bases = [...new Set([url, uppercaseHexUrl])]
  const throughout = bases.flatMap((base) => [
    respellQuery(base, queryIndex, present, false),
    respellQuery(base, queryIndex, present, true),
  ])
  let mixes = bases

  if (present.length <= maxMixedQuerySpellings) {
    for (const pair of present) {
      mixes = mixes.flatMap((spelling) => [
        respellQuery(spelling, queryIndex, [pair], false),
        respellQuery(spelling, queryIndex, [pair], true),
      ])
    }
  }

  return addLowercaseHexSpellings(url, [
    ...new Set([url, uppercaseHexUrl, ...throughout, ...mixes]),
  ])
}

// Two-label public suffixes take the form generic-second-level under a country code: co.uk,
// com.au, edu.pl. Matching the shape covers the common ones without carrying the list.
const genericSecondLevels = [
  'ac',
  'co',
  'com',
  'edu',
  'go',
  'gob',
  'gov',
  'id',
  'ne',
  'net',
  'or',
  'org',
]

type SuffixRules = {
  names: Set<string>
  wildcards: Set<string>
  exceptions: Set<string>
  longest: number
}

// Keyed by the array itself, so an array changed after its first use keeps its old rules.
const suffixRulesCache = new WeakMap<ReadonlyArray<string>, SuffixRules>()

// A rule is a domain, or one with a leading `*.` wildcard or `!` exception. The list writes rules
// in Unicode, so they go through the same punycode step as a hostname.
const getSuffixRules = (suffixes: ReadonlyArray<string>): SuffixRules => {
  let cached = suffixRulesCache.get(suffixes)

  if (cached) {
    return cached
  }

  cached = { names: new Set(), wildcards: new Set(), exceptions: new Set(), longest: 0 }

  for (const entry of suffixes) {
    const rule = entry.toLowerCase()

    if (rule.startsWith('!')) {
      cached.exceptions.add(normalizeDomain(rule.slice(1)))
      continue
    }

    if (rule.startsWith('*.')) {
      cached.wildcards.add(normalizeDomain(rule.slice(2)))
      continue
    }

    cached.names.add(normalizeDomain(rule))
  }

  // Measured after the punycode step, which lengthens a rule written in Unicode.
  for (const name of [...cached.names, ...cached.wildcards, ...cached.exceptions]) {
    cached.longest = Math.max(cached.longest, name.length)
  }

  suffixRulesCache.set(suffixes, cached)

  return cached
}

// The number of labels in the public suffix, by the list's prevailing rule: an exception rule
// wins, then the rule with the most labels, then the implicit `*` covering the last label.
// See: https://github.com/publicsuffix/list/wiki/Format#formal-algorithm.
// A suffix longer than every rule matches none, so the scan starts at the first label whose
// suffix fits, and a crafted host of thousands of labels joins only the short ones.
const getPublicSuffixLength = (labels: Array<string>, rules: SuffixRules): number => {
  let first = labels.length
  let length = -1

  while (first > 0 && length + labels[first - 1].length + 1 <= rules.longest) {
    first--
    length += labels[first].length + 1
  }

  for (let index = first; index < labels.length; index++) {
    if (rules.exceptions.has(labels.slice(index).join('.'))) {
      return labels.length - index - 1
    }
  }

  // A wildcard is read one label further in, so its scan starts a label earlier.
  for (let index = Math.max(first - 1, 0); index < labels.length; index++) {
    if (rules.names.has(labels.slice(index).join('.'))) {
      return labels.length - index
    }

    if (index + 1 < labels.length && rules.wildcards.has(labels.slice(index + 1).join('.'))) {
      return labels.length - index
    }
  }

  return 1
}

// The name a site owner registered, plus its public suffix, so every subdomain of a hosting
// platform resolves to one name. Never returns more labels than the host it came from. Given
// `suffixes`, the Public Suffix List rules decide where the suffix starts.
export const getRegistrableDomain = (
  url: string | URL,
  options?: RegistrableDomainOptions,
): string | undefined => {
  const hostname = getHostname(url)?.toLowerCase()

  if (!hostname) {
    return
  }

  if (isIpAddress(hostname)) {
    return hostname
  }

  const parts = hostname.split('.')

  if (options?.suffixes) {
    const suffixLength = getPublicSuffixLength(parts, getSuffixRules(options.suffixes))

    return parts.slice(-Math.min(suffixLength + 1, parts.length)).join('.')
  }

  if (parts.length <= 2) {
    return hostname
  }

  const [secondLevel, topLevel] = parts.slice(-2)
  const labels = genericSecondLevels.includes(secondLevel) && isRegion(topLevel) ? 3 : 2

  return parts.slice(-labels).join('.')
}

const brandSecondLevelRegex = /^[a-z]{2,3}$/

// Whether one of the brands stands in front of the URL's domain ending, as `example` for
// `alice.example.com.br`, so a site serving one name under many endings needs no list of them. The
// ending is the last label, or the last two when a label of two or three letters stands before a
// region code, as `co.uk`, `com.br` or `it.ao`. A brand on a short domain still matches, as `abc`
// for `www.abc.de`. Given `suffixes`, the Public Suffix List rules decide the ending instead.
export const isBrandDomainOf = (
  url: string | URL,
  brands: string | ReadonlyArray<string>,
  options?: RegistrableDomainOptions,
): boolean => {
  if (options?.suffixes) {
    const domain = getRegistrableDomain(url, options)

    return !!domain && !isIpAddress(domain) && isAnyOf(domain.split('.')[0], brands)
  }

  const hostname = getHostname(url)?.toLowerCase()

  if (!hostname || isIpAddress(hostname)) {
    return false
  }

  const labels = hostname.split('.')
  const [secondLevel, topLevel] = labels.slice(-2)
  const hasTwoLabelEnding =
    labels.length > 2 && brandSecondLevelRegex.test(secondLevel) && isRegion(topLevel)

  if (hasTwoLabelEnding && isAnyOf(labels.at(-3), brands)) {
    return true
  }

  return isAnyOf(labels.at(-2) ?? hostname, brands)
}

// Whether the URL's host is one region code label in front of the domain, as `mx.example.com`.
export const isRegionHostOf = (url: string | URL, domain: string): boolean => {
  const hostname = getHostname(url)

  if (!hostname) {
    return false
  }

  const lowerDomain = toLowerDomain(domain)

  if (!endsWithDomain(hostname, lowerDomain)) {
    return false
  }

  return isRegion(hostname.slice(0, -lowerDomain.length - 1))
}
