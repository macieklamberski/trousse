// Blanks, controls and format characters, such as a zero-width space or a direction mark, which
// come along with a link copied from a page or a chat.
export const invisibleClass = '[\\s\\p{Cc}\\p{Cf}]'

// Every blank, every control and the format characters seen in links, as a percent escape. A regex
// with them needs the `i` flag.
export const encodedInvisible =
  '%[01][0-9a-f]|%20|%7f|%c2%(?:[89][0-9a-f]|a0|ad)|%d8%9c|%e1%9a%80|%e1%a0%8e|%e2%80%(?:8[0-9a-f]|a[89a-f])|%e2%81%(?:9f|a[0-9a-f])|%e3%80%80|%ef%bb%bf'
