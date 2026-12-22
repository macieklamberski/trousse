import { isFunction, isPresent } from './is.js'
import type { AnyOf, TrimOptions, TrimPredicate } from './types.js'
import { createTrimPredicate } from './utils/trim.js'

// Writes the key as an own property. Assigning to `__proto__` sets the prototype instead, which
// drops a value that is not an object and makes an object's fields inherited.
// See: https://tc39.es/ecma262/#sec-object.prototype.__proto__.
export const setKey = <T extends object, K extends keyof T>(
  object: T,
  key: K,
  value: T[K],
): void => {
  if (key === '__proto__') {
    Object.defineProperty(object, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    })

    return
  }

  object[key] = value
}

// Keys the object does not have are skipped rather than set to undefined, so picking from a
// value with optional fields yields only the ones actually present. An inherited member, such as
// `toString`, is not the object's own and is skipped too.
export const pick = <T extends object, K extends keyof T>(
  object: T,
  keys: ReadonlyArray<K>,
): Pick<T, K> => {
  const result: Partial<Pick<T, K>> = {}

  for (const key of keys) {
    if (Object.hasOwn(object, key)) {
      setKey(result, key, object[key])
    }
  }

  return result as Pick<T, K>
}

export const omit = <T extends object, K extends keyof T>(
  object: T,
  keys: ReadonlyArray<K>,
): Omit<T, K> => {
  const result: Partial<T> = { ...object }

  for (const key of keys) {
    delete result[key]
  }

  return result as Omit<T, K>
}

type TrimObject = {
  <T extends Record<string, unknown>>(object: T, options?: TrimOptions): AnyOf<T> | undefined
  /** @deprecated Pass `{ keep }` instead. Removed in 5.0.0. */
  <T extends Record<string, unknown>>(object: T, keep: TrimPredicate): AnyOf<T> | undefined
}

// Drops the null and undefined fields, and those whose value fails the keep predicate.
// Returns undefined when nothing survives, and the input object itself when everything does, so
// the fully-present case allocates nothing.
export const trimObject: TrimObject = <T extends Record<string, unknown>>(
  object: T,
  options: TrimOptions | TrimPredicate = {},
): AnyOf<T> | undefined => {
  const trimOptions = isFunction(options) ? { keep: options } : options

  // With the default options the predicate is isPresent alone, which saves a closure per call.
  const keep =
    trimOptions.keep || trimOptions.blank ? createTrimPredicate(trimOptions, isPresent) : isPresent

  let hasKept = false
  let hasDropped = false

  // biome-ignore lint/suspicious/noForIn: Plain object; avoids per-call Object.keys allocation.
  for (const key in object) {
    if (keep(object[key])) {
      hasKept = true
    } else {
      hasDropped = true
    }

    if (hasKept && hasDropped) {
      break
    }
  }

  if (!hasKept) {
    return
  }

  if (!hasDropped) {
    return object as AnyOf<T>
  }

  const result: Partial<T> = {}

  // biome-ignore lint/suspicious/noForIn: Plain object; avoids per-call Object.keys allocation.
  for (const key in object) {
    const value = object[key]

    if (keep(value)) {
      setKey(result, key, value)
    }
  }

  return result as AnyOf<T>
}

// A map only ever sees the keys that were put into it, so a lookup for a name that lives on the
// object prototype, `constructor` or `toString`, misses instead of resolving up the chain.
// Pure, so a bundler drops a top-level table built with it that nothing reads.
/* @__NO_SIDE_EFFECTS__ */
export const toMap = <V>(record: Record<string, V>): Map<string, V> => {
  return new Map(Object.entries(record))
}
