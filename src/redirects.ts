import { parseLocation } from './headers.js'
import { t } from './locales.js'
import { isAnyOf } from './matching.js'
import type {
  FetchWithRedirectsOptions,
  FetchWithRedirectsResult,
  Redirect,
  RedirectedResponse,
} from './types/redirects.js'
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

  // Most runtimes report the URL of a response without the fragment the request had.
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
// An empty Location is no redirect. The body of the response is left unread.
// See: https://fetch.spec.whatwg.org/#http-redirect-fetch.
export const fetchWithRedirects = async (
  url: string,
  options: FetchWithRedirectsOptions,
): Promise<FetchWithRedirectsResult> => {
  const { signal, messages } = options
  const headers = new Headers(options.headers)
  const redirects: Array<Redirect> = []
  let requestUrl = url
  let method = options.method ?? 'GET'
  let body = options.body

  while (true) {
    const response = await fetch(requestUrl, { method, headers, body, signal, redirect: 'manual' })

    // A browser hides a manual redirect behind an opaque response without a status or Location,
    // so the request is repeated with fetch following redirects.
    if (response.type === 'opaqueredirect') {
      const followedResponse = await fetch(requestUrl, { method, headers, body, signal })

      return {
        response: followedResponse,
        url: inheritFragment(followedResponse.url, requestUrl),
      }
    }

    const location = response.headers.get('location')

    if (!redirectStatuses.includes(response.status) || !location) {
      return { response, url: inheritFragment(response.url, requestUrl), redirects }
    }

    // Bun rejects the cancel of a broken body, which says nothing about the redirect itself.
    try {
      await response.body?.cancel()
    } catch {}

    if (redirects.length === maxRedirects) {
      throw new TypeError(t(messages.tooManyRedirects, { url }))
    }

    redirects.push({ url: requestUrl, status: response.status })
    // A redirect is followed only to another http or https URL, never to data: or file:.
    const locationUrl = parseLocation(location, requestUrl)

    if (!locationUrl) {
      throw new TypeError(t(messages.redirectToNonHttpUrl, { url }))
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
