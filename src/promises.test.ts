import { describe, expect, it } from 'bun:test'
import { callQuietly, ignoreSettlement } from './promises.js'

describe('ignoreSettlement', () => {
  it('should swallow a rejection', async () => {
    const value = Promise.reject(new Error('The feed fetch failed'))

    ignoreSettlement(value)

    expect(await Promise.resolve('settled')).toBe('settled')
  })
})

describe('callQuietly', () => {
  it('should call the callback with the arguments', () => {
    const calls: Array<[string, number]> = []
    const value = (url: string, status: number) => {
      calls.push([url, status])
    }
    const expected: Array<[string, number]> = [['https://example.com/feed.xml', 404]]

    callQuietly(value, 'https://example.com/feed.xml', 404)

    expect(calls).toEqual(expected)
  })

  it('should swallow a throw', () => {
    const value = () => {
      throw new Error('The reporter failed')
    }
    const calling = () => callQuietly(value)

    expect(calling).not.toThrow()
  })

  it('should swallow the rejection of a callback that returns a promise', async () => {
    const value = () => {
      return Promise.reject(new Error('The reporter failed'))
    }

    callQuietly(value)

    expect(await Promise.resolve('settled')).toBe('settled')
  })

  it('should do nothing without a callback', () => {
    const calling = () => callQuietly(undefined)

    expect(calling).not.toThrow()
  })
})
