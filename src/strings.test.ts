import { describe, expect, it } from 'bun:test'
import { collapseWhitespace, trimString } from './strings.js'

describe('trimString', () => {
  it('should return the string unchanged when it has no edge whitespace', () => {
    const value = 'Daily digest'

    expect(trimString(value)).toBe(value)
  })

  it('should strip whitespace from both edges', () => {
    const value = ' \t\nDaily digest\r\n '
    const expected = 'Daily digest'

    expect(trimString(value)).toBe(expected)
  })

  it('should strip Unicode whitespace from both edges', () => {
    const value = '\u00a0\u3000Daily digest\u2028 '
    const expected = 'Daily digest'

    expect(trimString(value)).toBe(expected)
  })

  it('should strip a byte order mark from the edges', () => {
    const value = '\uFEFFDaily digest\uFEFF'
    const expected = 'Daily digest'

    expect(trimString(value)).toBe(expected)
  })

  it('should strip NBSP from the edges', () => {
    const value = '\u00a0Daily digest\u00a0'
    const expected = 'Daily digest'

    expect(trimString(value)).toBe(expected)
  })

  it('should keep NEL at the edges', () => {
    const value = '\u0085Daily digest\u0085'

    expect(trimString(value)).toBe(value)
  })

  it('should keep the last byte of a UTF-8 character read as Latin-1', () => {
    const value = 'Done \u00e2\u009c\u0085'

    expect(trimString(value)).toBe(value)
  })

  it('should strip whitespace outside an edge NEL', () => {
    const value = ' \u0085Daily digest\u0085 '
    const expected = '\u0085Daily digest\u0085'

    expect(trimString(value)).toBe(expected)
  })

  it('should keep inner whitespace', () => {
    const value = ' Daily \u0085\u00a0 digest '
    const expected = 'Daily \u0085\u00a0 digest'

    expect(trimString(value)).toBe(expected)
  })

  it('should return undefined for an empty string', () => {
    const value = ''

    expect(trimString(value)).toBeUndefined()
  })

  it('should return undefined for a whitespace-only string', () => {
    const value = ' \t\n\u00a0\u3000'

    expect(trimString(value)).toBeUndefined()
  })

  it('should return undefined for a byte order mark alone', () => {
    const value = '\uFEFF'

    expect(trimString(value)).toBeUndefined()
  })

  it('should return undefined for NEL among whitespace', () => {
    const value = ' \u0085\u00a0'

    expect(trimString(value)).toBeUndefined()
  })

  it('should return undefined for NEL alone', () => {
    const value = '\u0085'

    expect(trimString(value)).toBeUndefined()
  })

  it('should return undefined for a number', () => {
    const value = 42

    expect(trimString(value)).toBeUndefined()
  })

  it('should return undefined for null and undefined', () => {
    expect(trimString(null)).toBeUndefined()
    expect(trimString(undefined)).toBeUndefined()
  })

  it('should return undefined for a String object', () => {
    // biome-ignore lint/style/useConsistentBuiltinInstantiation: A String object is the input under test.
    const value = new String('Daily digest')

    expect(trimString(value)).toBeUndefined()
  })

  it('should return a long inner whitespace run in linear time', () => {
    const value = `a${' '.repeat(200_000)}b`

    expect(trimString(value)).toBe(value)
  })
})

describe('collapseWhitespace', () => {
  it('should collapse inner whitespace runs into one space', () => {
    const value = 'Daily \t\n digest  of  news'
    const expected = 'Daily digest of news'

    expect(collapseWhitespace(value)).toBe(expected)
  })

  it('should trim the edges', () => {
    const value = ' \nDaily digest\u00a0'
    const expected = 'Daily digest'

    expect(collapseWhitespace(value)).toBe(expected)
  })

  it('should keep letter case', () => {
    const value = 'Daily Digest'

    expect(collapseWhitespace(value)).toBe(value)
  })

  it('should return a string with nothing to collapse unchanged', () => {
    const value = 'Daily digest'

    expect(collapseWhitespace(value)).toBe(value)
  })

  it('should keep NEL at the edges', () => {
    const value = '\u0085Daily digest\u0085'

    expect(collapseWhitespace(value)).toBe(value)
  })

  it('should return undefined for a blank string', () => {
    const value = ' \t\n '

    expect(collapseWhitespace(value)).toBeUndefined()
  })

  it('should return undefined for a non-string', () => {
    expect(collapseWhitespace(42)).toBeUndefined()
  })

  it('should collapse a long whitespace run', () => {
    const value = `Daily${' \t'.repeat(100_000)}digest`
    const expected = 'Daily digest'

    expect(collapseWhitespace(value)).toBe(expected)
  })
})
