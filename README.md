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

Packages that read urls take the same four hooks, typed by trousse, so one function fits all of them. Every url passes them in this order:

- `RepairUrlFn`, `(url, base?) => string`: repairs the raw string before any parse. `repairUrl` is the default.
- `ResolveUrlFn`, `(url, base?) => string | undefined`: joins the repaired url to the base and refuses anything but http(s). `resolveUrl` is the default.
- `MatchUrlFn`, `(url) => string`: turns the resolved url into the form only compared, never written out.
- `CleanUrlFn`, `(url) => string`: turns the resolved url into the form written to the output.
