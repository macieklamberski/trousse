import type { IsPlainObject, Nullish } from './is.js'

// All fields optional, but at least one of them present and non-nullable.
export type AnyOf<T> = Partial<{ [Key in keyof T]-?: NonNullable<T[Key]> }> &
  { [Key in keyof T]-?: Pick<{ [InnerKey in keyof T]-?: NonNullable<T[InnerKey]> }, Key> }[keyof T]

// Strips the named keys at every level, recursing through arrays and plain objects while leaving
// other values (Date, functions, primitives) untouched.
export type DeepOmit<T, Keys extends string> =
  T extends Array<infer Item>
    ? Array<DeepOmit<Item, Keys>>
    : IsPlainObject<T> extends true
      ? Pick<{ [Key in keyof T]: DeepOmit<T[Key], Keys> }, Exclude<keyof T, Keys>>
      : T

export type PartialNullish<T> = { [Key in keyof T]?: Nullish<T[Key]> }

export type TrimPredicate = (value: unknown) => boolean

export type TrimOptions = {
  keep?: TrimPredicate // Keeps a value when it returns true, after null and undefined are dropped
  blank?: boolean // Also drops a string that is empty or only whitespace
}
