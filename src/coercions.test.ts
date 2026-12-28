import { describe, expect, it } from 'bun:test'
import {
  coerceArray,
  coerceBoolean,
  coerceDate,
  coerceNumber,
  coerceSingular,
  coerceString,
} from './coercions.js'

describe('coerceString', () => {
  it('should return string as-is', () => {
    const value = 'hello'
    const expected = 'hello'

    expect(coerceString(value)).toBe(expected)
  })

  it('should convert number to string', () => {
    const value = 42
    const expected = '42'

    expect(coerceString(value)).toBe(expected)
  })

  it('should return empty string as-is', () => {
    const value = ''
    const expected = ''

    expect(coerceString(value)).toBe(expected)
  })

  it('should convert zero to string', () => {
    const value = 0
    const expected = '0'

    expect(coerceString(value)).toBe(expected)
  })

  it('should return undefined for NaN', () => {
    expect(coerceString(Number.NaN)).toBeUndefined()
  })

  it('should convert negative number to string', () => {
    const value = -42
    const expected = '-42'

    expect(coerceString(value)).toBe(expected)
  })

  it('should return undefined for boolean', () => {
    expect(coerceString(true)).toBeUndefined()
  })

  it('should return undefined for null', () => {
    expect(coerceString(null)).toBeUndefined()
  })

  it('should return undefined for undefined', () => {
    expect(coerceString(undefined)).toBeUndefined()
  })

  it('should return undefined for object', () => {
    expect(coerceString({ key: 'value' })).toBeUndefined()
  })
})

describe('coerceNumber', () => {
  it('should return number as-is', () => {
    expect(coerceNumber(420)).toBe(420)
    expect(coerceNumber(0)).toBe(0)
    expect(coerceNumber(-1.5)).toBe(-1.5)
  })

  it('should return undefined for NaN', () => {
    expect(coerceNumber(Number.NaN)).toBeUndefined()
  })

  it('should parse integer string to number', () => {
    expect(coerceNumber('42')).toBe(42)
  })

  it('should parse float string to number', () => {
    expect(coerceNumber('36.6')).toBe(36.6)
  })

  it('should parse negative string to number', () => {
    expect(coerceNumber('-1')).toBe(-1)
  })

  it('should parse zero string to number', () => {
    expect(coerceNumber('0')).toBe(0)
  })

  it('should parse string with surrounding whitespace', () => {
    expect(coerceNumber('  42  ')).toBe(42)
  })

  it('should parse scientific notation string', () => {
    expect(coerceNumber('1e3')).toBe(1000)
  })

  it('should parse hexadecimal string', () => {
    expect(coerceNumber('0x10')).toBe(16)
  })

  // Number('Infinity') is not NaN, so Infinity flows through the guard. Pinned so
  // a future finiteness check must update this test deliberately.
  it('should return Infinity for the string Infinity', () => {
    expect(coerceNumber('Infinity')).toBe(Number.POSITIVE_INFINITY)
  })

  it('should return undefined for non-numeric string', () => {
    expect(coerceNumber('javascript')).toBeUndefined()
  })

  it('should return undefined for partially numeric string', () => {
    expect(coerceNumber('42abc')).toBeUndefined()
  })

  it('should return undefined for empty string', () => {
    expect(coerceNumber('')).toBeUndefined()
  })

  it('should return undefined for whitespace-only string', () => {
    expect(coerceNumber('   ')).toBeUndefined()
  })

  it('should return undefined for a byte order mark', () => {
    expect(coerceNumber('\ufeff')).toBeUndefined()
  })

  it('should parse a number after a byte order mark', () => {
    expect(coerceNumber('\ufeff42')).toBe(42)
  })

  it('should return undefined for boolean', () => {
    expect(coerceNumber(true)).toBeUndefined()
  })

  it('should return undefined for array', () => {
    expect(coerceNumber(['javascript', { another: 'typescript' }])).toBeUndefined()
  })

  it('should return undefined for object', () => {
    expect(coerceNumber({ name: 'javascript' })).toBeUndefined()
  })

  it('should return undefined for null and undefined', () => {
    expect(coerceNumber(null)).toBeUndefined()
    expect(coerceNumber(undefined)).toBeUndefined()
  })
})

