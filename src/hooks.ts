import { isNonEmptyString } from './is.js'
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
  answer: Promise<unknown>,
  hook: UrlHookName,
  url: string,
  onThrow: UrlHookThrowFn | undefined,
): Promise<void> => {
  try {
    await answer
  } catch (error) {
    onThrow?.(error, { hook, url })
  }
}

// The hooks are typed as sync. A promise is no url to a sync caller, so it gets the promised
// answer, and its rejection is reported the same way as a throw.
const callUrlHook = <TAnswer>(options: CallUrlHookOptions<TAnswer>): TAnswer => {
  const { call, hook, url, onThrow } = options

  try {
    const answer = call()

    if (answer instanceof Promise) {
      void reportRejection(answer, hook, url, onThrow)

      return options.promisedAnswer
    }

    return answer
  } catch (error) {
    onThrow?.(error, { hook, url })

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
// url, which the guard keeps when absolute and drops when relative.
export const composeUrlHooks: ComposeUrlHooks = (hooks) => {
  const {
    repairUrlFn = repairUrl,
    resolveUrlFn = resolveUrl,
    matchUrlFn,
    cleanUrlFn,
    onThrow,
  } = hooks

  // A hook that answers nothing, an empty or a blank string leaves the url as it arrived, as one
  // that throws. Any other answer is used as written.
  const readAnswer = (answer: string | undefined, url: string): string => {
    if (!isNonEmptyString(answer)) {
      return url
    }

    return answer
  }

  const repair: RepairUrlFn = (url, baseUrl) => {
    const answer = callUrlHook({
      call: () => repairUrlFn(url, baseUrl),
      hook: 'repairUrlFn',
      url,
      onThrow,
      thrownAnswer: url,
      promisedAnswer: url,
    })

    return readAnswer(answer, url)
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

    return readAnswer(answer, url)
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

    return readAnswer(answer, url)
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
