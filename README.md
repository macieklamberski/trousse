# trousse

[![codecov](https://codecov.io/gh/macieklamberski/trousse/branch/main/graph/badge.svg)](https://codecov.io/gh/macieklamberski/trousse)
[![npm version](https://img.shields.io/npm/v/trousse.svg)](https://www.npmjs.com/package/trousse)
[![license](https://img.shields.io/npm/l/trousse.svg)](https://github.com/macieklamberski/trousse/blob/main/LICENSE)

Personal toolbox of shared TypeScript utilities used across my projects: type guards, coercions, matching, URL, array, object and locale interpolation helpers.

## Installation

```bash
npm add trousse
```

In published packages, prefer adding it as a dev dependency and bundling it at build time so it adds no runtime dependency.

## URL hooks

The feed packages take the same four URL hooks. `composeUrlHooks` runs them in one order with one throw rule, so every package reads a URL the same way:

```ts
import { composeUrlHooks } from 'trousse'

const { readUrl, createReader, matchUrl, cleanUrl } = composeUrlHooks({
  repairUrlFn, // Default: repairUrl
  resolveUrlFn, // Default: resolveUrl
  matchUrlFn, // Default: none, the URL as it arrived
  cleanUrlFn, // Default: none, the URL as it arrived
  onThrow: (error, { hook, url }) => {}, // Default: silent
  emptyAnswer: 'use', // Or 'keepInput', for an empty string from repair, match or clean
})

readUrl('feed.xml', 'https://example.com/blog/') // https://example.com/blog/feed.xml
```

- `readUrl` repairs the URL once, resolves it against the base, then keeps it only when it is http or https.
- `createReader(baseUrl)` returns a reader for one document. It answers `undefined` for a missing URL and carries `baseUrl`.
- `resolveRepaired` resolves a URL that was already repaired.
- `matchUrl` and `cleanUrl` only call the caller's hook. They add no steps of their own.
- A hook that throws counts as answering its input, and `onThrow` gets the error. A throwing `resolveUrlFn` hands the repaired URL to the http(s) check, so an absolute URL survives and a relative one is dropped.
- A hook answering with a promise gets no wait. An async `resolveUrlFn` drops the URL, the other hooks keep their input. A rejection still reaches `onThrow`.

### Conformance cases

`urlHookCases` lists the cases every package's URL reading must pass. Run each through the package's own entry with the case's hooks:

```ts
import { urlHookCases } from 'trousse'

it.each(urlHookCases)('should read $name', ({ hooks, url, baseUrl, expected }) => {
  expect(readThroughPackage(url, { ...hooks, baseUrl })).toBe(expected)
})
```
