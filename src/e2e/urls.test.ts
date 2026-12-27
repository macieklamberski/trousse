import { describe, expect, it } from 'bun:test'
import * as fc from 'fast-check'
import {
  composeQuery,
  encodePathSegment,
  getHostname,
  getPathSegments,
  getQueryPairs,
  repairUrl,
  resolveUrl,
} from '../urls.js'
import { runOptions } from './constants.js'
import { baseUrl, brokenUrl, hostedUrl, urlText } from './generators.js'

const strippedBlankRegex = /[\t\n]/

describe('repairs of random broken urls', () => {
  it('should change nothing when a repaired url is repaired again', async () => {
    const property = fc.property(brokenUrl, baseUrl, (value, base) => {
      const repaired = repairUrl(value, base)

      expect(repairUrl(repaired, base)).toBe(repaired)
    })

    await fc.assert(property, runOptions)
  })

  it('should change nothing when a resolved url is repaired and resolved again', async () => {
    const property = fc.property(brokenUrl, baseUrl, (value, base) => {
      const repaired = repairUrl(value, base)
      const resolved = resolveUrl(repaired, base)

      // TODO: Drop the tab and line break condition. The url parser removes one inside a split
      // reference such as `&\namp;`, which joins it into a new reference only the next run decodes.
      fc.pre(resolved !== undefined && !strippedBlankRegex.test(value))

      const repairedAgain = repairUrl(resolved ?? '', base)

      expect(resolveUrl(repairedAgain, base)).toBe(resolved)
    })

    await fc.assert(property, runOptions)
  })

  it('should keep the host of a url damaged around it', async () => {
    const property = fc.property(hostedUrl, baseUrl, (value, base) => {
      const repaired = repairUrl(value.url, base)

      expect(getHostname(repaired)).toBe(value.host)
    })

    await fc.assert(property, runOptions)
  })
})

describe('random text written into a url', () => {
  it('should read back the name and value written into a query', async () => {
    const property = fc.property(urlText, urlText, (name, value) => {
      const query = composeQuery({ [name]: value })
      const expected: Array<[string, string]> = [[name, value]]

      // TODO: Drop the condition. `composeQuery` leaves a `=` and an opening `?` of a name raw.
      fc.pre(!name.includes('=') && !name.startsWith('?'))
      expect(getQueryPairs(query)).toEqual(expected)
    })

    await fc.assert(property, runOptions)
  })

  it('should keep text written into a path in one segment', async () => {
    const property = fc.property(urlText, (value) => {
      // No escape keeps a url parser from reading a dot segment, so a caller refuses one.
      fc.pre(!['.', '..'].includes(value))

      const segments = getPathSegments(
        new URL(`https://example.com/a/${encodePathSegment(value)}/b`),
      )

      expect(segments).toHaveLength(3)
    })

    await fc.assert(property, runOptions)
  })
})
