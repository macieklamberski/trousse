// A host and its subdomains, optionally narrowed to the paths `path` matches.
export type HostPattern = {
  host: string | ReadonlyArray<string>
  path?: RegExp
}

// A string is bare query or fragment text, never a url. A URLSearchParams is refused: it has already
// written U+FFFD over a byte that is no UTF-8, such as the `%E9` of a Latin-1 é.
export type ParamSource = URL | string

// Values decode, trim and drop empty ones by default.
export type ParamOptions = {
  decodeValues?: boolean // True by default, false keeps each `%XX` and `+` as written
  trimValues?: boolean // True by default, false keeps whitespace around a value
  preserveEmptyValues?: boolean // False by default, true reads an empty value or `?live` as ''
}

export type RegistrableDomainOptions = {
  suffixes?: ReadonlyArray<string> // Public Suffix List rules, cached per array, so never mutate it
}

// Answers whether a query pair is stripped, given its decoded name in its original case, its
// decoded value, undefined for a pair with no `=`, and the URL as normalized so far, so a host
// stripWww shortened arrives without its `www.`.
export type QueryParamPredicate = (name: string, value: string | undefined, url: URL) => boolean

// See: https://www.rfc-editor.org/rfc/rfc3986.
// See: https://www.rfc-editor.org/rfc/rfc9110.
// See: https://www.rfc-editor.org/rfc/rfc3987.
export type NormalizeOptions = {
  stripScheme?: boolean // Strip the scheme, so http and https compare the same
  stripHostTrailingDot?: boolean // example.com. → example.com, the DNS absolute form, RFC 1034 §3.1
  stripAuthentication?: boolean // Strip user:pass@, RFC 3986 §3.2.1, RFC 9110 §4.2.4
  stripWww?: boolean // Strip www. prefix
  stripTrailingSlash?: boolean // /feed/ → /feed, against RFC 3986 §3.3
  stripRootSlash?: boolean // example.com/ → example.com, against RFC 9110 §4.2.3
  collapseSlashes?: boolean // /// → /, except after a scheme in the path, against RFC 3986 §3.3
  stripFragment?: boolean // Strip #fragment, never sent to the server, RFC 3986 §3.5
  sortQueryParams?: boolean // Sort query params alphabetically, a server may read them in order
  stripQueryParams?: ReadonlyArray<string> | QueryParamPredicate // Names cached per array, so never mutate it
  stripQuery?: boolean // Strip entire query string
  stripEmptyQuery?: boolean // /feed? → /feed, against RFC 3986 §6.2.3
  lowercaseQuery?: boolean // Lowercase query param names and values, against RFC 3986 §6.2.2.1
  normalizeEncoding?: boolean // Uppercase %XX hex, decode needless escapes, RFC 3986 §6.2.2
  normalizeUnicode?: boolean // NFC on raw input, no-op on a serialized href, RFC 3987 §5.3.2.2
}
