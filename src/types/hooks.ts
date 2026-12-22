import type { Nullish } from '../types.js'

declare const urlStage: unique symbol

// One key with a different literal per stage, so no stage is assignable to another, and each is
// still a string wherever a plain string is read.
type UrlStage<TStage extends string> = string & { readonly [urlStage]: TStage }

// A url string as an attribute, a payload or a caller handed it, before any hook ran.
export type RawUrl = UrlStage<'raw'>

// A url the repair hook answered with, not yet resolved.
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

// Turns a resolved url into the form only compared, never written out. A url the resolve refused,
// such as a `mailto:` link, reaches it too, and is returned unchanged.
export type MatchUrlFn = (url: string) => string

// Turns a resolved url into the form written to the output. A url the resolve refused reaches it
// too, and is returned unchanged. An undefined or blank answer drops the url.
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
  matchUrlFn?: MatchUrlFn // Default: cleanUrlFn, or the resolved url without one
  cleanUrlFn?: CleanUrlFn // Default: the resolved url
  // With it a throw is reported and counts as answering the input. Without it a sync throw
  // reaches the caller, and so does a hook that returns a promise.
  onThrow?: UrlHookThrowFn
}

// A plain string, or a url of the stage the hook reads. A url of any other stage is never.
export type UrlInput<TUrl extends string, TStage extends string> =
  TUrl extends UrlStage<string> ? (TUrl extends UrlStage<TStage> ? TUrl : never) : TUrl

// The stages a composed hook reads.
type UrlInputStage = 'raw' | 'repaired' | 'resolved' | 'built'

// A missing url answers undefined.
export type UrlHookCall<TAnswer> = {
  <TUrl extends string>(url: TUrl & UrlInput<TUrl, UrlInputStage>, baseUrl?: string): TAnswer
  <TUrl extends string>(
    url: Nullish<TUrl & UrlInput<TUrl, UrlInputStage>>,
    baseUrl?: string,
  ): TAnswer | undefined
  // Repeated, since a function passed on as a value takes the types of its last overload.
  <TUrl extends string>(url: TUrl & UrlInput<TUrl, UrlInputStage>, baseUrl?: string): TAnswer
}

// Each member takes the url as read and runs the steps before it, so a url of any stage but a
// matched one can be handed in, and a second run changes nothing. A compare key is no url.
export type UrlHookCalls = {
  repairUrl: UrlHookCall<RepairedUrl>
  // Repaired, then resolved. Undefined for anything but an http(s) url.
  resolveUrl: UrlHookCall<ResolvedUrl | undefined>
  // Repaired, resolved, then matched. A url resolveUrlFn rejected is matched as repaired, and one
  // matchUrlFn answers blank for is compared as it is. Blank only for a url that is blank itself.
  matchUrl: UrlHookCall<MatchedUrl>
  // Repaired, resolved, then cleaned. A url resolveUrlFn rejected is cleaned as published, and a
  // link within the page, such as `#note`, as repaired. Any string cleanUrlFn answers with is the
  // caller's, so the answer carries no brand. A blank answer is undefined, a url dropped from the
  // output.
  cleanUrl: UrlHookCall<string | undefined>
}

export type ComposedUrlHooks = UrlHookCalls & {
  // For a url a person typed, never one read from markup, where `feed.xml` is a file and no host.
  // Repaired, given the scheme when it names none or a feed one, then resolved.
  resolveTypedUrl: <TUrl extends string>(
    url: Nullish<TUrl & UrlInput<TUrl, 'raw'>>,
    scheme?: 'http' | 'https',
  ) => ResolvedUrl | undefined
  // The same calls without the repair, for a url that is a fact, such as a response url, where a
  // repaired spelling is one the server never answered with.
  unrepaired: UrlHookCalls
}