describe('coerceBoolean', () => {
  it('should return boolean true', () => {
    expect(coerceBoolean(true)).toBe(true)
  })

  it('should return boolean false', () => {
    expect(coerceBoolean(false)).toBe(false)
  })

  it('should handle true string', () => {
    expect(coerceBoolean('true')).toBe(true)
  })

  it('should handle false string', () => {
    expect(coerceBoolean('false')).toBe(false)
  })

  it('should handle case insensitive false string', () => {
    expect(coerceBoolean('FaLse')).toBe(false)
  })

  it('should handle values with whitespace around', () => {
    expect(coerceBoolean(' true ')).toBe(true)
    expect(coerceBoolean('\ttrue\t')).toBe(true)
    expect(coerceBoolean('\nTRUE\n')).toBe(true)
    expect(coerceBoolean(' \t\nTrUe\n\t ')).toBe(true)
    expect(coerceBoolean(' false ')).toBe(false)
    expect(coerceBoolean('\tfalse\t')).toBe(false)
    expect(coerceBoolean('\nFALSE\n')).toBe(false)
    expect(coerceBoolean(' \t\nFaLsE\n\t ')).toBe(false)
  })

  it('should handle non-boolean string', () => {
    expect(coerceBoolean('javascript')).toBeUndefined()
  })

  it('should return undefined for number', () => {
    expect(coerceBoolean(420)).toBeUndefined()
  })

  it('should handle array', () => {
    expect(coerceBoolean(['javascript', { another: 'typescript' }])).toBeUndefined()
  })

  it('should handle object', () => {
    expect(coerceBoolean({ name: 'javascript' })).toBeUndefined()
  })

  it('should handle null and undefined', () => {
    expect(coerceBoolean(null)).toBeUndefined()
    expect(coerceBoolean(undefined)).toBeUndefined()
  })
})

