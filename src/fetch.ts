import { parseLocation } from './headers.js'
import { isPresent } from './is.js'
import { t } from './locales.js'
import locales from './locales.json' with { type: 'json' }
import { isAnyOf } from './matching.js'
import type {
  CreateFetchFnOptions,
  FetchFn,
  FetchFnOptions,
  FetchFnRedirect,
  FollowedResponse,
  RedirectedResponse,
  RequestFn,
  RequestFnInit,
} from './types/fetch.js'
import { getOrigin, parseUrl } from './urls.js'

const permanentRedirectStatuses = [301, 308]
const redirectStatuses = [301, 302, 303, 307, 308]
const postToGetStatuses = [301, 302]
const safeMethods = ['GET', 'HEAD']
const maxRedirects = 20
const requestBodyHeaders = [
  'content-encoding',
  'content-language',
  'content-length',
  'content-location',
  'content-type',
]
const credentialHeaders = ['authorization', 'cookie', 'proxy-authorization']

// The URL with the fragment of the one it came from, unless it has its own.
// See: https://www.rfc-editor.org/rfc/rfc9110#section-10.2.2.
const inheritFragment = (url: string, sourceUrl: string): string => {
  if (!url || url.includes('#')) {
    return url
  }

  return `${url}${parseUrl(sourceUrl)?.hash ?? ''}`
}

// The URL to keep after a request: the one before the first temporary redirect, since a client goes
// on using the URL it asked for, and the new one after permanent redirects.
// See: https://www.rfc-editor.org/rfc/rfc9110#section-15.4.
export const getKeptUrl = (requestUrl: string, response: RedirectedResponse): string => {
  const { url, redirects } = response
  const requestedUrl = parseUrl(requestUrl)
  const responseUrl = parseUrl(url)

  // A chain that ends on the requested URL keeps that URL. Most runtimes report the URL of a
  // response without the fragment the request had.
  if (requestedUrl && responseUrl) {
    requestedUrl.hash = ''
    responseUrl.hash = ''

    if (requestedUrl.href === responseUrl.href) {
      return requestUrl
    }
  }

  const temporaryRedirect = redirects?.find((redirect) => {
    return !permanentRedirectStatuses.includes(redirect.status)
  })

  return inheritFragment(temporaryRedirect?.url ?? url, requestUrl)
}

// Fetch hides the status of every redirect it follows, so they are followed here, by the same rules.
// `requestFn` makes one request, and the last answer comes back unread.
// See: https://fetch.spec.whatwg.org/#http-redirect-fetch.
export const followRedirects = async (
  url: string,
  requestFn: RequestFn,
  options?: FetchFnOptions,
): Promise<FollowedResponse> => {
  const headers = new Headers(options?.headers)
  const redirects: Array<FetchFnRedirect> = []
  let requestUrl = url
  let method = options?.method ?? 'GET'
  let body = options?.body

  while (true) {
    // A copy, so a header `requestFn` sets for one site never reaches the next.
    const init: RequestFnInit = { method, headers: new Headers(headers), body, redirect: 'manual' }
    const response = await requestFn(requestUrl, init)
    const location = response.headers.get('location')

    // An empty Location is no redirect.
    if (!redirectStatuses.includes(response.status) || !location) {
      return { response, url: inheritFragment(response.url, requestUrl), redirects }
    }

    // Bun rejects the cancel of a broken body, which says nothing about the redirect itself.
    try {
      await response.body?.cancel()
    } catch {}

    if (redirects.length === maxRedirects) {
      throw new TypeError(t(locales.errors.tooManyRedirects, { url }))
    }

    redirects.push({ url: requestUrl, status: response.status })
    // A redirect is followed only to another http or https URL, never to data: or file:.
    const locationUrl = parseLocation(location, requestUrl)

    if (!locationUrl) {
      throw new TypeError(t(locales.errors.redirectToNonHttpUrl, { url }))
    }

    // Credentials for one origin never reach another.
    if (locationUrl.origin !== getOrigin(requestUrl)) {
      for (const name of credentialHeaders) {
        headers.delete(name)
      }
    }

    requestUrl = inheritFragment(locationUrl.href, requestUrl)

    const isPostToGet = isAnyOf(method, 'POST') && postToGetStatuses.includes(response.status)

    if ((response.status === 303 && !isAnyOf(method, safeMethods)) || isPostToGet) {
      method = 'GET'
      body = undefined

      for (const name of requestBodyHeaders) {
        headers.delete(name)
      }
    }
  }
}

export const createFetchFn = (fetchFnOptions: CreateFetchFnOptions): FetchFn => {
  const { accept, timeout } = fetchFnOptions

  return async (url, options) => {
    const signal = isPresent(timeout) ? AbortSignal.timeout(timeout) : undefined
    const headers = new Headers(options?.headers)

    if (!headers.has('accept')) {
      headers.set('accept', accept)
    }

    const requestOptions = { method: options?.method ?? 'GET', headers, body: options?.body }
    const requestFn: RequestFn = (requestUrl, init) => fetch(requestUrl, { ...init, signal })
    const followed = await followRedirects(url, requestFn, requestOptions)
    const { response } = followed

    // A browser hides a manual redirect behind an opaque response without a status or Location,
    // so the request is repeated with fetch following redirects.
    if (response.type === 'opaqueredirect') {
      const repeated = await fetch(url, { ...requestOptions, signal })

      return {
        headers: repeated.headers,
        body: await repeated.text(),
        url: inheritFragment(repeated.url, url),
        status: repeated.status,
      }
    }

    return {
      headers: response.headers,
      body: await response.text(),
      url: followed.url,
      status: response.status,
      redirects: followed.redirects,
    }
  }
}
