import { describe, expect, it } from 'bun:test'
import { trimArray } from './arrays.js'
import * as deprecated from './deprecated.js'
import { isLocale, isRegion } from './locales.js'
import { isLooseMatch } from './matching.js'
import { addMissingScheme, fixMalformedScheme, resolveFeedScheme, upgradeScheme } from './urls.js'

const newNames: Record<string, unknown> = {
  omitEmpty: trimArray,
  isLocaleSegment: isLocale,
  isRegionSegment: isRegion,
  isSameText: isLooseMatch,
  fixMalformedProtocol: fixMalformedScheme,
  resolveFeedProtocol: resolveFeedScheme,
  addMissingProtocol: addMissingScheme,
  upgradeProtocol: upgradeScheme,
}

const deprecatedExports: Record<string, unknown> = { ...deprecated }
const newNameEntries: Array<[string, unknown]> = Object.entries(newNames)
const deprecatedNames = Object.keys(deprecatedExports)

describe('deprecated', () => {
  it.each(newNameEntries)('should keep %s equal to its new name', (name, expected) => {
    expect(deprecatedExports[name]).toBe(expected)
  })

  it.each(deprecatedNames)('should list the new name of %s', (name) => {
    expect(newNames).toHaveProperty(name)
  })
})
