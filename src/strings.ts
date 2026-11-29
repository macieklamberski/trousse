import { isNonEmptyString, isString } from './is.js'

// String#trim strips every blank character except U+0085, and that one is kept on purpose. An
// edge U+0085 is almost always the last byte of a mis-decoded UTF-8 character, such as ✅ (E2 9C
// 85) read as Latin-1, and stripping it leaves the text unrecoverable. A string of only blank
// characters, U+0085 included, is still one isNonEmptyString rejects.
export const trimString = (value: unknown): string | undefined => {
  if (!isString(value)) {
    return
  }

  const trimmed = value.trim()

  if (!isNonEmptyString(trimmed)) {
    return
  }

  return trimmed
}
