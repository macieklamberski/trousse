// True only for object types that are not arrays, functions, Date or null.
export type IsPlainObject<T> =
  T extends Array<unknown>
    ? false
    : T extends (...args: Array<unknown>) => unknown
      ? false
      : T extends Date
        ? false
        : T extends object
          ? T extends null
            ? false
            : true
          : false

// biome-ignore lint/plugin/useNullishType: This is Nullish.
export type Nullish<T> = T | null | undefined