describe('coerceDate', () => {
  it('should return valid Date as-is', () => {
    const value = new Date('2026-01-01')

    expect(coerceDate(value)).toBe(value)
  })

  it('should return undefined for invalid Date', () => {
    expect(coerceDate(new Date('not a date'))).toBeUndefined()
  })

  it('should parse ISO date string', () => {
    expect(coerceDate('2026-01-01T12:00:00Z')).toEqual(new Date('2026-01-01T12:00:00Z'))
  })

  it('should parse timestamp number', () => {
    expect(coerceDate(1750000000000)).toEqual(new Date(1750000000000))
  })

  it('should parse zero timestamp', () => {
    expect(coerceDate(0)).toEqual(new Date(0))
  })

  it('should return undefined for non-date string', () => {
    expect(coerceDate('javascript')).toBeUndefined()
  })

  it('should parse a four-digit year string', () => {
    expect(coerceDate('2024')).toEqual(new Date('2024-01-01T00:00:00Z'))
  })

  const nonYearDigitStrings: Array<string> = ['0', '1', '12', '123', '12345', '123456']

  it.each(nonYearDigitStrings)('should return undefined for the digit string %s', (value) => {
    expect(coerceDate(value)).toBeUndefined()
  })

  it('should return undefined for a padded digit string', () => {
    expect(coerceDate(' 1 ')).toBeUndefined()
  })

  it('should return undefined for empty and whitespace-only strings', () => {
    expect(coerceDate('')).toBeUndefined()
    expect(coerceDate('   ')).toBeUndefined()
  })

  it('should return undefined for NaN', () => {
    expect(coerceDate(Number.NaN)).toBeUndefined()
  })

  it('should return undefined for a date string printed from NaN fields', () => {
    const value = ', NaN  NaN NaN:NaN:NaN +0200'

    expect(coerceDate(value)).toBeUndefined()
  })

  const offsetOnlyStrings: Array<string> = [
    '+0200',
    '-0700',
    '+02:00',
    'GMT+0200',
    'Tue +0200',
    'Invalid Date +0200',
    ', undefined  undefined undefined:undefined:undefined +0200',
  ]

  it.each(offsetOnlyStrings)('should return undefined for the offset-only string %s', (value) => {
    expect(coerceDate(value)).toBeUndefined()
  })

  it('should parse an ISO date with an offset', () => {
    const value = '2025-06-10T14:30:00+02:00'
    const expected = new Date('2025-06-10T12:30:00Z')

    expect(coerceDate(value)).toEqual(expected)
  })

  it('should parse an RFC 822 date string', () => {
    const value = 'Tue, 10 Jun 2025 14:30:00 +0200'
    const expected = new Date('2025-06-10T12:30:00Z')

    expect(coerceDate(value)).toEqual(expected)
  })

  const yearlessStrings: Array<string> = [
    'Dec 25',
    '25 December',
    'Dec 01',
    'Feb 29',
    'Friday, April 5',
    '02/14',
    '02-14',
    'Dec 25 (2024)',
    'Fri, 05 Apr 10:00:00 GMT',
    'Fri Apr 05 10:00:00',
    'Fri, 05 Apr 10:00:00 +0200',
    'Fri, 05 Apr 10:00:00 +2001',
    'Dec 25 20:01',
    'Dec 25, 10:00 PM',
    'Jan 1 00:00 +1400', // Reads as the last day of 2000
    'Dec 31 23:00 -1100', // Reads as the first day of 2002
    'Item 5', // Reads as May 1
  ]

  it.each(yearlessStrings)('should return undefined for the string %s with no year', (value) => {
    expect(coerceDate(value)).toBeUndefined()
  })

  const april5In2001Strings: Array<string> = [
    'Thu, 05 Apr 2001 10:00:00 GMT',
    '05 Apr 01 10:00:00 GMT',
    'Thu Apr 5 10:00:00 GMT 2001',
    'April 5, 2001 10:00 GMT',
    '2001 Apr 5 10:00 GMT',
    '5-Apr-2001 10:00 GMT',
    '04/05/01 10:00 GMT',
    '2001/04/05 10:00 GMT',
    '2001-04-05 10:00:00 UTC',
    '2001-04-05T10:00:00Z',
    '2001-04-05T12:00:00+02:00',
    'Thu Apr 05 2001 12:00:00 GMT+0200 (CEST)',
  ]

  it.each(april5In2001Strings)('should parse %s with the year 2001 written', (value) => {
    const expected = new Date('2001-04-05T10:00:00Z')

    expect(coerceDate(value)).toEqual(expected)
  })

  it('should parse a date with the year 2001 written and the minutes missing', () => {
    const value = 'Thu, 05 Apr 2001 10:'
    const expected = new Date(2001, 3, 5, 10)

    expect(coerceDate(value)).toEqual(expected)
  })

  it('should parse a New Year date with an offset cut off after the hour', () => {
    const value = 'Mon, 01 Jan 2001 00:00:00 +00:'
    const expected = new Date('2001-01-01T00:00:00Z')

    expect(coerceDate(value)).toEqual(expected)
  })

  const april2001Strings: Array<string> = [
    '2001-04',
    '2001/04 GMT',
    'April 2001 GMT',
    '2001 Apr GMT',
  ]

  it.each(april2001Strings)('should parse %s with no day', (value) => {
    const expected = new Date('2001-04-01T00:00:00Z')

    expect(coerceDate(value)).toEqual(expected)
  })

  const otherYearStrings: Array<[string, string]> = [
    ['Fri, 05 Apr 2024 10:00:00 GMT', '2024-04-05T10:00:00Z'],
    ['05 Apr 24 10:00:00 GMT', '2024-04-05T10:00:00Z'],
    ['Dec 25, 2024 GMT', '2024-12-25T00:00:00Z'],
    ['12/25/24 GMT', '2024-12-25T00:00:00Z'],
    ['April 2024 GMT', '2024-04-01T00:00:00Z'],
    ['2024-04', '2024-04-01T00:00:00Z'],
    ['0005', '0005-01-01T00:00:00Z'],
    ['0004-05', '0004-05-01T00:00:00Z'],
    ['0999-01-01', '0999-01-01T00:00:00Z'],
    ['+012024-01-01T00:00:00Z', '+012024-01-01T00:00:00Z'],
  ]

  it.each(otherYearStrings)('should parse %s with another year written', (value, date) => {
    const expected = new Date(date)

    expect(coerceDate(value)).toEqual(expected)
  })

  it('should parse a timestamp in 2001', () => {
    const value = 986464800000
    const expected = new Date('2001-04-05T10:00:00Z')

    expect(coerceDate(value)).toEqual(expected)
  })

  it('should return undefined for boolean, object, array', () => {
    expect(coerceDate(true)).toBeUndefined()
    expect(coerceDate({ date: '2026-01-01' })).toBeUndefined()
    expect(coerceDate(['2026-01-01'])).toBeUndefined()
  })

  it('should return undefined for null and undefined', () => {
    expect(coerceDate(null)).toBeUndefined()
    expect(coerceDate(undefined)).toBeUndefined()
  })
})

