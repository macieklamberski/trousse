import { describe, expect, it } from 'bun:test'
import { omit, pick, setKey, toMap, trimObject } from './objects.js'

type CiteKind = 'bookmark' | 'repost'

describe('setKey', () => {
  it('should set an ordinary key', () => {
    const value: Record<string, string> = {}
    const expected = { title: 'Post' }

    setKey(value, 'title', 'Post')

    expect(value).toEqual(expected)
  })

  it('should set a __proto__ key as an own property', () => {
    const value: Record<string, string> = {}
    const expected: Array<[string, string]> = [['__proto__', 'x']]

    setKey(value, '__proto__', 'x')

    expect(Object.entries(value)).toEqual(expected)
  })

  it('should keep the prototype when setting a __proto__ key', () => {
    const value: Record<string, Record<string, number>> = {}

    setKey(value, '__proto__', { x: 1 })

    expect(Object.getPrototypeOf(value)).toBe(Object.prototype)
  })

  it('should set a constructor key as an own property', () => {
    const value: Record<string, string> = {}
    const expected: Array<[string, string]> = [['constructor', 'Post']]

    setKey(value, 'constructor', 'Post')

    expect(Object.entries(value)).toEqual(expected)
  })
})

describe('pick', () => {
  it('should keep only the listed keys', () => {
    const value = {
      id: 1,
      title: 'Post',
      author: 'Ada',
    }
    const expected = {
      id: 1,
      title: 'Post',
    }

    expect(pick(value, ['id', 'title'])).toEqual(expected)
  })

  it('should preserve the order of the listed keys', () => {
    const value = {
      id: 1,
      title: 'Post',
      author: 'Ada',
    }

    expect(Object.keys(pick(value, ['author', 'id']))).toEqual(['author', 'id'])
  })

  it('should skip keys the object does not have', () => {
    const value: { id: number; title?: string } = { id: 1 }

    expect(pick(value, ['id', 'title'])).toEqual({ id: 1 })
    expect('title' in pick(value, ['id', 'title'])).toBe(false)
  })

  it('should skip a key the object only inherits', () => {
    const value: { id: number; toString?: () => string } = { id: 1 }

    expect(pick(value, ['id', 'toString'])).toEqual({ id: 1 })
  })

  it('should keep a key explicitly set to undefined', () => {
    const value: { id: number; title?: string } = { id: 1, title: undefined }
    const result = pick(value, ['id', 'title'])

    expect('title' in result).toBe(true)
    expect(result.title).toBeUndefined()
  })

  it('should keep falsy values', () => {
    const value = {
      count: 0,
      label: '',
      flag: false,
    }
    const expected = {
      count: 0,
      label: '',
      flag: false,
    }

    expect(pick(value, ['count', 'label', 'flag'])).toEqual(expected)
  })

  it('should return an empty object for an empty key list', () => {
    const value = {
      id: 1,
      title: 'Post',
    }

    expect(pick(value, [])).toEqual({})
  })

  it('should copy nested values by reference', () => {
    const nested = { name: 'Ada' }
    const value = {
      id: 1,
      nested,
    }

    expect(pick(value, ['nested']).nested).toBe(nested)
  })

  it('should leave the source object untouched', () => {
    const value = {
      id: 1,
      title: 'Post',
    }
    pick(value, ['id'])

    expect(value).toEqual({ id: 1, title: 'Post' })
  })

  it('should accept a readonly key list', () => {
    const value = {
      id: 1,
      title: 'Post',
      author: 'Ada',
    }
    const keys = ['id', 'title'] as const

    expect(pick(value, keys)).toEqual({ id: 1, title: 'Post' })
  })

  it('should keep an own __proto__ key as data', () => {
    const value = JSON.parse('{"__proto__":{"x":1},"a":1}')
    const result = pick(value, ['__proto__'])

    expect(Object.keys(result)).toEqual(['__proto__'])
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype)
  })
})

