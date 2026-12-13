import { describe, expect, it } from 'bun:test'
import { createTrimPredicate } from './trim.js'

const keepAll = () => true

describe('createTrimPredicate', () => {
  it('should drop null and undefined', () => {
    const predicate = createTrimPredicate({}, keepAll)

    expect(predicate(null)).toBe(false)
    expect(predicate(undefined)).toBe(false)
  })

  it('should use the fallback when keep is not set', () => {
    const predicate = createTrimPredicate({}, (value) => value !== 'draft')

    expect(predicate('draft')).toBe(false)
    expect(predicate('a')).toBe(true)
  })

  it('should use keep over the fallback', () => {
    const predicate = createTrimPredicate({ keep: (value) => value !== 'a' }, keepAll)

    expect(predicate('a')).toBe(false)
    expect(predicate('b')).toBe(true)
  })

  it('should drop a blank string with blank set', () => {
    const predicate = createTrimPredicate({ blank: true }, keepAll)

    expect(predicate('  ')).toBe(false)
    expect(predicate('a')).toBe(true)
  })

  it('should keep a blank string without blank set', () => {
    const predicate = createTrimPredicate({}, keepAll)

    expect(predicate('  ')).toBe(true)
  })

  it('should keep a non-string value with blank set', () => {
    const predicate = createTrimPredicate({ blank: true }, keepAll)

    expect(predicate(0)).toBe(true)
  })
})
