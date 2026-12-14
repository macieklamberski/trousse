import { isFunction, isObject } from './is.js'
import type {
  CleanUrlFn,
  ComposeUrlHooks,
  CreateUrlReader,
  MatchUrlFn,
  RepairUrlFn,
  ResolveUrlFn,
  UrlHookName,
  UrlHookThrowFn,
  UrlReader,
} from './types.js'
import { isHttpUrl, repairUrl, resolveUrl } from './urls.js'

type CallUrlHookOptions<TAnswer> = {
  call: () => TAnswer
  hook: UrlHookName
  url: string
  onThrow: UrlHookThrowFn | undefined
  thrownAnswer: TAnswer // What the hook counts as answering when it throws
  promisedAnswer: TAnswer // What it counts as answering when it returns a promise
}

const reportRejection = async (
  answer: PromiseLike<unknown>,
  hook: UrlHookName,
  url: string,
  onThrow: UrlHookThrowFn | undefined,
): Promise<void> => {
  try {
    await answer
  } catch (error) {
    // A rejection settles after the caller has its url, so an onThrow that throws here has no
    // caller to reach and would end the process as an unhandled rejection.
    try {
      onThrow?.(error, { hook, url })
    } catch {}
  }
}

const isThenable = (value: unknown): value is PromiseLike<unknown> => {
  return isObject(value) && 'then' in value && isFunction(value.then)
}

// The hooks are typed as sync. A promise is no url to a sync caller, so it gets the promised
// answer, and its rejection is reported the same way as a throw. With no onThrow a sync throw
// reaches the caller, for a package without onError, and a rejection is dropped.
const callUrlHook = <TAnswer>(options: CallUrlHookOptions<TAnswer>): TAnswer => {
  const { call, hook, url, onThrow } = options

  try {
    const answer = call()

    if (isThenable(answer)) {
      void reportRejection(answer, hook, url, onThrow)

      return options.promisedAnswer
    }

    return answer
  } catch (error) {
    if (!onThrow) {
      throw error
    }

    onThrow(error, { hook, url })

    return options.thrownAnswer
  }
}

const keepHttpUrl = (url: string | undefined): string | undefined => {
  if (!url || !isHttpUrl(url)) {
    return
  }

  return url
}

// The caller's url hooks composed in the one order every feed package runs them: repair the raw
// string once, resolve it against the base, then drop anything but an absolute http(s) url. A hook
// that throws counts as one that answered its input, so a throwing resolve hands on the repaired
// url, which the guard keeps when absolute and drops when relative. Any answer a hook returns is
// used as written, so a blank repair drops the url and a blank match or clean is the caller's.
export const composeUrlHooks: ComposeUrlHooks = (hooks = {}) => {
  const {
    repairUrlFn = repairUrl,
    resolveUrlFn = resolveUrl,
    matchUrlFn,
    cleanUrlFn,
    onThrow,
  } = hooks

  const repair: RepairUrlFn = (url, baseUrl) => {
    const answer = callUrlHook({
      call: () => repairUrlFn(url, baseUrl),
      hook: 'repairUrlFn',
      url,
      onThrow,
      thrownAnswer: url,
      promisedAnswer: url,
    })

    return answer
  }

  const resolveRepaired: ResolveUrlFn = (url, baseUrl) => {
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

  const readUrl: ResolveUrlFn = (url, baseUrl) => {
    return resolveRepaired(repair(url, baseUrl), baseUrl)
  }

  const createReader: CreateUrlReader = (baseUrl) => {
    const reader: UrlReader = (url) => {
      if (!url) {
        return
      }

      return readUrl(url, baseUrl)
    }

    reader.baseUrl = baseUrl

    return reader
  }

  const matchUrl: MatchUrlFn = (url) => {
    if (!matchUrlFn) {
      return url
    }

    const answer = callUrlHook({
      call: () => matchUrlFn(url),
      hook: 'matchUrlFn',
      url,
      onThrow,
      thrownAnswer: url,
      promisedAnswer: url,
    })

    return answer
  }

  const cleanUrl: CleanUrlFn = (url) => {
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

    return answer
  }

  return {
    repair,
    resolveRepaired,
    readUrl,
    createReader,
    matchUrl,
    cleanUrl,
  }
}
