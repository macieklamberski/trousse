// One redirect answer: the URL that was requested and the status it came back with.
export type FetchFnRedirect = {
  url: string
  status: number
}

export type FetchFnOptions = {
  method?: string
  headers?: ConstructorParameters<typeof Headers>[0]
  body?: string
}

export type FetchFnResponse = {
  headers: Headers
  body: string
  url: string // Final URL after redirects, with its fragment
  status: number
  redirects?: Array<FetchFnRedirect> // Missing after a redirect in a browser, which hides its status
}

export type FetchFn = (url: string, options?: FetchFnOptions) => Promise<FetchFnResponse>

export type CreateFetchFnOptions = {
  accept: string // Accept header of a request that sets none
  timeout?: number // Milliseconds a call can take, its redirects and body included (default: none)
}

export type RedirectedResponse = {
  url: string // Final URL after redirects
  redirects?: ReadonlyArray<FetchFnRedirect>
}

// Makes one request and follows no redirect. It may throw to refuse a URL.
export type RequestFn = (url: string, init: RequestFnInit) => Promise<Response>

export type RequestFnInit = {
  method: string
  headers: Headers
  body?: string
  redirect: 'manual'
}

export type FollowedResponse = {
  response: Response // The last answer, its body unread
  url: string // Final URL after redirects, with its fragment
  redirects: Array<FetchFnRedirect>
}
