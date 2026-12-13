import { describe, expect, it } from 'bun:test'
import { toPatternList } from './patterns.js'

const exampleRegex = /example/
const otherRegex = /other/

describe('toPatternList', () => {
  it('should wrap a string in a list', () => {
    const value = 'example'

    expect(toPatternList(value)).toEqual(['example'])
  })

  it('should wrap a regex in a list', () => {
    expect(toPatternList(exampleRegex)).toEqual([exampleRegex])
  })

  it('should return a list as it is', () => {
    const value = ['example', otherRegex]

    expect(toPatternList(value)).toBe(value)
  })
})
