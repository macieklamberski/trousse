import * as fc from 'fast-check'

const schemes = [
  'http',
  'https',
  'http:',
  'https:',
  'http://',
  'https://',
  'https//',
  'https:/',
  'https:///',
  'htp://',
  'httpss://',
  'tps://',
  'feed:',
  'feed://',
  'mailto:',
  'https%3A%2F%2F',
  'https3A2F2F',
  'https:\\/\\/',
  'https:\\u002F\\u002F',
]

const hosts = ['example.com', 'www.example.com', 'blog.example.org', 'localhost', '10.0.0.1']

const words = ['a', 'feed', 'x=1', 'url=', 'amp;', 'u0026', 'é', ':80', '(s)']

const separators = [
  '/',
  '//',
  '///',
  '.',
  '..',
  '?',
  '&',
  '=',
  '#',
  ':',
  '@',
  '+',
  '%',
  ',',
  ';',
  '-',
]

const escapes = [
  '%20',
  '%2F',
  '%3F',
  '%3A%2F%2F',
  '%2520',
  '\\',
  '\\/',
  '\\u0026',
  '\\u003d',
  '\\u00e9',
  '\\u0025',
  '\\x26',
  '\\\\u0026',
  '¥',
  '¥u0026',
]

const references = ['&amp;', '&amp;amp;', '&#38;', '&#x26;', '&#47;', '&nbsp;', '&quot;', '&#92;']

const blanks = [' ', '\t', '\n', '\u00a0', '\u200b', '\u0001']

const fragment = fc.constantFrom(
  ...schemes,
  ...hosts,
  ...words,
  ...separators,
  ...escapes,
  ...references,
  ...blanks,
)

export const brokenUrl = fc.array(fragment, { minLength: 1, maxLength: 9 }).map((parts) => {
  return parts.join('')
})

const lead = fc.constantFrom('', ' ', '\n', '\u00a0', '%20', 'feed:', 'http://', 'https://')

const tail = fc
  .tuple(fc.constantFrom('/', '?', '#'), fc.array(fragment, { maxLength: 8 }))
  .map(([opening, parts]) => `${opening}${parts.join('')}`)

// A url whose host is plain to a reader, with damage only in front of the scheme or behind the host.
export const hostedUrl = fc
  .record({
    lead,
    scheme: fc.constantFrom('http://', 'https://'),
    host: fc.constantFrom(...hosts),
    tail,
  })
  .map((parts) => {
    return { host: parts.host, url: `${parts.lead}${parts.scheme}${parts.host}${parts.tail}` }
  })

export const baseUrl = fc.constantFrom(undefined, 'https://example.net/blog/post')

export const coercible = fc.oneof(
  fc.string(),
  fc.double(),
  fc.boolean(),
  fc.date(),
  fc.constantFrom(
    null,
    undefined,
    '',
    ' ',
    ' 12 ',
    '1e3',
    '0x1f',
    ' TRUE ',
    'false',
    '2026',
    '+0200',
  ),
  fc.date({ noInvalidDate: true }).map((date) => date.toISOString()),
)

// Text a query or a path has to escape, with the characters that would end a part of the url.
export const urlText = fc
  .array(fc.oneof(fragment, fc.string({ unit: 'grapheme' })), { minLength: 1, maxLength: 6 })
  .map((parts) => parts.join(''))
  .filter((text) => text.length > 0)
