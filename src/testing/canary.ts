import { decodeHTMLStrict } from 'entities'
import { isPlainObject, isString } from '../is.js'
import type {
  CleanUrlFn,
  MatchUrlFn,
  RepairUrlFn,
  ResolveUrlFn,
  UrlCanary,
  UrlCanaryCheckFn,
  UrlCanaryFinding,
  UrlCanaryOptions,
  UrlCanaryWrapFn,
} from '../types.js'
import { isHttpUrl, parseUrl, repairUrl, resolveUrl } from '../urls.js'

const markerName = 'trousse-canary'
const markerRegex = /[?&]trousse-canary=\d+(?=[&#]|$)/

const embeddedUrlRegex = /https?:\/\/[^\s"'<>`]+/gi
// The lookbehind starts a match only at the start of a run, so a long run of `:` scans once.
const trailingPunctuationRegex = /(?<![),.;:!?])[),.;:!?]+$/

const contextLength = 60

// Each context scans the whole input, so a page of thousands of bypassed urls gets only the first.
const contextLimit = 100

const addMarker = (url: string, id: number): string => {
  const hashIndex = url.indexOf('#')
  const beforeHash = hashIndex === -1 ? url : url.slice(0, hashIndex)
  const hash = hashIndex === -1 ? '' : url.slice(hashIndex)
  const separator = beforeHash.includes('?') ? '&' : '?'

  return `${beforeHash}${separator}${markerName}=${id}${hash}`
}

// A url written into markup carries `&amp;` and may end a sentence, so each spelling is tried.
const listSpellings = (url: string): Array<string> => {
  const decoded = decodeHTMLStrict(url)
  const trimmed = decoded.replace(trailingPunctuationRegex, '')

  return [url, decoded, trimmed]
}

const listOutputUrls = (value: unknown, path: string): Array<[string, string]> => {
  if (isString(value)) {
    if (isHttpUrl(value)) {
      return [[value, path]]
    }

    const embedded = value.match(embeddedUrlRegex) ?? []

    return embedded.map((url) => [url, path])
  }

  if (Array.isArray(value)) {
    return value.flatMap((item, index) => listOutputUrls(item, `${path}[${index}]`))
  }

  if (isPlainObject(value)) {
    return Object.entries(value).flatMap(([key, item]) => listOutputUrls(item, `${path}.${key}`))
  }

  return []
}

const findInputContext = (input: string | undefined, url: string): string | undefined => {
  if (!input) {
    return
  }

  // A bypass resolved the url, so the input may hold it relative: its path is what both share.
  const parsed = parseUrl(url)
  const needles = [url, parsed ? `${parsed.pathname}${parsed.search}` : '']

  for (const needle of needles) {
    const index = needle && needle !== '/' ? input.indexOf(needle) : -1

    if (index === -1) {
      continue
    }

    const start = Math.max(0, index - contextLength)
    const end = Math.min(input.length, index + needle.length + contextLength)

    return input.slice(start, end)
  }
}

// Hooks that run the caller's hooks, or the defaults, and record every answer, so a url in the
// output that no hook answered with came from a path around them. With `hasMarker` the resolve
// hook tags its answer with a query marker, which finds a bypass that spells the url the same way.
export const createUrlCanary = (options: UrlCanaryOptions = {}): UrlCanary => {
  const { hasMarker = false, isMinted } = options

  const answered = new Set<string>()
  const rawInputs = new Set<string>()
  const repairedFrom = new Map<string, string>()
  const findings: Array<UrlCanaryFinding> = []
  let nextId = 0

  const wrapHooks: UrlCanaryWrapFn = (hooks = {}) => {
    const { repairUrlFn = repairUrl, resolveUrlFn = resolveUrl, matchUrlFn, cleanUrlFn } = hooks

    const canaryRepairUrlFn: RepairUrlFn = (url, baseUrl) => {
      const original = repairedFrom.get(url)

      // An answer equal to its input is ambiguous, as the same raw url can appear twice.
      if (original !== undefined && original !== url && !rawInputs.has(url)) {
        findings.push({ kind: 'doubleRepair', url, path: 'repairUrlFn', input: original })
      }

      rawInputs.add(url)

      const answer = repairUrlFn(url, baseUrl)

      if (isString(answer)) {
        repairedFrom.set(answer, original ?? url)
      }

      return answer
    }

    const canaryResolveUrlFn: ResolveUrlFn = (url, baseUrl) => {
      const answer = resolveUrlFn(url, baseUrl)

      if (!isString(answer)) {
        return answer
      }

      const marked = hasMarker ? addMarker(answer, nextId++) : answer

      answered.add(marked)
      repairedFrom.set(marked, repairedFrom.get(url) ?? url)

      return marked
    }

    const canaryMatchUrlFn: MatchUrlFn = (url) => {
      const answer = matchUrlFn ? matchUrlFn(url) : url

      if (isString(answer)) {
        answered.add(answer)
      }

      return answer
    }

    const canaryCleanUrlFn: CleanUrlFn = (url) => {
      const answer = cleanUrlFn ? cleanUrlFn(url) : url

      if (isString(answer)) {
        answered.add(answer)
      }

      return answer
    }

    return {
      ...hooks,
      repairUrlFn: canaryRepairUrlFn,
      resolveUrlFn: canaryResolveUrlFn,
      matchUrlFn: canaryMatchUrlFn,
      cleanUrlFn: canaryCleanUrlFn,
    }
  }

  const isAnswered = (url: string): boolean => {
    return listSpellings(url).some((spelling) => {
      if (hasMarker) {
        return markerRegex.test(spelling)
      }

      return answered.has(spelling)
    })
  }

  const check: UrlCanaryCheckFn = (output, checkOptions = {}) => {
    const { seen = [], input } = checkOptions
    const bypasses: Array<UrlCanaryFinding> = []

    const readContext = (url: string): string | undefined => {
      if (bypasses.length >= contextLimit) {
        return
      }

      return findInputContext(input, url)
    }

    for (const [url, path] of listOutputUrls(output, 'output')) {
      if (isAnswered(url) || isMinted?.(url)) {
        continue
      }

      bypasses.push({ kind: 'bypass', url, path, input: readContext(url) })
    }

    // A compared value is the hook's answer as it is, with no markup around it to decode.
    for (const [index, url] of seen.entries()) {
      if (answered.has(url) || isMinted?.(url)) {
        continue
      }

      bypasses.push({
        kind: 'bypass',
        url,
        path: `seen[${index}]`,
        input: readContext(url),
      })
    }

    return [...findings, ...bypasses]
  }

  const reset = (): void => {
    answered.clear()
    rawInputs.clear()
    repairedFrom.clear()
    findings.length = 0
    nextId = 0
  }

  return {
    hooks: wrapHooks(),
    wrapHooks,
    check,
    reset,
  }
}
