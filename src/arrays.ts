import { isPresent } from './is.js'
import type { Nullish } from './types/is.js'
import type { TrimOptions } from './types/objects.js'
import { createTrimPredicate } from './utils/trim.js'

const isFilled = (value: unknown): boolean => {
  // biome-ignore lint/plugin/noEmptyStringTest: value is unknown, so a bare test would also drop 0 and false.
  return value !== ''
}

export const trimArray = <T>(
  array: Array<Nullish<T>>,
  options: TrimOptions = {},
): Array<T> | undefined => {
  // The loop drops null and undefined itself, so with the default options isFilled is enough.
  const keep = options.keep || options.blank ? createTrimPredicate(options, isFilled) : isFilled
  const result: Array<T> = []

  for (const item of array) {
    if (isPresent(item) && keep(item)) {
      result.push(item)
    }
  }

  if (!result.length) {
    return
  }

  return result
}
