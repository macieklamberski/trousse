import { isAnyOf } from './matching.js'
import { foldUri } from './urls.js'

// A registered relation name equals its IANA IRI form (RFC 4287 §4.2.7.2) and compares
// case-insensitively (RFC 8288 §2.1.1). A rel holding several words, as HTML allows, is one value
// here: match its words with anyWordMatchesAnyOf.
export const isRelation = (rel: string, name: string): boolean => {
  if (isAnyOf(rel, name)) {
    return true
  }

  // Only a rel naming the IANA path can fold to the IRI, so any other rel skips the parse.
  // biome-ignore lint/plugin/useCaseFoldedAffix: Runs on every link, and includesAnyOf costs 5x more here.
  if (!rel.toLowerCase().includes('iana.org/assignments/relation/')) {
    return false
  }

  return foldUri(rel) === foldUri(`http://www.iana.org/assignments/relation/${name}`)
}
