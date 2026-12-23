// Blanks, controls and format characters, such as a zero-width space or a direction mark, which
// come along with a link copied from a page or a chat.
export const invisibleClass = '[\\s\\p{Cc}\\p{Cf}]'

// The same characters as a percent escape, for a regex with the `i` flag.
export const encodedInvisible =
  '%[01][0-9a-f]|%20|%c2%(?:85|a0|ad)|%e2%80%(?:8[b-f]|a[a-e])|%e2%81%a[0-9a-f]|%ef%bb%bf'
