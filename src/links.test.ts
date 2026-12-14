import { describe, expect, it } from 'bun:test'
import { isRelation } from './links.js'

describe('isRelation', () => {
  it('should match the relation name', () => {
    expect(isRelation('self', 'self')).toBe(true)
  })

  it('should match the relation name in any case', () => {
    expect(isRelation('Self', 'self')).toBe(true)
  })

  it('should match the IANA IRI form of the relation name', () => {
    const value = 'http://www.iana.org/assignments/relation/self'

    expect(isRelation(value, 'self')).toBe(true)
  })

  it('should not match another relation name', () => {
    expect(isRelation('alternate', 'self')).toBe(false)
  })

  it('should not match a rel holding several words', () => {
    expect(isRelation('alternate nofollow', 'alternate')).toBe(false)
  })
})
