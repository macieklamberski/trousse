// One redirect answer: the URL that was requested and the status it came back with.
export type Redirect = {
  url: string
  status: number
}

export type RedirectedResponse = {
  url: string // Final URL after redirects
  redirects?: ReadonlyArray<Redirect>
}

export type FetchWithRedirectsOptions = {
  method?: string
  headers?: ConstructorParameters<typeof Headers>[0]
  body?: string
  signal?: AbortSignal
  // Both can hold {{url}}, the URL the fetch started from.
  messages: {
    tooManyRedirects: string
    redirectToNonHttpUrl: string
  }
}

export type FetchWithRedirectsResult = {
  response: Response
  url: string // Final URL with its fragment, which the response itself can lack
  redirects?: Array<Redirect> // Missing after a redirect in a browser, which hides its status
}
