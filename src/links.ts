import { includesAnyOf, isAnyOf } from './matching.js'
import { foldUri } from './urls.js'

// Keyed by name, which callers pass from a short fixed list, so the map stays small.
const foldedIriByName = new Map<string, string>()

const getFoldedIri = (name: string): string => {
  let folded = foldedIriByName.get(name)

  if (folded === undefined) {
    folded = foldUri(`http://www.iana.org/assignments/relation/${name}`)
    foldedIriByName.set(name, folded)
  }

  return folded
}

// A registered relation name equals its IANA IRI form (RFC 4287 §4.2.7.2) and compares
// case-insensitively (RFC 8288 §2.1.1). A rel holding several words, as HTML allows, is one value
// here: match its words with anyWordMatchesAnyOf.
export const isRelation = (rel: string, name: string): boolean => {
  if (isAnyOf(rel, name)) {
    return true
  }

  // Only a rel naming the IANA path can fold to the IRI, so any other rel skips the parse.
  if (!includesAnyOf(rel, 'iana.org/assignments/relation/')) {
    return false
  }

  return foldUri(rel) === getFoldedIri(name)
}
