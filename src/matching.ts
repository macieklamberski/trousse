import { isNullish, isString } from './is.js'
import type { Nullish } from './types/is.js'
import type { Pattern } from './types/matching.js'
import { stripBlankEdges } from './utils/blank.js'

const whitespaceRegex = /\s+/
// A backslash before `-` or a punctuator the `v` flag reserves when doubled (`&&`, `==`) is a
// syntax error under `u`, so those take a hex escape. Syntax characters and `/` take a backslash.
const regexSyntaxCharsRegex = /[.*+?^${}()|[\]\\/]/
const regexEscapableCharsRegex = /[.*+?^${}()|[\]\\/&!#%,:;<=>@`~-]/g

// The default parser of the matchers: trims every blank character, U+0085 included, then
// lowercases with toLowerCase, wider than ASCII case-insensitive, so the Kelvin sign matches `k`.
// See: https://infra.spec.whatwg.org/#ascii-case-insensitive.
const foldText = (value: string): string => {
  return stripBlankEdges(value).toLowerCase()
}

export const toPatternList = (
  patterns: Pattern | ReadonlyArray<Pattern>,
): ReadonlyArray<Pattern> => {
  return isString(patterns) || patterns instanceof RegExp ? [patterns] : patterns
}

// A global or sticky regex resumes from its lastIndex, so a shared pattern would alternate
// between matching and missing the same value.
const testRegex = (regex: RegExp, value: string): boolean => {
  regex.lastIndex = 0

  return regex.test(value)
}

// A RegExp pattern meets the parsed value, then, under foldText, the trimmed value in its original
// case, so `/^Foo$/` matches `Foo` while `/\/rss\//` still matches `/RSS/`. A custom parser owns
// normalization, so a RegExp meets only its output.
const testRegexPattern = (
  regex: RegExp,
  parsedValue: string,
  value: string,
  parser: (value: string) => string,
): boolean => {
  if (testRegex(regex, parsedValue)) {
    return true
  }

  if (parser !== foldText) {
    return false
  }

  const originalValue = stripBlankEdges(value)

  return originalValue !== parsedValue && testRegex(regex, originalValue)
}

// Escapes a literal for a regex source string, valid inside and outside a character class under
// every flag. RegExp.escape also escapes a leading letter or digit and whitespace, and Node 18 and
// 20 lack it. See: https://tc39.es/ecma262/#sec-regexp.escape.
export const escapeRegex = (value: string): string => {
  return value.replace(regexEscapableCharsRegex, (char) => {
    if (regexSyntaxCharsRegex.test(char)) {
      return `\\${char}`
    }

    return `\\x${char.charCodeAt(0).toString(16)}`
  })
}

// Returns the regex's match on a value that may be missing, and undefined when it is missing or
// does not match. A global or sticky regex starts from the beginning of the value.
export const execOn = (regex: RegExp, value: Nullish<string>): RegExpExecArray | undefined => {
  if (isNullish(value)) {
    return
  }

  regex.lastIndex = 0

  return regex.exec(value) ?? undefined
}

// The parser, foldText by default, folds the value and every string pattern alike. Exact
// whitespace takes a custom parser and a whole word anyWordMatchesAnyOf or a regex, never a
// space-padded pattern.
export const isAnyOf = (
  value: Nullish<string>,
  patterns: Pattern | ReadonlyArray<Pattern>,
  parser: (value: string) => string = foldText,
): boolean => {
  if (isNullish(value)) {
    return false
  }

  const parsedValue = parser(value)

  if (isString(patterns)) {
    return parsedValue === parser(patterns)
  }

  for (const pattern of toPatternList(patterns)) {
    if (pattern instanceof RegExp) {
      if (testRegexPattern(pattern, parsedValue, value, parser)) {
        return true
      }

      continue
    }

    if (parsedValue === parser(pattern)) {
      return true
    }
  }

  return false
}

// Compares two values the way isAnyOf compares a value with a string pattern, so a missing side
// never equals anything.
export const isLooseMatch = (value: Nullish<string>, other: Nullish<string>): boolean => {
  if (isNullish(value) || isNullish(other)) {
    return false
  }

  return foldText(value) === foldText(other)
}

// Returns the entry the value matches, in the entry's own spelling. The parser, foldText by
// default, folds the value and every entry alike. Exact whitespace takes a custom parser, never a
// space-padded entry.
export const getAnyOf = <T extends string>(
  value: Nullish<string>,
  patterns: ReadonlyArray<T>,
  parser: (value: string) => string = foldText,
): T | undefined => {
  if (isNullish(value)) {
    return
  }

  const parsedValue = parser(value)

  return patterns.find((pattern) => parsedValue === parser(pattern))
}

// The parser, foldText by default, folds the value and every string pattern alike, and a pattern
// it empties matches nothing. Exact whitespace takes a custom parser and a whole word
// anyWordMatchesAnyOf or a regex, never a space-padded pattern.
export const includesAnyOf = (
  value: Nullish<string>,
  patterns: Pattern | ReadonlyArray<Pattern>,
  parser: (value: string) => string = foldText,
): boolean => {
  if (isNullish(value)) {
    return false
  }

  const parsedValue = parser(value)

  for (const pattern of toPatternList(patterns)) {
    if (pattern instanceof RegExp) {
      if (testRegexPattern(pattern, parsedValue, value, parser)) {
        return true
      }

      continue
    }

    const parsedPattern = parser(pattern)

    if (parsedPattern && parsedValue.includes(parsedPattern)) {
      return true
    }
  }

  return false
}

// The parser, foldText by default, folds the value and every string pattern alike, and a pattern
// it empties matches nothing. Exact whitespace takes a custom parser and a whole word
// anyWordMatchesAnyOf or a regex, never a space-padded pattern.
export const startsWithAnyOf = (
  value: Nullish<string>,
  patterns: Pattern | ReadonlyArray<Pattern>,
  parser: (value: string) => string = foldText,
): boolean => {
  if (isNullish(value)) {
    return false
  }

  const parsedValue = parser(value)

  for (const pattern of toPatternList(patterns)) {
    if (pattern instanceof RegExp) {
      if (testRegexPattern(pattern, parsedValue, value, parser)) {
        return true
      }

      continue
    }

    const parsedPattern = parser(pattern)

    if (parsedPattern && parsedValue.startsWith(parsedPattern)) {
      return true
    }
  }

  return false
}

// The parser, foldText by default, folds the value and every string pattern alike, and a pattern
// it empties matches nothing. Exact whitespace takes a custom parser and a whole word
// anyWordMatchesAnyOf or a regex, never a space-padded pattern.
export const endsWithAnyOf = (
  value: Nullish<string>,
  patterns: Pattern | ReadonlyArray<Pattern>,
  parser: (value: string) => string = foldText,
): boolean => {
  if (isNullish(value)) {
    return false
  }

  const parsedValue = parser(value)

  for (const pattern of toPatternList(patterns)) {
    if (pattern instanceof RegExp) {
      if (testRegexPattern(pattern, parsedValue, value, parser)) {
        return true
      }

      continue
    }

    const parsedPattern = parser(pattern)

    if (parsedPattern && parsedValue.endsWith(parsedPattern)) {
      return true
    }
  }

  return false
}

// The parser, foldText by default, folds every whitespace-separated word and every string pattern
// alike, and a pattern it empties matches nothing. Exact whitespace takes a custom parser, never a
// space-padded pattern.
export const anyWordMatchesAnyOf = (
  value: string,
  patterns: ReadonlyArray<Pattern>,
  parser: (value: string) => string = foldText,
): boolean => {
  // The patterns are parsed once, outside the word loop, or the work and its allocations would
  // repeat for every word times every pattern.
  const stringPatterns: Array<string> = []
  const regexPatterns: Array<RegExp> = []

  for (const pattern of patterns) {
    if (pattern instanceof RegExp) {
      regexPatterns.push(pattern)
      continue
    }

    const stringPattern = parser(pattern)

    if (stringPattern) {
      stringPatterns.push(stringPattern)
    }
  }

  const words = value.split(whitespaceRegex)

  for (const word of words) {
    const parsedWord = parser(word)

    for (const stringPattern of stringPatterns) {
      if (parsedWord === stringPattern) {
        return true
      }
    }

    for (const regexPattern of regexPatterns) {
      if (testRegexPattern(regexPattern, parsedWord, word, parser)) {
        return true
      }
    }
  }

  return false
}
