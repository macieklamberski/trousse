// biome-ignore lint/plugin/useMaybePromiseType: This is MaybePromise.
export type MaybePromise<T> = T | Promise<T>
