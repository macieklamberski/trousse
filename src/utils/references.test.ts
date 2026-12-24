import { describe, expect, it } from 'bun:test'
import { decodeReferences } from './references.js'

describe('decodeReferences', () => {
  it('should decode a named reference', () => {
    const value = 'https://example.com/feed?format=rss&amp;page=2'
    const expected = 'https://example.com/feed?format=rss&page=2'

    expect(decodeReferences(value)).toBe(expected)
  })

  it('should decode a numeric reference', () => {
    const value = 'https://example.com/feed?format=rss&#x26;page=2'
    const expected = 'https://example.com/feed?format=rss&page=2'

    expect(decodeReferences(value)).toBe(expected)
  })

  it('should decode a numeric ampersand whose hash is percent-encoded', () => {
    const value = 'https://example.com/feed?format=rss&%23038;page=2'
    const expected = 'https://example.com/feed?format=rss&page=2'

    expect(decodeReferences(value)).toBe(expected)
  })

  it('should decode a reference escaped more than once', () => {
    const value = 'https://example.com/caf&amp;amp;eacute;'
    const expected = 'https://example.com/café'

    expect(decodeReferences(value)).toBe(expected)
  })

  it('should keep a parameter named like a reference without its semicolon', () => {
    const value = 'https://example.com/feed?id=1&copy=2'

    expect(decodeReferences(value)).toBe(value)
  })

  it('should strip a blank a reference decodes to at the edge', () => {
    const value = 'https://example.com/feed&#32;'
    const expected = 'https://example.com/feed'

    expect(decodeReferences(value)).toBe(expected)
  })
})
