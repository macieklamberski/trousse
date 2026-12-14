import { isAnyOf } from './matching.js'

// A registered relation name equals its IANA IRI form (RFC 4287 §4.2.7.2) and compares
// case-insensitively (RFC 8288 §2.1.1). A rel holding several words, as HTML allows, is one value
// here: match its words with anyWordMatchesAnyOf.
export const isRelation = (rel: string, name: string): boolean => {
  return isAnyOf(rel, name) || rel === `http://www.iana.org/assignments/relation/${name}`
}
