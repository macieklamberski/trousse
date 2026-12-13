import { isString } from '../is.js'
import type { Pattern } from '../types.js'

export const toPatternList = (
  patterns: Pattern | ReadonlyArray<Pattern>,
): ReadonlyArray<Pattern> => {
  return isString(patterns) || patterns instanceof RegExp ? [patterns] : patterns
}
