// The characters that count as blank. U+FEFF, the byte order mark, is not White_Space, but `trim`
// strips it and it is never text.
// See: https://www.unicode.org/reports/tr44/#White_Space.
export const blankCharacterClass = '[\\p{White_Space}\\uFEFF]'

const blankCharRegex = new RegExp(blankCharacterClass, 'u')

// Strips every blank character from the edges, U+0085 included, which String#trim keeps.
export const stripBlankEdges = (value: string): string => {
  let start = 0
  let end = value.length

  while (start < end && blankCharRegex.test(value.charAt(start))) {
    start++
  }

  while (end > start && blankCharRegex.test(value.charAt(end - 1))) {
    end--
  }

  return value.slice(start, end)
}
