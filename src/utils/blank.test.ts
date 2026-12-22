import { describe, expect, it } from 'bun:test'
import { blankCharacterClass, stripBlankEdges } from './blank.js'

const blankRegex = new RegExp(blankCharacterClass, 'u')

describe('blankCharacterClass', () => {
  it('should match the byte order mark', () => {
    const value = '\uFEFF'

    expect(blankRegex.test(value)).toBe(true)
  })

  it('should not match a letter', () => {
    const value = 'a'

    expect(blankRegex.test(value)).toBe(false)
  })
})

describe('stripBlankEdges', () => {
  it('should return a value without blank edges unchanged', () => {
    const value = 'a b'

    expect(stripBlankEdges(value)).toBe(value)
  })

  it('should strip spaces from both edges', () => {
    const value = '  a b  '

    expect(stripBlankEdges(value)).toBe('a b')
  })

  it('should strip a next line character, which trim keeps', () => {
    const value = '\u0085a\u0085'

    expect(stripBlankEdges(value)).toBe('a')
  })

  it('should strip a next line character behind other blank characters', () => {
    const value = ' \u0085 a \u0085 '

    expect(stripBlankEdges(value)).toBe('a')
  })

  it('should keep a blank character between other characters', () => {
    const value = '\u0085a\u0085b\u0085'

    expect(stripBlankEdges(value)).toBe('a\u0085b')
  })

  it('should return an empty string for a value of blank characters only', () => {
    const value = '\u0085 \uFEFF'

    expect(stripBlankEdges(value)).toBe('')
  })
})
