import type { UncoveredUrlLine, UrlCoverageOptions } from '../types.js'

const sourceFileRegex = /^SF:(.+)$/
const lineHitRegex = /^DA:(\d+),(\d+)/

// A line that calls a composed url hook, or one that names a url brand outside a type or import.
const hookCallRegex = /\b(?:repairAndResolveUrl|repairUrl|resolveUrl|matchUrl|cleanUrl)\(/
const brandRegex = /\b(?:RawUrl|RepairedUrl|ReadUrl|MatchedUrl)\b/
const declarationRegex = /^\s*(?:import|export\s+type|type|\/\/|\*)/
const blockOpenRegex = /[{(]\s*$/

type LineHits = Record<number, number>

const parseLcov = (lcov: string): Record<string, LineHits> => {
  const files: Record<string, LineHits> = {}
  let hits: LineHits | undefined

  for (const line of lcov.split('\n')) {
    const sourceFile = sourceFileRegex.exec(line)

    if (sourceFile) {
      hits = {}
      files[sourceFile[1]] = hits
      continue
    }

    const lineHit = lineHitRegex.exec(line)

    if (lineHit && hits) {
      hits[Number(lineHit[1])] = Number(lineHit[2])
    }
  }

  return files
}

// A signature runs when its module loads, so a function is judged by the first line of its body.
// A parameter line of a wrapped signature has no count of its own and is judged the same way.
const findHitCount = (hits: LineHits, line: number, text: string): number | undefined => {
  if (hits[line] !== undefined && !blockOpenRegex.test(text)) {
    return hits[line]
  }

  const bodyLines = Object.keys(hits)
    .map(Number)
    .filter((hitLine) => hitLine > line)

  if (bodyLines.length === 0) {
    return
  }

  return hits[Math.min(...bodyLines)]
}

// The url-reading lines an lcov report never ran: a call to a composed url hook, and a line that
// produces a RawUrl or reads a ReadUrl, which only a package that adopted the brands has.
export const listUncoveredUrlLines = (options: UrlCoverageOptions): Array<UncoveredUrlLine> => {
  const files = parseLcov(options.lcov)
  const uncovered: Array<UncoveredUrlLine> = []

  for (const [file, hits] of Object.entries(files)) {
    const source = options.sources[file]

    if (source === undefined) {
      continue
    }

    for (const [index, text] of source.split('\n').entries()) {
      const isUrlLine = hookCallRegex.test(text) || brandRegex.test(text)

      if (!isUrlLine || declarationRegex.test(text)) {
        continue
      }

      const line = index + 1

      if (findHitCount(hits, line, text) === 0) {
        uncovered.push({ file, line, text: text.trim() })
      }
    }
  }

  return uncovered
}
