import { describe, expect, it } from 'bun:test'
import * as fc from 'fast-check'
import {
  coerceArray,
  coerceBoolean,
  coerceDate,
  coerceNumber,
  coerceSingular,
  coerceString,
} from '../coercions.js'
import { runOptions } from './constants.js'
import { coercible } from './generators.js'

const coercions: Array<(value: unknown) => unknown> = [
  coerceString,
  coerceNumber,
  coerceBoolean,
  coerceDate,
  coerceSingular,
  coerceArray,
]

describe('coercions of random values', () => {
  it.each(coercions)('should return the same value when %p coerces it again', async (coerce) => {
    const property = fc.property(coercible, (value) => {
      const coerced = coerce(value)

      expect(coerce(coerced)).toBe(coerced)
    })

    await fc.assert(property, runOptions)
  })
})
