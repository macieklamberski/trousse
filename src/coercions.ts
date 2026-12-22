import { isBoolean, isNonEmptyString, isNullish, isNumber, isString, isValidDate } from './is.js'
import type { Nullish } from './types.js'

export const coerceString = (value: unknown): string | undefined => {
  if (isString(value)) {
    return value
  }

  if (isNumber(value)) {
    return String(value)
  }
}

export const coerceNumber = (value: unknown): number | undefined => {
  if (isNumber(value)) {
    return Number.isNaN(value) ? undefined : value
  }

  // StringToNumber reads a string of only whitespace as 0, with the whitespace set `trim` strips.
  // See: https://tc39.es/ecma262/#sec-stringtonumber.
  if (isString(value) && value.trim()) {
    const numeric = +value

    return Number.isNaN(numeric) ? undefined : numeric
  }
}

const trueRegex = /^\p{White_Space}*true\p{White_Space}*$/iu
const falseRegex = /^\p{White_Space}*false\p{White_Space}*$/iu

export const coerceBoolean = (value: unknown): boolean | undefined => {
  if (isBoolean(value)) {
    return value
  }

  if (isNonEmptyString(value)) {
    if (trueRegex.test(value)) {
      return true
    }

    if (falseRegex.test(value)) {
      return false
    }
  }
}

// A digit-only string is a date only as the four-digit year of the ECMAScript date format. Any
// other length falls to implementation-specific parsing, which reads `1` as the year 2001.
// See: https://tc39.es/ecma262/#sec-date-time-string-format.
const nonYearDigitsRegex = /^\s*(\d{1,3}|\d{5,})\s*$/

// A timezone offset with no date beside it parses as a year: `+0200` reads as the year 200, also
// inside `', NaN  NaN NaN:NaN:NaN +0200'`, a date printed from empty fields.
const trailingOffsetRegex = /[+-]\d{2}:?\d{2}\s*$/
const digitRegex = /\d/

export const coerceDate = (value: unknown): Date | undefined => {
  if (isValidDate(value)) {
    return value
  }

  if (isString(value) && nonYearDigitsRegex.test(value)) {
    return
  }

  if (
    isString(value) &&
    trailingOffsetRegex.test(value) &&
    !digitRegex.test(value.replace(trailingOffsetRegex, ''))
  ) {
    return
  }

  if (isNumber(value) || isNonEmptyString(value)) {
    const date = new Date(value)

    return !isValidDate(date) ? undefined : date
  }
}

export const coerceSingular = <T>(value: T | Array<T>): T | undefined => {
  // biome-ignore lint/plugin/useCoerceArray: This is coerceSingular.
  return Array.isArray(value) ? value[0] : value
}

type CoerceArray = {
  <T>(value: Nullish<T | Array<T>>): Array<T>
  <T>(value: Nullish<T | ReadonlyArray<T>>): ReadonlyArray<T>
}

export const coerceArray: CoerceArray = <T>(value: Nullish<T | Array<T>>): Array<T> => {
  if (isNullish(value)) {
    return []
  }

  // biome-ignore lint/plugin/useCoerceArray: This is coerceArray.
  return Array.isArray(value) ? value : [value]
}