describe('coerceSingular', () => {
  it('should return the first element of an array', () => {
    expect(coerceSingular([1, 2, 3])).toBe(1)
    expect(coerceSingular(['a', 'b', 'c'])).toBe('a')
    expect(coerceSingular([{ key: 'value' }, { another: 'object' }])).toEqual({ key: 'value' })
  })

  it('should return the value itself when not an array', () => {
    expect(coerceSingular(42)).toBe(42)
    expect(coerceSingular('string')).toBe('string')
    expect(coerceSingular(true)).toBe(true)
    expect(coerceSingular({ key: 'value' })).toEqual({ key: 'value' })
  })

  it('should handle empty arrays', () => {
    expect(coerceSingular([])).toBeUndefined()
  })

  it('should handle arrays with undefined or null first elements', () => {
    expect(coerceSingular([undefined, 1, 2])).toBeUndefined()
    expect(coerceSingular([null, 1, 2])).toBeNull()
  })

  it('should handle array-like objects correctly', () => {
    const arrayLike = {
      0: 'first',
      1: 'second',
      length: 2,
    }

    expect(coerceSingular(arrayLike)).toEqual(arrayLike)
  })

  it('should handle null and undefined', () => {
    expect(coerceSingular(null)).toBeNull()
    expect(coerceSingular(undefined)).toBeUndefined()
  })
})

describe('coerceArray', () => {
  it('should return array as-is', () => {
    const value = [1, 2, 3]

    expect(coerceArray(value)).toBe(value)
  })

  it('should wrap scalar values in an array', () => {
    expect(coerceArray(42)).toEqual([42])
    expect(coerceArray('a')).toEqual(['a'])
    expect(coerceArray({ key: 'value' })).toEqual([{ key: 'value' }])
  })

  it('should wrap falsy non-nullish values in an array', () => {
    expect(coerceArray(0)).toEqual([0])
    expect(coerceArray('')).toEqual([''])
    expect(coerceArray(false)).toEqual([false])
  })

  it('should return empty array for null and undefined', () => {
    expect(coerceArray(null)).toHaveLength(0)
    expect(coerceArray(undefined)).toHaveLength(0)
  })

  it('should return empty array as-is', () => {
    const value: Array<string> = []

    expect(coerceArray(value)).toBe(value)
  })

  it('should return readonly array as-is', () => {
    const value: ReadonlyArray<string> = ['a', 'b']
    const coerced: ReadonlyArray<string> = coerceArray(value)

    expect(coerced).toBe(value)
  })
})
