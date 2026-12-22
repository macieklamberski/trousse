import { decodeHTMLStrict } from 'entities'
import { stripBlankEdges } from './blank.js'

export const escapedAmpersandRegex = /&(?:amp;)*(?:#|%23)(?:0*38|[xX]0*26);|&(?:amp;)+/g

// No page escapes its markup ten times over. Strict decoding keeps `?id=1&copy=2` as it is.
export const decodeReferences = (url: string): string => {
  let decodedUrl = url

  for (let pass = 0; pass < 10 && decodedUrl.includes('&'); pass++) {
    const nextUrl = decodeHTMLStrict(decodedUrl).replace(escapedAmpersandRegex, '&')

    if (nextUrl === decodedUrl) {
      break
    }

    decodedUrl = nextUrl
  }

  return stripBlankEdges(decodedUrl)
}
