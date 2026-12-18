declare const urlStage: unique symbol

// One key with a different literal per stage, so no stage is assignable to another, and each is
// still a string wherever a plain string is read.
type UrlStage<TStage extends string> = string & { readonly [urlStage]: TStage }

// A url string as an attribute, a payload or a caller handed it, before any hook ran.
export type RawUrl = UrlStage<'raw'>

// A url the repair hook answered with, not yet resolved, so never repaired again.
export type RepairedUrl = UrlStage<'repaired'>

// A url the composed hooks resolved to an absolute http(s) url. Only composeUrlHooks returns one.
export type ResolvedUrl = UrlStage<'resolved'>

// The match hook's answer, a form only compared with another MatchedUrl, never written out.
export type MatchedUrl = UrlStage<'matched'>

// A url a package builds itself from literals and values it already checked, never one read
// from input, so it needs none of the url hooks.
export type BuiltUrl = UrlStage<'built'>

// Repairs a raw url string before any parse, as `repairUrl` does.
export type RepairUrlFn = (url: string, baseUrl?: string) => string

// Joins a repaired url to the base, answering undefined for anything but an http(s) url.
export type ResolveUrlFn = (url: string, baseUrl?: string) => string | undefined

// Turns a resolved url into the form only compared, never written out.
export type MatchUrlFn = (url: string) => string

// Turns a resolved url into the form written to the output. An undefined or blank answer drops
// the url.
export type CleanUrlFn = (url: string) => string | undefined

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

// A plain string, or a url of the stage the hook reads. A url of any other stage is never.
export type UrlInput<TUrl extends string, TStage extends string> =
  TUrl extends UrlStage<string> ? (TUrl extends UrlStage<TStage> ? TUrl : never) : TUrl

// Each member takes a plain string or the brand it reads and refuses any other brand, so a url a
// hook already answered with never reaches repair again.
export type ComposedUrlHooks = {
  repairUrl: <TUrl extends string>(
    url: TUrl & UrlInput<TUrl, 'raw'>,
    baseUrl?: string,
  ) => RepairedUrl
  resolveUrl: <TUrl extends string>(
    url: TUrl & UrlInput<TUrl, 'repaired'>,
    baseUrl?: string,
  ) => ResolvedUrl | undefined
  repairAndResolveUrl: <TUrl extends string>(
    url: TUrl & UrlInput<TUrl, 'raw'>,
    baseUrl?: string,
  ) => ResolvedUrl | undefined
  // A url resolveUrlFn rejected is still matched, so a repaired url is read too.
  matchUrl: <TUrl extends string>(url: TUrl & UrlInput<TUrl, 'resolved' | 'repaired'>) => MatchedUrl
  // Any string cleanUrlFn answers with is the caller's, so the answer carries no brand. A blank
  // answer is undefined, a url dropped from the output.
  cleanUrl: <TUrl extends string>(url: TUrl & UrlInput<TUrl, 'resolved'>) => string | undefined
}
