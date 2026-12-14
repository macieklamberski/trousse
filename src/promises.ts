import { isThenable } from './is.js'

export const ignoreSettlement = (value: PromiseLike<unknown>): void => {
  void Promise.resolve(value).catch(() => {})
}

// Calls a callback whose failure has nowhere to go, such as an onError reporter: a throw is
// swallowed, and so is the rejection of a callback typed as sync that returns a promise.
export const callQuietly = <TArgs extends Array<unknown>>(
  callback: ((...args: TArgs) => unknown) | undefined,
  ...args: TArgs
): void => {
  if (!callback) {
    return
  }

  try {
    const result = callback(...args)

    if (isThenable(result)) {
      ignoreSettlement(result)
    }
  } catch {}
}
