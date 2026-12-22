import { isNonEmptyString, isNullish, isString, isThenable } from './is.js'
import { t } from './locales.js'
import locales from './locales.json' with { type: 'json' }
import { ignoreSettlement } from './promises.js'
import type {
  AnswerFor,
  BuiltUrl,
  ComposedUrlHooks,
  MatchedUrl,
  RawUrl,
  RepairedUrl,
  ResolvedUrl,
  UrlHookCall,
  UrlHookCalls,
  UrlHookName,
  UrlHooks,
  UrlHookThrowFn,
  UrlInput,
} from './types/hooks.js'
import type { Nullish } from './types.js'
import {
  addMissingScheme,
  isHttpUrl,
  parseUrl,
  repairUrl,
  resolveFeedScheme,
  resolveUrl,
  stripUrlIgnorableChars,
} from './urls.js'
import { decodeReferences } from './utils/references.js'
import { feedSchemes } from './utils/schemes.js'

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
// Up to the end of the host or of a scheme, where a `#` can belong to a reference such as `&#58;`.
const typedHeadRegex = /^[\s.]*(?:\/\/)?(?:[^\s/?#&]|&#?\w+;?)*/
// Blanks, controls and format characters, such as a zero-width space or a direction mark, which
// come along with a link copied from a page or a chat.
const invisibleClass = '[\\s\\p{Cc}\\p{Cf}]'
const encodedInvisible =
  '%[01][0-9a-f]|%20|%c2%(?:85|a0|ad)|%e2%80%(?:8[b-f]|a[a-e])|%e2%81%a[0-9a-f]|%ef%bb%bf'
// What a person leaves in front of a host, in any order: an invisible character, a stray dot, as
// `./feed` and `../feed` are paths, and a feed scheme with no slashes, as in `feed:example.com`.
const typedLeadRegex = /* @__PURE__ */ new RegExp(
  `^(?:${invisibleClass}|${encodedInvisible}|\\.+(?=[^./\\\\?#])|(?:${feedSchemes.join('|')})(?!//))+`,
  'iu',
)
const invisibleRegex = /* @__PURE__ */ new RegExp(`^${invisibleClass}*$`, 'u')
const typedTailRegex = /* @__PURE__ */ new RegExp(`(?:${invisibleClass}+|&(?:amp;)*#?\\w+;)$`, 'u')

// Longer than any reference to an invisible character, so a long url is not read again per step.
const typedTailLength = 48

// Behind a scheme, the mailbox of `editor@example.com` would read as the user of the host.
const mailAddressRegex = /^[^/?#]*@/

// A browser strips C0 controls and spaces from the edges of a url, so one made only of them, or
// only of blank characters, names no url, and a resolver joining it to the base answers with the
// page itself. A caller without types can answer with something that is no string, which names none
// either.
const isBlankUrl = (url: unknown): boolean => {
  if (!isString(url)) {
    return true
  }

  // Almost every url opens with a printable ASCII character, which no strip removes.
  if (printableStartRegex.test(url)) {
    return false
  }

  return !isNonEmptyString(url) || !stripUrlIgnorableChars(url)
}

// Drops the invisible characters behind a typed url, literal or as a reference. A percent escape
// stays, since there it can be data, as in `?delimiter=%09`.
const trimTypedTail = (url: string): string => {
  let end = url.length

  while (end > 0) {
    const tail = typedTailRegex.exec(url.slice(Math.max(0, end - typedTailLength), end))?.[0]

    if (!tail || !invisibleRegex.test(decodeReferences(tail))) {
      break
    }

    end -= tail.length
  }

  return url.slice(0, end)
}

const keepHttpUrl = (url: string | undefined): ResolvedUrl | undefined => {
  if (!isString(url) || !isHttpUrl(url)) {
    return
  }

  return url as ResolvedUrl
}

// A field, an attribute or a param that is not there names no url, so every call answers undefined
// for one and no caller checks first.
const skipMissing = <TAnswer>(
  call: (url: string, baseUrl?: string) => TAnswer,
): UrlHookCall<TAnswer> => {
  return ((url: Nullish<string>, baseUrl?: string) => {
    if (!isString(url)) {
      return
    }

    return call(url, baseUrl)
  }) as UrlHookCall<TAnswer>
}

const createUrlHookCalls = (hooks: UrlHooks): UrlHookCalls => {
  const {
    repairUrlFn = repairUrl,
    resolveUrlFn = resolveUrl,
    matchUrlFn,
    cleanUrlFn,
    onThrow,
  } = hooks

  const repair = (url: string, baseUrl?: string): RepairedUrl => {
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

  const resolveRepaired = (url: RepairedUrl, baseUrl?: string): ResolvedUrl | undefined => {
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

  const resolve = (url: string, baseUrl?: string): ResolvedUrl | undefined => {
    return resolveRepaired(repair(url, baseUrl), baseUrl)
  }

  // Two urls written the same way are one url to the reader, so without a match hook the clean
  // hook gives the compare key, and without either the url is its own.
  const callMatchHook = (url: string): string | undefined => {
    if (matchUrlFn) {
      return callUrlHook({
        call: () => matchUrlFn(url),
        hook: 'matchUrlFn',
        url,
        onThrow,
        thrownAnswer: url,
        promisedAnswer: url,
      })
    }

    return callCleanHook(url)
  }

  const callCleanHook = (url: string): string | undefined => {
    if (!cleanUrlFn) {
      return url
    }

    return callUrlHook<string | undefined>({
      call: () => cleanUrlFn(url),
      hook: 'cleanUrlFn',
      url,
      onThrow,
      thrownAnswer: url,
      promisedAnswer: url,
    })
  }

  const match = (url: string, baseUrl?: string): MatchedUrl => {
    const repaired = repair(url, baseUrl)

    if (isBlankUrl(repaired)) {
      return '' as MatchedUrl
    }

    // A url resolveUrlFn rejected is matched as repaired.
    const matchable = resolveRepaired(repaired, baseUrl) ?? repaired
    const answer = callMatchHook(matchable)

    // A blank answer is no form to compare, and as a key it would make every such url one.
    return (isBlankUrl(answer) ? matchable : answer) as MatchedUrl
  }

  const clean = (url: string, baseUrl?: string): string | undefined => {
    const repaired = repair(url, baseUrl)

    if (isBlankUrl(repaired)) {
      return
    }

    // A browser reads ` #note` as `#note`, and no repair may have trimmed it.
    const link = printableStartRegex.test(repaired) ? repaired : stripUrlIgnorableChars(repaired)
    // Resolved, a link within the page such as `#note` would lead away from it. A url resolveUrlFn
    // rejected, such as a `mailto:` link, is cleaned as published.
    const cleanable = link.startsWith('#') ? link : (resolveRepaired(repaired, baseUrl) ?? url)
    const answer = callCleanHook(cleanable)

    if (isBlankUrl(answer)) {
      return
    }

    return answer
  }

  return {
    repairUrl: skipMissing(repair),
    resolveUrl: skipMissing(resolve),
    matchUrl: skipMissing(match),
    cleanUrl: skipMissing(clean),
  }
}

// The caller's url hooks composed in the one order every feed package runs them: repair the raw
// string, resolve it against the base, then clean or match it. The resolve refuses anything but an
// absolute http(s) url, which is then cleaned as published and matched as repaired. A link
// within the page, such as `#note`, is cleaned as repaired, without a resolve. Each composed hook
// takes the url as read and runs the steps before it itself, so no caller can skip one. A hook that
// throws counts as one that answered its input, so a throwing resolve hands on the repaired url,
// which the guard keeps when absolute and drops when relative. A blank repair and an undefined or
// blank clean drop the url. A blank match leaves the url compared as it is.
export const composeUrlHooks = (hooks: UrlHooks = {}): ComposedUrlHooks => {
  const calls = createUrlHookCalls(hooks)

  const resolveTypedUrl: ComposedUrlHooks['resolveTypedUrl'] = (url, scheme = 'https') => {
    if (!isString(url)) {
      return
    }

    // A blank or a dot in front hides the scheme, so `%20mailto:` would read as a host.
    // Only the head is decoded, since a reference behind it is the caller's repair to read.
    const head = url.replace(typedHeadRegex, decodeReferences).replace(typedLeadRegex, '')
    const trimmed = trimTypedTail(head)
    // The repair writes https for every feed scheme and for `//example.com`, so http goes in first.
    // Asked for https, a caller's own repair picks the scheme of `//example.com`.
    const typed =
      scheme === 'http' && trimmed.startsWith('//')
        ? addMissingScheme(trimmed, scheme)
        : resolveFeedScheme(trimmed, scheme)
    const repaired = calls.repairUrl<string>(typed)

    if (isBlankUrl(repaired) || mailAddressRegex.test(repaired)) {
      return
    }

    // Only the repair decodes a url escaped whole, with the invisible character at its end.
    return calls.resolveUrl<string>(addMissingScheme(trimTypedTail(repaired), scheme))
  }

  return {
    ...calls,
    resolveTypedUrl,
    unrepaired: createUrlHookCalls({ ...hooks, repairUrlFn: (url) => url }),
  }
}

type ToRawUrl = <TUrl extends Nullish<string>>(
  url: TUrl & UrlInput<TUrl, 'raw'>,
) => AnswerFor<TUrl, RawUrl>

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

type ToBuiltUrl = <TUrl extends Nullish<string>>(
  url: TUrl & UrlInput<TUrl, 'built'>,
) => AnswerFor<TUrl, BuiltUrl>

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
