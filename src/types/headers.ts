export type CacheControl = {
  maxAge?: number
  sharedMaxAge?: number
  isNoStore: boolean
  isNoCache: boolean
  isPrivate: boolean
}

export type HeaderLink = {
  target: string // As written, so it can be relative
  rel?: string // Can hold several words
  type?: string
}
