import { describe, expect, it } from 'bun:test'
import { urlHookCases } from './cases.js'
import { composeUrlHooks } from './urls.js'

describe('urlHookCases', () => {
  it.each(urlHookCases)('should hold for composeUrlHooks: $name', (value) => {
    const { readUrl } = composeUrlHooks(value.hooks)

    expect(readUrl(value.url, value.baseUrl)).toBe(value.expected)
  })
})
