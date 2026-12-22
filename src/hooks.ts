import { isNonEmptyString, isNullish, isThenable } from './is.js'
import { t } from './locales.js'
import locales from './locales.json' with { type: 'json' }
import { ignoreSettlement } from './promises.js'
import type {
  BuiltUrl,
  ComposedUrlHooks,
  MatchedUrl,
  RawUrl,
  RepairedUrl,
  ResolvedUrl,
  UrlHookName,
  UrlHooks,
  UrlHookThrowFn,
  UrlInput,
} from './types/hooks.js'
import type { Nullish } from './types.js'
import { isHttpUrl, parseUrl, repairUrl, resolveUrl, stripUrlIgnorableChars } from './urls.js'

type CallUrlHookOptions<TAnswer> = {
  call: () => TAnswer
  hook: UrlHookName
  url: string
  onThrow: UrlHookThrowFn | undefined
  thrownAnswer: TAnswer // What the hook counts as answering when it throws
  promisedAnswer: TAnswer // What it counts as answering when it returns a promise
}

// The hooks are typed as sync. A promise is no url to a sync caller, so it counts as a failure
// at once, since a promise that fulfills would otherwise lose the url without a trace, and its
// settlement is ignored. With onThrow a failure is reported and the caller gets the fallback
// answer. Without it every failure, a throw or a promise, reaches the caller, for a package
// without onError.
const callUrlHook = <TAnswer>(options: CallUrlHookOptions<TAnswer>): TAnswer => {
  const { call, hook, url, onThrow } = options
  let answer: TAnswer

  try {
    answer = call()
  } catch (error) {
    if (!onThrow) {
      throw error
    }

    onThrow(error, { hook, url })

    return options.thrownAnswer
  }

  if (isThenable(answer)) {
    ignoreSettlement(answer)
    const error = new TypeError(t(locales.errors.urlHookReturnedPromise, { hook }))

    if (!onThrow) {
      throw error
    }

    onThrow(error, { hook, url })

    return options.promisedAnswer
  }

  return answer
}

const printableStartRegex = /^[!-~]/

// A browser strips C0 controls and spaces from the edges of a url, so one made only of them, or
// only of blank characters, names no url, and a resolver joining it to the base answers with the
// page itself.
const isBlankUrl = (url: string): boolean => {
  // Almost every url opens with a printable ASCII character, which no strip removes.
  if (printableStartRegex.test(url)) {
    return false
  }

  return !isNonEmptyString(url) || !stripUrlIgnorableChars(url)
}

const keepHttpUrl = (url: string | undefined): ResolvedUrl | undefined => {
  if (!url || !isHttpUrl(url)) {
    return
  }

  return url as ResolvedUrl
}

// The caller's url hooks composed in the one order every feed package runs them: repair the raw
// string once, resolve it against the base, then drop anything but an absolute http(s) url. A hook
// that throws counts as one that answered its input, so a throwing resolve hands on the repaired
// url, which the guard keeps when absolute and drops when relative. Any answer a hook returns is
// used as written, so a blank repair drops the url and a blank match is the caller's. An undefined
// or blank clean drops the url too, since it names nothing to write.
export const composeUrlHooks = (hooks: UrlHooks = {}): ComposedUrlHooks => {
  const {
    repairUrlFn = repairUrl,
    resolveUrlFn = resolveUrl,
    matchUrlFn,
    cleanUrlFn,
    onThrow,
  } = hooks

  const repair: ComposedUrlHooks['repairUrl'] = (url, baseUrl) => {
    const answer = callUrlHook({
      call: () => repairUrlFn(url, baseUrl),
      hook: 'repairUrlFn',
      url,
      onThrow,
      thrownAnswer: url,
      promisedAnswer: url,
    })

    return answer as RepairedUrl
  }

  const resolve: ComposedUrlHooks['resolveUrl'] = (url, baseUrl) => {
    if (isBlankUrl(url)) {
      return
    }

    const answer = callUrlHook({
      call: () => resolveUrlFn(url, baseUrl),
      hook: 'resolveUrlFn',
      url,
      onThrow,
      thrownAnswer: url,
      promisedAnswer: undefined,
    })

    return keepHttpUrl(answer)
  }

  const repairAndResolveUrl: ComposedUrlHooks['repairAndResolveUrl'] = (url, baseUrl) => {
    return resolve(repair<string>(url, baseUrl), baseUrl)
  }

  const matchUrl: ComposedUrlHooks['matchUrl'] = (url) => {
    // Without a match hook the url is its own compare key.
    if (!matchUrlFn) {
      const unmatched: string = url

      return unmatched as MatchedUrl
    }

    const answer = callUrlHook({
      call: () => matchUrlFn(url),
      hook: 'matchUrlFn',
      url,
      onThrow,
      thrownAnswer: url,
      promisedAnswer: url,
    })

    return answer as MatchedUrl
  }

  const cleanUrl: ComposedUrlHooks['cleanUrl'] = (url) => {
    if (!cleanUrlFn) {
      return url
    }

    const answer = callUrlHook({
      call: () => cleanUrlFn(url),
      hook: 'cleanUrlFn',
      url,
      onThrow,
      thrownAnswer: url,
      promisedAnswer: url,
    })

    if (!isNonEmptyString(answer)) {
      return
    }

    return answer
  }

  return {
    repairUrl: repair,
    resolveUrl: resolve,
    repairAndResolveUrl,
    matchUrl,
    cleanUrl,
  }
}

type ToRawUrl = {
  <TUrl extends string>(url: TUrl & UrlInput<TUrl, 'raw'>): RawUrl
  <TUrl extends string>(url: Nullish<TUrl & UrlInput<TUrl, 'raw'>>): RawUrl | undefined
}

// Marks a string read from input as a raw url, so it reaches the composed url hooks first.
export const toRawUrl: ToRawUrl = ((url: Nullish<string>) => {
  if (isNullish(url)) {
    return
  }

  return url
}) as ToRawUrl

// Parses a url the composed url hooks resolved, so a string no hook was handed fails to compile.
export const parseResolvedUrl = (url: Nullish<ResolvedUrl>): URL | undefined => {
  return parseUrl(url)
}

// Parses the composed match hook's answer. A url resolveUrlFn rejected is matched as repaired and
// may name no host, so a caller can pass a base. A blank answer names no url, not the base.
export const parseMatchedUrl = (url: Nullish<MatchedUrl>, baseUrl?: string): URL | undefined => {
  if (!url) {
    return
  }

  return parseUrl(url, baseUrl)
}

type ToBuiltUrl = {
  <TUrl extends string>(url: TUrl & UrlInput<TUrl, 'built'>): BuiltUrl
  <TUrl extends string>(url: Nullish<TUrl & UrlInput<TUrl, 'built'>>): BuiltUrl | undefined
}

// Marks a url a package built from literals and checked values, never one read from input.
export const toBuiltUrl: ToBuiltUrl = ((url: Nullish<string>) => {
  if (isNullish(url)) {
    return
  }

  return url
}) as ToBuiltUrl

// Parses a url a package built itself, so a string read from input fails to compile. A blank url
// names no url, not the base.
export const parseBuiltUrl = (url: Nullish<BuiltUrl>, baseUrl?: string): URL | undefined => {
  if (!url) {
    return
  }

  return parseUrl(url, baseUrl)
}
