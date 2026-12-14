// All fields optional, but at least one of them present and non-nullable.
export type AnyOf<T> = Partial<{ [Key in keyof T]-?: NonNullable<T[Key]> }> &
  { [Key in keyof T]-?: Pick<{ [InnerKey in keyof T]-?: NonNullable<T[InnerKey]> }, Key> }[keyof T]

// True only for object types that are not arrays, functions, Date or null.
export type IsPlainObject<T> =
  T extends Array<unknown>
    ? false
    : T extends (...args: Array<unknown>) => unknown
      ? false
      : T extends Date
        ? false
        : T extends object
          ? T extends null
            ? false
            : true
          : false

// Strips the named keys at every level, recursing through arrays and plain objects while leaving
// other values (Date, functions, primitives) untouched.
export type DeepOmit<T, Keys extends string> =
  T extends Array<infer Item>
    ? Array<DeepOmit<Item, Keys>>
    : IsPlainObject<T> extends true
      ? Pick<{ [Key in keyof T]: DeepOmit<T[Key], Keys> }, Exclude<keyof T, Keys>>
      : T

// biome-ignore lint/plugin/useNullishType: This is Nullish.
export type Nullish<T> = T | null | undefined

export type PartialNullish<T> = { [Key in keyof T]?: Nullish<T[Key]> }

// biome-ignore lint/plugin/useMaybePromiseType: This is MaybePromise.
export type MaybePromise<T> = T | Promise<T>

export type Pattern = string | RegExp

// A host and its subdomains, optionally narrowed to the paths `path` matches.
export type HostPattern = {
  host: string | ReadonlyArray<string>
  path?: RegExp
}

// A string is bare query or fragment text, never a url.
export type ParamSource = URL | URLSearchParams | string

// Values decode, trim and drop empty ones by default. A URLSearchParams has already decoded its
// text, so with `decodeValues: false` its values read as `toString()` encodes them again: pass a
// URL or a string to read the url's own spelling.
export type ParamOptions = {
  decodeValues?: boolean // True by default, false keeps each `%XX` and `+` as written
  trimValues?: boolean // True by default, false keeps whitespace around a value
  preserveEmptyValues?: boolean // False by default, true reads an empty value or `?live` as ''
}

export type LocaleOptions = {
  underscore?: boolean // False by default, true reads each `_` as `-`, so `fr_FR` checks as `fr-FR`
}

export type RegistrableDomainOptions = {
  suffixes?: ReadonlyArray<string> // Public Suffix List rules, cached per array, so never mutate it
}

// Answers whether a query pair is stripped, given its decoded name in its original case, its
// decoded value, undefined for a pair with no `=`, and the URL as normalized so far, so a host
// stripWww shortened arrives without its `www.`.
export type QueryParamPredicate = (name: string, value: string | undefined, url: URL) => boolean

declare const urlStage: unique symbol

// One key with a different literal per stage, so no stage is assignable to another, and each is
// still a string wherever a plain string is read.
type UrlStage<TStage extends string> = string & { readonly [urlStage]: TStage }

// A url string as an attribute, a payload or a caller handed it, before any hook ran.
export type RawUrl = UrlStage<'raw'>

// A url the repair hook answered with, not yet resolved, so never repaired again.
export type RepairedUrl = UrlStage<'repaired'>

// A url the composed hooks resolved to an absolute http(s) url. Only composeUrlHooks returns one.
export type ReadUrl = UrlStage<'read'>

// The match hook's answer, a form only compared with another MatchedUrl, never written out.
export type MatchedUrl = UrlStage<'matched'>

// A string the repair step accepts: anything but a url a hook already answered with.
export type RepairInput<TUrl extends string> = TUrl extends RepairedUrl | ReadUrl | MatchedUrl
  ? never
  : TUrl

// Repairs a raw url string before any parse, as `repairUrl` does.
export type RepairUrlFn = (url: string, baseUrl?: string) => string

// Joins a repaired url to the base, answering undefined for anything but an http(s) url.
export type ResolveUrlFn = (url: string, baseUrl?: string) => string | undefined

// Turns a resolved url into the form only compared, never written out.
export type MatchUrlFn = (url: string) => string

// Turns a resolved url into the form written to the output.
export type CleanUrlFn = (url: string) => string

// The caller hook a throw or a rejection came from.
export type UrlHookName = 'repairUrlFn' | 'resolveUrlFn' | 'matchUrlFn' | 'cleanUrlFn'

// Reports a throwing or rejecting url hook. The package decides what a report does.
export type UrlHookThrowInfo = {
  hook: UrlHookName
  url: string // The url the hook was handed
}

export type UrlHookThrowFn = (error: unknown, info: UrlHookThrowInfo) => void

export type UrlHooks = {
  repairUrlFn?: RepairUrlFn // Default: repairUrl
  resolveUrlFn?: ResolveUrlFn // Default: resolveUrl
  matchUrlFn?: MatchUrlFn // Default: the url as it arrived
  cleanUrlFn?: CleanUrlFn // Default: the url as it arrived
  // With it a throw is reported and counts as answering the input. Without it a sync throw
  // reaches the caller, and so does a hook that returns a promise.
  onThrow?: UrlHookThrowFn
}

export type ComposedRepairUrlFn = <TUrl extends string>(
  url: TUrl & RepairInput<TUrl>,
  baseUrl?: string,
) => RepairedUrl

