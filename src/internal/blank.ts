// The characters that count as blank. U+FEFF, the byte order mark, is not White_Space, but `trim`
// strips it and it is never text.
// See: https://www.unicode.org/reports/tr44/#White_Space.
export const blankCharacterClass = '[\\p{White_Space}\\uFEFF]'

const blankCharRegex = new RegExp(blankCharacterClass, 'u')

const nextLineChar = '\u0085'

// Strips every blank character from the edges, U+0085 included, which String#trim keeps.
export const stripBlankEdges = (value: string): string => {
  // String#trim strips every blank character but U+0085, so a value it leaves whole has a blank
  // edge only when an edge is U+0085.
  if (value.trim() === value && !value.startsWith(nextLineChar) && !value.endsWith(nextLineChar)) {
    return value
  }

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