describe('omit', () => {
  it('should drop the listed keys', () => {
    const value = {
      id: 1,
      title: 'Post',
      author: 'Ada',
    }
    const expected = { id: 1 }

    expect(omit(value, ['title', 'author'])).toEqual(expected)
  })

  it('should ignore keys the object does not have', () => {
    const value: { id: number; title?: string } = { id: 1 }

    expect(omit(value, ['title'])).toEqual({ id: 1 })
  })

  it('should drop a key explicitly set to undefined', () => {
    const value: { id: number; title?: string } = { id: 1, title: undefined }

    expect('title' in omit(value, ['title'])).toBe(false)
  })

  it('should keep falsy values of the remaining keys', () => {
    const value = {
      count: 0,
      label: '',
      flag: false,
    }
    const expected = {
      count: 0,
      label: '',
    }

    expect(omit(value, ['flag'])).toEqual(expected)
  })

  it('should return a copy of the object for an empty key list', () => {
    const value = {
      id: 1,
      title: 'Post',
    }
    const result = omit(value, [])

    expect(result).toEqual(value)
    expect(result).not.toBe(value)
  })

  it('should copy nested values by reference', () => {
    const nested = { name: 'Ada' }
    const value = {
      id: 1,
      nested,
    }

    expect(omit(value, ['id']).nested).toBe(nested)
  })

  it('should leave the source object untouched', () => {
    const value = {
      id: 1,
      title: 'Post',
    }
    omit(value, ['title'])

    expect(value).toEqual({ id: 1, title: 'Post' })
  })

  it('should accept a readonly key list', () => {
    const value = {
      id: 1,
      title: 'Post',
      author: 'Ada',
    }
    const keys = ['title', 'author'] as const

    expect(omit(value, keys)).toEqual({ id: 1 })
  })
})