export type ComposedResolveUrlFn = (url: string, baseUrl?: string) => ReadUrl | undefined

export type ComposedRepairAndResolveUrlFn = <TUrl extends string>(
  url: TUrl & RepairInput<TUrl>,
  baseUrl?: string,
) => ReadUrl | undefined

export type ComposedMatchUrlFn = (url: string) => MatchedUrl

export type ComposedCleanUrlFn = (url: string) => ReadUrl

// The inputs take any string a hook has not answered with yet, so a caller holding plain strings
// compiles. Annotate the result as BrandedUrlHooks to require the branded inputs.
export type ComposedUrlHooks = {
  repairUrl: ComposedRepairUrlFn
  resolveUrl: ComposedResolveUrlFn // Takes a repaired url
  repairAndResolveUrl: ComposedRepairAndResolveUrlFn
  matchUrl: ComposedMatchUrlFn
  cleanUrl: ComposedCleanUrlFn
}

export type BrandedRepairUrlFn = (url: RawUrl, baseUrl?: string) => RepairedUrl

export type BrandedResolveUrlFn = (url: RepairedUrl, baseUrl?: string) => ReadUrl | undefined

export type BrandedRepairAndResolveUrlFn = (url: RawUrl, baseUrl?: string) => ReadUrl | undefined

export type BrandedMatchUrlFn = (url: ReadUrl) => MatchedUrl

export type BrandedCleanUrlFn = (url: ReadUrl) => ReadUrl

// The composed hooks with every input branded, for a package whose readers return RawUrl.
export type BrandedUrlHooks = {
  repairUrl: BrandedRepairUrlFn
  resolveUrl: BrandedResolveUrlFn
  repairAndResolveUrl: BrandedRepairAndResolveUrlFn
  matchUrl: BrandedMatchUrlFn
  cleanUrl: BrandedCleanUrlFn
}

// See: https://www.rfc-editor.org/rfc/rfc3986.
// See: https://www.rfc-editor.org/rfc/rfc9110.
// See: https://www.rfc-editor.org/rfc/rfc3987.
export type NormalizeOptions = {
  stripScheme?: boolean // Strip the scheme, so http and https compare the same
  /** @deprecated Use `stripScheme` instead, which wins when both are set. Removed in 5.0.0. */
  stripProtocol?: boolean
  stripHostTrailingDot?: boolean // example.com. → example.com, the DNS absolute form, RFC 1034 §3.1
  stripAuthentication?: boolean // Strip user:pass@, RFC 3986 §3.2.1, RFC 9110 §4.2.4
  stripWww?: boolean // Strip www. prefix
  stripTrailingSlash?: boolean // /feed/ → /feed, against RFC 3986 §3.3
  stripRootSlash?: boolean // example.com/ → example.com, against RFC 9110 §4.2.3
  collapseSlashes?: boolean // /// → /, except after a scheme in the path, against RFC 3986 §3.3
  stripHash?: boolean // Strip #fragment, never sent to the server, RFC 3986 §3.5
  sortQueryParams?: boolean // Sort query params alphabetically, a server may read them in order
  stripQueryParams?: ReadonlyArray<string> | QueryParamPredicate // Names cached per array, so never mutate it
  stripQuery?: boolean // Strip entire query string
  stripEmptyQuery?: boolean // /feed? → /feed, against RFC 3986 §6.2.3
  lowercaseQuery?: boolean // Lowercase query param names and values, against RFC 3986 §6.2.2.1
  normalizeEncoding?: boolean // Uppercase %XX hex, decode needless escapes, RFC 3986 §6.2.2
  normalizeUnicode?: boolean // NFC on raw input, no-op on a serialized href, RFC 3987 §5.3.2.2
}

export type WeightedMimeType = {
  mime: string
  quality: number // Accept header q value, from 0 to 1
}

export type TrimPredicate = (value: unknown) => boolean

export type TrimOptions = {
  keep?: TrimPredicate // Keeps a value when it returns true, after null and undefined are dropped
  blank?: boolean // Also drops a string that is empty or only whitespace
}

export type UrlCanaryOptions = {
  hasMarker?: boolean // False by default, true adds a query marker to every url the hooks resolve
  isMinted?: (url: string) => boolean // A url the package builds itself, which no hook is handed
}

export type UrlCanaryFinding = {
  kind: 'bypass' | 'doubleRepair'
  url: string
  path: string // Where the check found it: a path into the output, `seen[0]` or `repairUrlFn`
  input?: string // The raw url the repair hook was first handed, or the input text around the url
}

export type UrlCanaryCheckOptions = {
  seen?: ReadonlyArray<string> // Values a package compared or looked up, which a hook must answer
  input?: string // The package input, to show where a bypassed url came from
}

export type UrlCanaryCheckFn = (
  output: unknown,
  options?: UrlCanaryCheckOptions,
) => Array<UrlCanaryFinding>

export type UrlCanaryWrapFn = (hooks?: UrlHooks) => UrlHooks

export type UrlCanary = {
  hooks: UrlHooks // The default hooks, wrapped
  wrapHooks: UrlCanaryWrapFn // Wraps a caller's hooks, so they still run under the canary
  check: UrlCanaryCheckFn
  reset: () => void
}

export type UrlCoverageOptions = {
  lcov: string // The text of an lcov report
  sources: Record<string, string> // Each source file's text, keyed by its `SF:` path in the report
}

export type UncoveredUrlLine = {
  file: string
  line: number
  text: string
}
