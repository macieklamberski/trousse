import { coerceDate, coerceNumber } from './coercions.js'
import { isFiniteNumber } from './is.js'
import { isAnyOf } from './matching.js'
import { trimString } from './strings.js'
import type { CacheControl, HeaderLink } from './types/headers.js'
import type { Nullish } from './types/is.js'
import { parseHttpUrl, toPercentEscape } from './urls.js'

// A quote opens a string only after `=`. The string takes every separator and escaped quote in it,
// and one left open takes the rest.
// A target takes no `<`, or a run of them would be scanned again from each comma.
const linkGroupRegex = /(?:^|,)\s*<[^<>]*>(?:[^,=]+|=(?:\s*"(?:[^"\\]+|\\[\s\S])*"?)?)*/g
// Some servers leave out the comma between two links. A `<b>` in the text of a value starts none.
const linkRegex =
  /<(?<target>[^<>]*)>(?<parameters>(?:[^=<]+|=(?:\s*"(?:[^"\\]+|\\[\s\S])*"?)?|<(?![^<>]*>\s*(?:[;<]|$)))*)/g
const parameterRegex = /(?:[^,;=]+|=(?:\s*"(?:[^"\\]+|\\[\s\S])*"?)?)+/g
const quotedRegex = /^"((?:[^"\\]+|\\[\s\S])*)/
const escapedCharRegex = /\\([\s\S])/g