describe('trimObject', () => {
  it('should return the same object when every field passes', () => {
    const value = {
      id: 1,
      title: 'Post',
      author: 'Ada',
    }

    expect(trimObject(value)).toBe(value)
  })

  it('should drop the fields that are null or undefined', () => {
    const value = {
      id: 1,
      title: 'Post',
      author: null,
      updatedAt: undefined,
    }
    const expected = {
      id: 1,
      title: 'Post',
    }

    expect(trimObject(value)).toEqual(expected)
  })

  it('should keep empty strings, zeros and false by default', () => {
    const value = {
      count: 0,
      label: '',
      flag: false,
      author: null,
    }
    const expected = {
      count: 0,
      label: '',
      flag: false,
    }

    expect(trimObject(value)).toEqual(expected)
  })

  it('should drop the fields the keep option rejects', () => {
    const value = {
      id: 1,
      label: '',
      count: 0,
      title: 'Post',
    }
    const expected = {
      id: 1,
      title: 'Post',
    }

    expect(trimObject(value, { keep: Boolean })).toEqual(expected)
  })

  it('should drop null and undefined when the keep option accepts them', () => {
    const value = {
      id: 1,
      label: null,
      author: undefined,
    }
    const expected = {
      id: 1,
    }
    const keep = () => true

    expect(trimObject(value, { keep })).toEqual(expected)
  })

  it('should drop null and undefined when the positional keep accepts them', () => {
    const value = {
      id: 1,
      label: null,
      author: undefined,
    }
    const expected = {
      id: 1,
    }
    const keep = () => true

    expect(trimObject(value, keep)).toEqual(expected)
  })

  it('should accept the keep predicate as the second argument', () => {
    const value = {
      id: 1,
      label: '',
      count: 0,
      title: 'Post',
    }
    const expected = {
      id: 1,
      title: 'Post',
    }

    expect(trimObject(value, Boolean)).toEqual(expected)
  })

  it('should drop blank strings with the blank option', () => {
    const value = {
      id: 1,
      label: '',
      summary: ' \t\u0085',
      count: 0,
      isDraft: false,
      title: ' Post ',
      author: undefined,
    }
    const expected = {
      id: 1,
      count: 0,
      isDraft: false,
      title: ' Post ',
    }

    expect(trimObject(value, { blank: true })).toEqual(expected)
  })

  it('should drop the fields either the keep or the blank option rejects', () => {
    const value = {
      id: 1,
      label: '  ',
      count: 0,
      title: 'Post',
    }
    const expected = {
      id: 1,
      title: 'Post',
    }

    expect(trimObject(value, { keep: Boolean, blank: true })).toEqual(expected)
  })

  it('should return undefined when no field passes', () => {
    const value = {
      author: null,
      updatedAt: undefined,
    }

    expect(trimObject(value)).toBeUndefined()
  })

  it('should return undefined for an empty object', () => {
    expect(trimObject({})).toBeUndefined()
  })

  // Symbol keys are not enumerable with for..in, so a rebuilt object loses them.
  it('should drop symbol keys when the object is rebuilt', () => {
    const key = Symbol('internal')
    const value = {
      id: 1,
      author: undefined,
      [key]: 'symbol value',
    }
    const expected = { id: 1 }

    expect(trimObject(value)).toEqual(expected)
  })

  // Only top-level fields are trimmed; nested objects and arrays pass through by reference,
  // absent inner values and all.
  it('should leave nested values untrimmed', () => {
    const author = {
      name: 'Ada',
      email: undefined,
    }
    const value = {
      author,
      publisher: undefined,
      tags: ['news', undefined, 'tech'],
    }
    const result = trimObject(value)

    expect(result?.author).toBe(author)
    expect(result?.tags).toEqual(['news', undefined, 'tech'])
  })

  it('should read getters into plain values', () => {
    const value = {
      get id() {
        return 1
      },
      author: undefined,
    }
    const expected = { id: 1 }

    expect(trimObject(value)).toEqual(expected)
  })

  it('should leave the source object untouched', () => {
    const value = {
      id: 1,
      author: null,
    }
    trimObject(value)

    expect(value).toEqual({ id: 1, author: null })
  })

  it('should keep an own __proto__ key as data', () => {
    const value = JSON.parse('{"__proto__":{"x":1},"a":null,"b":1}')
    const result = trimObject(value)

    expect(Object.keys(result ?? {})).toEqual(['__proto__', 'b'])
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype)
  })
})

describe('toMap', () => {
  it('should turn every field into an entry', () => {
    const value = {
      album: 400,
      song: 252,
    }
    const expected = new Map([
      ['album', 400],
      ['song', 252],
    ])

    expect(toMap(value)).toEqual(expected)
  })

  it('should accept an explicit value type', () => {
    const value = toMap<CiteKind>({ 'bookmark-of': 'bookmark', 'repost-of': 'repost' })
    const expected = new Map<string, CiteKind>([
      ['bookmark-of', 'bookmark'],
      ['repost-of', 'repost'],
    ])

    expect(value).toEqual(expected)
  })

  it('should keep a field whose value is undefined', () => {
    const value = toMap({ album: 450, song: 175, 'music-video': undefined })

    expect(value.has('music-video')).toBe(true)
    expect(value.get('music-video')).toBeUndefined()
  })

  it('should not resolve a key that lives on the object prototype', () => {
    const value = toMap({ album: 400 })

    expect(value.has('constructor')).toBe(false)
    expect(value.get('constructor')).toBeUndefined()
  })

  it('should keep a key that is not a valid identifier', () => {
    const value = toMap({ 'application/rss+xml': 'rss' })
    const expected = new Map([['application/rss+xml', 'rss']])

    expect(value).toEqual(expected)
  })

  it('should preserve the order of the fields', () => {
    const value = toMap({ album: 400, song: 252, podcast: 180 })

    expect([...value.keys()]).toEqual(['album', 'song', 'podcast'])
  })

  it('should return an empty map for an empty object', () => {
    expect(toMap({}).size).toBe(0)
  })
})
