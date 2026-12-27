import { isAnyOf } from './matching.js'
import { trimString } from './strings.js'
import type { HeaderLink } from './types/headers.js'
import type { Nullish } from './types/is.js'

// A quote opens a string only after `=`. The string takes every separator and escaped quote in it,
// and one left open takes the rest.
// A target takes no `<`, or a run of them would be scanned again from each comma.
const linkRegex =
  /(?:^|,)\s*<(?<target>[^<>]*)>(?<parameters>(?:[^,=]+|=(?:\s*"(?:[^"\\]+|\\[\s\S])*"?)?)*)/g
const parameterRegex = /(?:[^,;=]+|=(?:\s*"(?:[^"\\]+|\\[\s\S])*"?)?)+/g
const quotedRegex = /^"((?:[^"\\]+|\\[\s\S])*)/
const escapedCharRegex = /\\([\s\S])/g

// The value of the first parameter with the name, unquoted.
const getParameter = (text: string, name: string): string | undefined => {
  for (const [parameter] of text.matchAll(parameterRegex)) {
    const equalsIndex = parameter.indexOf('=')

    if (equalsIndex === -1 || !isAnyOf(parameter.slice(0, equalsIndex), name)) {
      continue
    }

    const value = parameter.slice(equalsIndex + 1).trim()
    const quoted = quotedRegex.exec(value)?.[1]

    return trimString(quoted?.replace(escapedCharRegex, '$1') ?? value)
  }
}

// The links of a Link header. One that is malformed is skipped, and the links after it are kept.
// See: https://www.rfc-editor.org/rfc/rfc8288#section-3.
export const parseLinkHeader = (value: Nullish<string>): Array<HeaderLink> => {
  const links: Array<HeaderLink> = []

  for (const match of value?.matchAll(linkRegex) ?? []) {
    const { target = '', parameters = '' } = match.groups ?? {}

    links.push({
      target: target.trim(),
      rel: getParameter(parameters, 'rel'),
      type: getParameter(parameters, 'type'),
    })
  }

  return links
}
