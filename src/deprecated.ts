import { addMissingScheme, fixMalformedScheme, resolveFeedScheme, upgradeScheme } from './urls.js'

/** @deprecated Use `fixMalformedScheme` instead. Removed in 5.0.0. */
export const fixMalformedProtocol = fixMalformedScheme

/** @deprecated Use `resolveFeedScheme` instead. Removed in 5.0.0. */
export const resolveFeedProtocol = resolveFeedScheme

/** @deprecated Use `addMissingScheme` instead. Removed in 5.0.0. */
export const addMissingProtocol = addMissingScheme

/** @deprecated Use `upgradeScheme` instead. Removed in 5.0.0. */
export const upgradeProtocol = upgradeScheme
