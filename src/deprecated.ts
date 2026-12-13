import { trimArray } from './arrays.js'
import { isLocale, isRegion } from './locales.js'
import { isLooseMatch } from './matching.js'
import type { LocaleOptions } from './types.js'
import { addMissingScheme, fixMalformedScheme, resolveFeedScheme, upgradeScheme } from './urls.js'

/** @deprecated Use `trimArray` instead. Removed in 5.0.0. */
export const omitEmpty = trimArray

/** @deprecated Use `isLocale` instead. Removed in 5.0.0. */
export const isLocaleSegment = isLocale

/** @deprecated Use `isRegion` instead. Removed in 5.0.0. */
export const isRegionSegment = isRegion

/** @deprecated Use `isLooseMatch` instead. Removed in 5.0.0. */
export const isSameText = isLooseMatch

/** @deprecated Use `LocaleOptions` instead. Removed in 5.0.0. */
export type LocaleSegmentOptions = LocaleOptions

/** @deprecated Use `fixMalformedScheme` instead. Removed in 5.0.0. */
export const fixMalformedProtocol = fixMalformedScheme

/** @deprecated Use `resolveFeedScheme` instead. Removed in 5.0.0. */
export const resolveFeedProtocol = resolveFeedScheme

/** @deprecated Use `addMissingScheme` instead. Removed in 5.0.0. */
export const addMissingProtocol = addMissingScheme

/** @deprecated Use `upgradeScheme` instead. Removed in 5.0.0. */
export const upgradeProtocol = upgradeScheme