// The names never match at the end of a longer one, such as `x-max-age`.
const sharedMaxAgeRegex = /(?<![\w-])s-maxage\s*=\s*"?([^\s,;"]*)/i
const maxAgeRegex = /(?<![\w-])max-age\s*=\s*"?([^\s,;"]*)/i
const noStoreRegex = /(?<![\w-])no-store(?![\w-])/i
// One that names header fields limits only those fields, not the response.
const noCacheRegex = /(?<![\w-])no-cache(?![\w-]|\s*=\s*[\w"])/i
const privateRegex = /(?<![\w-])private(?![\w-]|\s*=\s*[\w"])/i
// A quoted string other than a number, such as the fields of `private="Set-Cookie"`. One left open
// takes the rest.
const quotedArgumentRegex = /=\s*"(?!\d+")(?:[^"\\]+|\\[\s\S])*"?/g
const digitsRegex = /^\d+$/
// Some servers leave out the separator, as in `text/xmlcharset=gbk`.
const charsetRegex = /(?<!-)charset=["']?([^\s,;"']+)/i

// Drafts of the RateLimit header named the values `reset` and `remaining`, then `t` and `r`.
// See: https://datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/.
const resetRegex = /(?:^|[\s,;])(?:reset|t)\s*=\s*"?(\d+)/i
const remainingRegex = /(?:^|[\s,;])(?:remaining|r)\s*=\s*"?(\d+(?:\.\d+)?)/i

// Text after the number is left out, as in `60, 60`, a header sent twice, and `60;w=60`.
const leadingNumberRegex = /^\s*([+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?)/i
// A value that starts like a date: `Sun, 27 Dec`, `2026-12-27`, `12/27/2026` or `27 Dec 2026`. Any
// other value stays out of the date parser, which reads `60;` as a year.
const dateRegex = /^\s*(?:[a-z]|\d+[-/]\d|\d+[- ][a-z]+[- ]\d)/i

// Each of these characters is one raw byte of the header.
const rawByteRegex = /[\x80-\xff]/g

// The timestamp of September 2001. A smaller number is a delay, not a time.
const minTimestampSeconds = 1_000_000_000
const minTimestampMilliseconds = 1_000_000_000_000

// A larger number of seconds counts as this one.
// See: https://www.rfc-editor.org/rfc/rfc9111#section-1.2.2.
const maxDeltaSeconds = 2_147_483_648

// The value of the first parameter with the name, unquoted.
const getParameter = (text: string, name: string): string | undefined => {
  for (const [parameter] of text.matchAll(parameterRegex)) {
    const equalsIndex = parameter.indexOf('=')

    if (equalsIndex === -1 || !isAnyOf(parameter.slice(0, equalsIndex), name)) {
      continue
    }

    const value = parameter.slice(equalsIndex + 1).trim()
    const quoted = quotedRegex.exec(value)?.[1]
    // Some servers leave out the opening quote, as in `rel=alternate"`.
    const unquoted = value.endsWith('"') ? value.slice(0, -1) : value

    return trimString(quoted?.replace(escapedCharRegex, '$1') ?? unquoted)
  }
}

const readNumber = (value: Nullish<string>, regex: RegExp): number | undefined => {
  const number = coerceNumber(value && regex.exec(value)?.[1])

  if (isFiniteNumber(number)) {
    return number
  }
}

const readDeltaSeconds = (value: string, regex: RegExp): number | undefined => {
  const seconds = regex.exec(value)?.[1]

  if (seconds && digitsRegex.test(seconds)) {
    return Math.min(Number(seconds), maxDeltaSeconds)
  }
}

const readDateDelay = (value: string, now: Date): number | undefined => {
  const date = coerceDate(value)

  if (date) {
    return Math.max(0, Math.floor((date.getTime() - now.getTime()) / 1000))
  }
}

// Hosts send the reset as seconds to wait, a timestamp in seconds or milliseconds, or a date.
const readReset = (value: Nullish<string>, now: Date): number | undefined => {
  if (value && dateRegex.test(value)) {
    return readDateDelay(value, now)
  }

  const number = readNumber(value, leadingNumberRegex)

  if (number === undefined || number < 0) {
    return
  }

  if (number < minTimestampSeconds) {
    return Math.floor(number)
  }

  const timestamp = number < minTimestampMilliseconds ? number : number / 1000

  return Math.max(0, Math.floor(timestamp) - Math.floor(now.getTime() / 1000))
}

// The links of a Link header. One that is malformed is skipped, and the links after it are kept.
// See: https://www.rfc-editor.org/rfc/rfc8288#section-3.
export const parseLinkHeader = (value: Nullish<string>): Array<HeaderLink> => {
  const links: Array<HeaderLink> = []

  for (const [group] of value?.matchAll(linkGroupRegex) ?? []) {
    for (const match of group.matchAll(linkRegex)) {
      const { target = '', parameters = '' } = match.groups ?? {}

      links.push({
        target: target.trim(),
        rel: getParameter(parameters, 'rel'),
        type: getParameter(parameters, 'type'),
      })
    }
  }

  return links
}

// The http or https URL a Location header redirects to. A runtime gives each raw byte of a header as
// one character, so a byte is escaped as it was sent, before the URL parser encodes it as a letter.
// See: https://fetch.spec.whatwg.org/#concept-response-location-url.
export const parseLocation = (
  value: Nullish<string>,
  requestUrl: string | URL,
): URL | undefined => {
  return parseHttpUrl(value?.replace(rawByteRegex, toPercentEscape), requestUrl)
}

// Seconds to wait from a Retry-After header. A time already past is 0, and so is a negative number.
// See: https://www.rfc-editor.org/rfc/rfc9110#section-10.2.3.
export const parseRetryAfter = (
  value: Nullish<string>,
  now: Date = new Date(),
): number | undefined => {
  if (value && dateRegex.test(value)) {
    return readDateDelay(value, now)
  }

  const seconds = readNumber(value, leadingNumberRegex)

  if (seconds !== undefined) {
    return Math.max(0, Math.floor(seconds))
  }
}

// What a Cache-Control header says, with nothing decided from it. A number it can't read is left
// out, and a directive sent twice counts by its first value.
// See: https://www.rfc-editor.org/rfc/rfc9111#section-5.2.2.
export const parseCacheControl = (value: Nullish<string>): CacheControl | undefined => {
  const directives = value?.replace(quotedArgumentRegex, '=""')

  if (!directives) {
    return
  }

  return {
    maxAge: readDeltaSeconds(directives, maxAgeRegex),
    sharedMaxAge: readDeltaSeconds(directives, sharedMaxAgeRegex),
    isNoStore: noStoreRegex.test(directives),
    isNoCache: noCacheRegex.test(directives),
    isPrivate: privateRegex.test(directives),
  }
}

// Seconds a shared cache may reuse a response without asking again: s-maxage, else max-age. An age
// of 0 is returned as 0. No age, or a header that forbids the reuse, gives undefined.
// See: https://www.rfc-editor.org/rfc/rfc9111#section-4.2.1.
export const parseCacheMaxAge = (value: Nullish<string>): number | undefined => {
  const cacheControl = parseCacheControl(value)

  if (!cacheControl || cacheControl.isNoStore || cacheControl.isNoCache || cacheControl.isPrivate) {
    return
  }

  return cacheControl.sharedMaxAge ?? cacheControl.maxAge
}

// Seconds until the rate limit window opens again.
export const parseRateLimitReset = (
  headers: Headers,
  now: Date = new Date(),
): number | undefined => {
  return (
    readReset(headers.get('ratelimit-reset'), now) ??
    readNumber(headers.get('ratelimit'), resetRegex) ??
    readReset(headers.get('x-ratelimit-reset'), now) ??
    readReset(headers.get('x-rate-limit-reset'), now)
  )
}

// Requests left in the rate limit window. Some hosts send a fraction, such as `199.0`.
export const parseRateLimitRemaining = (headers: Headers): number | undefined => {
  return (
    readNumber(headers.get('ratelimit'), remainingRegex) ??
    readNumber(headers.get('ratelimit-remaining'), leadingNumberRegex) ??
    readNumber(headers.get('x-ratelimit-remaining'), leadingNumberRegex)
  )
}

// The charset of a Content-Type header, as written.
export const parseContentTypeCharset = (value: Nullish<string>): string | undefined => {
  return charsetRegex.exec(value ?? '')?.[1]
}
