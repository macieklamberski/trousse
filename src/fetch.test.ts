import { afterAll, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { createFetchFn, followRedirects, getKeptUrl } from './fetch.js'
import type {
  FetchFnResponse,
  RedirectedResponse,
  RequestFn,
  RequestFnInit,
} from './types/fetch.js'

describe('getKeptUrl', () => {
  it('should return the requested url with its fragment when nothing redirected', () => {
    const value: RedirectedResponse = { url: 'https://example.com/icons.svg', redirects: [] }
    const expected = 'https://example.com/icons.svg#light'

    expect(getKeptUrl('https://example.com/icons.svg#light', value)).toBe(expected)
  })

  it('should return the requested spelling when the response url keeps the fragment', () => {
    const value: RedirectedResponse = { url: 'https://example.com/a%20b#light', redirects: [] }
    const expected = 'https://example.com/a b#light'

    expect(getKeptUrl('https://example.com/a b#light', value)).toBe(expected)
  })

  const permanentStatuses = [301, 308]

  it.each(permanentStatuses)('should return the final url after %d', (status) => {
    const value: RedirectedResponse = {
      url: 'https://example.com/new',
      redirects: [{ url: 'https://example.com/old', status }],
    }
    const expected = 'https://example.com/new'

    expect(getKeptUrl('https://example.com/old', value)).toBe(expected)
  })

  const temporaryStatuses = [302, 303, 307]

  it.each(temporaryStatuses)('should return the requested url after %d', (status) => {
    const value: RedirectedResponse = {
      url: 'https://cdn.example.net/feed',
      redirects: [{ url: 'https://example.com/feed', status }],
    }
    const expected = 'https://example.com/feed'

    expect(getKeptUrl('https://example.com/feed', value)).toBe(expected)
  })

  it('should return the url a permanent redirect led to before a temporary one', () => {
    const value: RedirectedResponse = {
      url: 'https://cdn.example.net/feed',
      redirects: [
        { url: 'http://example.com/feed', status: 301 },
        { url: 'https://example.com/feed', status: 302 },
      ],
    }
    const expected = 'https://example.com/feed'

    expect(getKeptUrl('http://example.com/feed', value)).toBe(expected)
  })

  it('should return the url before a temporary redirect that a permanent one follows', () => {
    const value: RedirectedResponse = {
      url: 'https://cdn.example.net/new',
      redirects: [
        { url: 'https://example.com/feed', status: 302 },
        { url: 'https://cdn.example.net/old', status: 301 },
      ],
    }
    const expected = 'https://example.com/feed'

    expect(getKeptUrl('https://example.com/feed', value)).toBe(expected)
  })

  it('should return the requested url with its fragment when the response has no list', () => {
    const value: RedirectedResponse = { url: 'https://example.com/icons.svg' }
    const expected = 'https://example.com/icons.svg#light'

    expect(getKeptUrl('https://example.com/icons.svg#light', value)).toBe(expected)
  })

  it('should return the final url when it differs and the list is empty', () => {
    const value: RedirectedResponse = { url: 'https://example.com/feed.xml', redirects: [] }
    const expected = 'https://example.com/feed.xml'

    expect(getKeptUrl('https://example.com/feed', value)).toBe(expected)
  })

  it('should give the requested fragment to the final url after a permanent redirect', () => {
    const value: RedirectedResponse = {
      url: 'https://example.com/new/icons.svg',
      redirects: [{ url: 'https://example.com/icons.svg', status: 301 }],
    }
    const expected = 'https://example.com/new/icons.svg#dark'

    expect(getKeptUrl('https://example.com/icons.svg#dark', value)).toBe(expected)
  })

  it('should keep the fragment the final url has of its own', () => {
    const value: RedirectedResponse = {
      url: 'https://example.com/new/icons.svg#night',
      redirects: [{ url: 'https://example.com/icons.svg', status: 301 }],
    }
    const expected = 'https://example.com/new/icons.svg#night'

    expect(getKeptUrl('https://example.com/icons.svg#dark', value)).toBe(expected)
  })

  it('should keep the empty fragment the final url has of its own', () => {
    const value: RedirectedResponse = {
      url: 'https://example.com/new/icons.svg#',
      redirects: [{ url: 'https://example.com/icons.svg', status: 301 }],
    }
    const expected = 'https://example.com/new/icons.svg#'

    expect(getKeptUrl('https://example.com/icons.svg#dark', value)).toBe(expected)
  })

  it('should give the requested fragment to the url before a temporary redirect', () => {
    const value: RedirectedResponse = {
      url: 'https://cdn.example.net/icons.svg',
      redirects: [
        { url: 'http://example.com/icons.svg', status: 301 },
        { url: 'https://example.com/icons.svg', status: 302 },
      ],
    }
    const expected = 'https://example.com/icons.svg#dark'

    expect(getKeptUrl('http://example.com/icons.svg#dark', value)).toBe(expected)
  })

  it('should give the requested fragment to another final url without a list', () => {
    const value: RedirectedResponse = { url: 'https://cdn.example.net/icons.svg' }
    const expected = 'https://cdn.example.net/icons.svg#dark'

    expect(getKeptUrl('https://example.com/icons.svg#dark', value)).toBe(expected)
  })

  it('should return a blank final url as it is', () => {
    const value: RedirectedResponse = { url: '' }

    expect(getKeptUrl('https://example.com/icons.svg#dark', value)).toBe('')
  })

  it('should return the final url when the requested one does not parse', () => {
    const value: RedirectedResponse = { url: 'https://example.com/feed', redirects: [] }
    const expected = 'https://example.com/feed'

    expect(getKeptUrl('/feed', value)).toBe(expected)
  })

  it('should return the final url when the response lists no redirects', () => {
    const value: RedirectedResponse = { url: 'https://cdn.example.net/feed' }
    const expected = 'https://cdn.example.net/feed'

    expect(getKeptUrl('https://example.com/feed', value)).toBe(expected)
  })
})

describe('followRedirects', () => {
  const createRedirect = (status: number, location: string): Response => {
    return new Response('Moved', { status, headers: { location } })
  }

  it('should return the last answer unread with the redirects that led to it', async () => {
    const answer = new Response('<rss></rss>', { status: 404 })
    const answers = [createRedirect(301, '/blog'), createRedirect(302, '/blog/feed'), answer]
    const requestFn: RequestFn = async () => answers.shift() as Response
    const { response, redirects } = await followRedirects('https://example.com/feed', requestFn)
    const expected = [
      { url: 'https://example.com/feed', status: 301 },
      { url: 'https://example.com/blog', status: 302 },
    ]

    expect(response).toBe(answer)
    expect(response.bodyUsed).toBe(false)
    expect(redirects).toEqual(expected)
  })

  it('should hand each request its url, method, headers and body', async () => {
    const requests: Array<[string, RequestFnInit]> = []
    const requestFn: RequestFn = (url, init) => {
      requests.push([url, { ...init, headers: new Headers(init.headers) }])

      return Promise.resolve(requests.length === 1 ? createRedirect(303, '/done') : new Response())
    }
    const expected: Array<[string, RequestFnInit]> = [
      [
        'https://example.com/form',
        {
          method: 'POST',
          headers: new Headers({ 'content-type': 'text/plain', 'x-id': '1' }),
          body: 'name=Anna',
          redirect: 'manual',
        },
      ],
      [
        'https://example.com/done',
        { method: 'GET', headers: new Headers({ 'x-id': '1' }), redirect: 'manual' },
      ],
    ]

    await followRedirects('https://example.com/form', requestFn, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain', 'X-Id': '1' },
      body: 'name=Anna',
    })

    expect(requests).toEqual(expected)
  })

  it('should not send a header set for one request with the next one', async () => {
    const keys: Array<string | null> = []
    const requestFn: RequestFn = (url, init) => {
      if (url === 'https://example.com/feed') {
        init.headers.set('x-api-key', 'secret')
      }

      keys.push(init.headers.get('x-api-key'))

      return Promise.resolve(
        keys.length === 1 ? createRedirect(302, 'https://example.org/feed') : new Response(),
      )
    }

    await followRedirects('https://example.com/feed', requestFn)

    expect(keys).toEqual(['secret', null])
  })

  it('should send a GET when the caller gives no options', async () => {
    const methods: Array<string> = []
    const requestFn: RequestFn = (_url, init) => {
      methods.push(init.method)

      return Promise.resolve(new Response())
    }

    await followRedirects('https://example.com/feed', requestFn)

    expect(methods).toEqual(['GET'])
  })

  it('should stop with the error of a request that refuses the url', () => {
    const refusal = new Error('Private address')
    const requestFn: RequestFn = (url) => {
      if (url === 'http://192.0.2.1/admin') {
        return Promise.reject(refusal)
      }

      return Promise.resolve(createRedirect(302, 'http://192.0.2.1/admin'))
    }
    const throwing = () => followRedirects('https://example.com/feed', requestFn)

    expect(throwing()).rejects.toBe(refusal)
  })
})

describe('createFetchFn', () => {
  type MockResponse = Pick<Response, 'body' | 'headers' | 'url' | 'status' | 'type' | 'text'>
  type FetchMock = (url: string, options?: RequestInit) => Response

  const fetchFn = createFetchFn({ accept: 'text/html' })
  const fetchSpy = spyOn(globalThis, 'fetch')

  const createMockResponse = (partial: Partial<MockResponse>): Response => {
    const response: MockResponse = {
      body: partial.body ?? null,
      headers: partial.headers ?? new Headers(),
      url: partial.url ?? '',
      status: partial.status ?? 200,
      type: partial.type ?? 'basic',
      text: partial.text ?? (async () => ''),
    }

    // @ts-expect-error: This is for testing purposes.
    return response
  }

  const mockFetch = (implementation: FetchMock): void => {
    // @ts-expect-error: This is for testing purposes.
    fetchSpy.mockImplementation(implementation)
  }

  const mockRedirect = (status: number, location: string): Array<RequestInit | undefined> => {
    const capturedOptions: Array<RequestInit | undefined> = []

    mockFetch((url, options) => {
      capturedOptions.push(options && { ...options, headers: new Headers(options.headers) })

      if (capturedOptions.length === 1) {
        return createMockResponse({ url, status, headers: new Headers({ location }) })
      }

      // Node reports the URL of a response without its fragment.
      return createMockResponse({ url: url.split('#')[0] })
    })

    return capturedOptions
  }

  beforeEach(() => fetchSpy.mockReset())
  afterAll(() => fetchSpy.mockRestore())

  it('should send a GET with the default accept header and return the answer', async () => {
    const headers = new Headers({ 'content-type': 'text/html' })
    mockFetch((url) => createMockResponse({ url, headers, text: async () => '<html></html>' }))
    const value = 'https://example.com/feed'
    const expected: FetchFnResponse = {
      headers,
      body: '<html></html>',
      url: value,
      status: 200,
      redirects: [],
    }
    const expectedOptions: RequestInit = {
      method: 'GET',
      headers: new Headers({ accept: 'text/html' }),
      redirect: 'manual',
    }

    expect(await fetchFn(value)).toEqual(expected)
    expect(fetchSpy).toHaveBeenCalledWith(value, expectedOptions)
  })

  it('should send the method, headers and body of the caller', async () => {
    const capturedOptions = mockRedirect(200, '/unused')

    await fetchFn('https://example.com/api', {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: '{"key":"value"}',
    })

    const expected: RequestInit = {
      method: 'POST',
      headers: new Headers({ accept: 'application/json' }),
      body: '{"key":"value"}',
      redirect: 'manual',
    }

    expect(capturedOptions).toEqual([expected])
  })

  it('should send no signal without a timeout', async () => {
    const capturedOptions = mockRedirect(200, '/unused')

    await fetchFn('https://example.com/feed')

    expect(capturedOptions[0]?.signal).toBeUndefined()
  })

  it('should give up when the body takes longer than the timeout', () => {
    mockFetch((url, options) => {
      const text = () => {
        return new Promise<string>((_resolve, reject) => {
          options?.signal?.addEventListener('abort', () => reject(options.signal?.reason))
        })
      }

      return createMockResponse({ url, text })
    })
    const limitedFetchFn = createFetchFn({ accept: 'text/html', timeout: 1 })
    const throwing = () => limitedFetchFn('https://example.com/feed')

    expect(throwing()).rejects.toThrow('timed out')
  })

  it('should share one timeout between a redirect and its target', async () => {
    const capturedOptions = mockRedirect(302, 'https://example.com/feed.xml')
    const limitedFetchFn = createFetchFn({ accept: 'text/html', timeout: 30_000 })

    await limitedFetchFn('https://example.com/feed')

    expect(capturedOptions[0]?.signal).toBeInstanceOf(AbortSignal)
    expect(capturedOptions[1]?.signal).toBe(capturedOptions[0]?.signal)
  })

  it('should leave the headers of the caller as they are', async () => {
    mockRedirect(301, 'https://example.org/feed')
    const headers = new Headers({ authorization: 'Bearer token' })

    await fetchFn('https://example.com/feed', { headers })

    expect(headers.get('authorization')).toBe('Bearer token')
  })

  it('should list each redirect and resolve a relative location', async () => {
    const answers: Record<string, Partial<MockResponse>> = {
      'http://example.com/rss': {
        status: 301,
        headers: new Headers({ location: 'https://example.com/rss' }),
      },
      'https://example.com/rss': { status: 302, headers: new Headers({ location: '/feed.xml' }) },
    }
    mockFetch((url) => createMockResponse({ url, ...answers[url] }))
    const value = 'http://example.com/rss'
    const expected = [
      { url: 'http://example.com/rss', status: 301 },
      { url: 'https://example.com/rss', status: 302 },
    ]
    const { url, redirects } = await fetchFn(value)

    expect(url).toBe('https://example.com/feed.xml')
    expect(redirects).toEqual(expected)
  })

  it('should carry the requested fragment through a redirect', async () => {
    mockRedirect(301, '/new/icons.svg')
    const value = 'https://example.com/icons.svg#dark'
    const expected = 'https://example.com/new/icons.svg#dark'
    const { url } = await fetchFn(value)

    expect(url).toBe(expected)
  })

  it('should keep the fragment a location has of its own', async () => {
    mockRedirect(301, '/new/icons.svg#night')
    const value = 'https://example.com/icons.svg#dark'
    const expected = 'https://example.com/new/icons.svg#night'
    const { url } = await fetchFn(value)

    expect(url).toBe(expected)
  })

  it('should return the url of the response when fetch follows redirects anyway', async () => {
    mockFetch(() => createMockResponse({ url: 'https://example.com/new/icons.svg' }))
    const value = 'https://example.com/icons.svg#dark'
    const expected = 'https://example.com/new/icons.svg#dark'
    const { url } = await fetchFn(value)

    expect(url).toBe(expected)
  })

  it('should return a redirect status without a location as the answer', async () => {
    const value = 'https://example.com/feed'
    mockFetch((url) => createMockResponse({ url, status: 302 }))
    const expected: FetchFnResponse = {
      headers: new Headers(),
      body: '',
      url: value,
      status: 302,
      redirects: [],
    }

    expect(await fetchFn(value)).toEqual(expected)
  })

  it('should repeat the request without a list when a browser hides the redirect', async () => {
    mockFetch((url, options) => {
      return options?.redirect === 'manual'
        ? createMockResponse({ url, status: 0, type: 'opaqueredirect' })
        : createMockResponse({
            url: 'https://example.com/feed.xml',
            text: async () => '<rss></rss>',
          })
    })
    const value = 'http://example.com/rss'
    const result = await fetchFn(value)
    const expected: FetchFnResponse = {
      headers: new Headers(),
      body: '<rss></rss>',
      url: 'https://example.com/feed.xml',
      status: 200,
    }

    expect(result).toEqual(expected)
    expect(Object.keys(result)).not.toContain('redirects')
  })

  const postToGetStatuses = [301, 302, 303]

  it.each(postToGetStatuses)(
    'should switch POST to GET without its body after %d',
    async (status) => {
      const capturedOptions = mockRedirect(status, 'https://example.com/result')

      await fetchFn('https://example.com/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: '{"key":"value"}',
      })

      const expected: RequestInit = {
        method: 'GET',
        headers: new Headers({ accept: 'application/json' }),
        redirect: 'manual',
      }

      expect(capturedOptions[1]).toEqual(expected)
    },
  )

  it('should switch a lowercase post to GET as fetch does', async () => {
    const capturedOptions = mockRedirect(301, 'https://example.com/result')

    await fetchFn('https://example.com/api', { method: 'post', body: 'a=1' })

    const expected: RequestInit = {
      method: 'GET',
      headers: expect.any(Headers),
      redirect: 'manual',
    }

    expect(capturedOptions[1]).toEqual(expected)
  })

  it('should switch PUT to GET through 303', async () => {
    const capturedOptions = mockRedirect(303, 'https://example.com/result')

    await fetchFn('https://example.com/api', { method: 'PUT', body: 'a=1' })

    const expected: RequestInit = {
      method: 'GET',
      headers: expect.any(Headers),
      redirect: 'manual',
    }

    expect(capturedOptions[1]).toEqual(expected)
  })

  it('should keep PUT and its body through 301', async () => {
    const capturedOptions = mockRedirect(301, 'https://example.com/api/v2')

    await fetchFn('https://example.com/api', { method: 'PUT', body: 'a=1' })

    const expected: RequestInit = {
      method: 'PUT',
      headers: expect.any(Headers),
      body: 'a=1',
      redirect: 'manual',
    }

    expect(capturedOptions[1]).toEqual(expected)
  })

  it('should drop every header about the body when POST switches to GET', async () => {
    const capturedOptions = mockRedirect(303, 'https://example.com/result')

    await fetchFn('https://example.com/api', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Encoding': 'gzip',
        'Content-Language': 'en',
        'Content-Length': '3',
        'Content-Location': '/api',
        'Content-Type': 'text/plain',
      },
      body: 'a=1',
    })

    const headers = Object.fromEntries(new Headers(capturedOptions[1]?.headers))
    const expected = { accept: 'application/json' }

    expect(headers).toEqual(expected)
  })

  it('should keep the headers of a GET through 303', async () => {
    const capturedOptions = mockRedirect(303, 'https://example.com/result')

    await fetchFn('https://example.com/feed', {
      headers: { 'Content-Type': 'text/plain' },
    })

    const headers = Object.fromEntries(new Headers(capturedOptions[1]?.headers))
    const expected = {
      accept: 'text/html',
      'content-type': 'text/plain',
    }

    expect(headers).toEqual(expected)
  })

  it('should follow a redirect whose body cannot be cancelled', async () => {
    const body = new ReadableStream({
      cancel: () => {
        throw new Error('Broken body')
      },
    })
    mockFetch((url) => {
      if (url !== 'https://example.com/feed') {
        return createMockResponse({ url })
      }

      const headers = new Headers({ location: 'https://example.com/feed.xml' })

      return createMockResponse({ url, status: 301, headers, body })
    })
    const value = 'https://example.com/feed'
    const expected = 'https://example.com/feed.xml'
    const { url } = await fetchFn(value)

    expect(url).toBe(expected)
  })

  it('should cancel the body of a redirect', async () => {
    let isCancelled = false
    const body = new ReadableStream({
      cancel: () => {
        isCancelled = true
      },
    })
    mockFetch((url) => {
      if (url !== 'https://example.com/feed') {
        return createMockResponse({ url })
      }

      const headers = new Headers({ location: 'https://example.com/feed.xml' })

      return createMockResponse({ url, status: 301, headers, body })
    })

    await fetchFn('https://example.com/feed')

    expect(isCancelled).toBe(true)
  })

  it('should not follow a status that is no redirect', async () => {
    mockRedirect(300, 'https://example.com/feed.xml')
    const value = 'https://example.com/feed'
    const { url } = await fetchFn(value)

    expect(url).toBe(value)
  })

  it('should repeat a request a browser hides with everything the caller gave', async () => {
    const capturedOptions: Array<RequestInit | undefined> = []
    mockFetch((url, options) => {
      capturedOptions.push(options)

      return options?.redirect === 'manual'
        ? createMockResponse({ url, status: 0, type: 'opaqueredirect' })
        : createMockResponse({ url })
    })
    const limitedFetchFn = createFetchFn({ accept: 'text/html', timeout: 30_000 })

    await limitedFetchFn('https://example.com/api', {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: 'a=1',
    })

    const expected: RequestInit = {
      method: 'POST',
      headers: new Headers({ accept: 'application/json' }),
      body: 'a=1',
      signal: capturedOptions[0]?.signal,
    }

    expect(capturedOptions[1]).toEqual(expected)
  })

  const headMethods = ['HEAD', 'head']

  it.each(headMethods)('should keep %s through 303', async (method) => {
    const capturedOptions = mockRedirect(303, 'https://example.com/result')

    await fetchFn('https://example.com/feed', { method })

    expect(capturedOptions[1]?.method).toBe(method)
  })

  const keptMethodStatuses = [307, 308]

  it.each(keptMethodStatuses)('should keep POST and its body through %d', async (status) => {
    const capturedOptions = mockRedirect(status, 'https://example.com/api/v2')

    await fetchFn('https://example.com/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"key":"value"}',
    })

    const expected: RequestInit = {
      method: 'POST',
      headers: new Headers({ accept: 'text/html', 'content-type': 'application/json' }),
      body: '{"key":"value"}',
      redirect: 'manual',
    }

    expect(capturedOptions[1]).toEqual(expected)
  })

  it('should drop credentials when a redirect changes origin', async () => {
    const capturedOptions = mockRedirect(301, 'https://example.org/feed')

    await fetchFn('https://example.com/feed', {
      headers: {
        Accept: 'application/rss+xml',
        Authorization: 'Bearer token',
        Cookie: 'session=1',
        'Proxy-Authorization': 'Basic cHJveHk6c2VjcmV0',
      },
    })

    const headers = Object.fromEntries(new Headers(capturedOptions[1]?.headers))
    const expected = { accept: 'application/rss+xml' }

    expect(headers).toEqual(expected)
  })

  it('should keep credentials when a redirect stays on the same origin', async () => {
    const capturedOptions = mockRedirect(301, 'https://example.com/rss')

    await fetchFn('https://example.com/feed', {
      headers: { Authorization: 'Bearer token' },
    })

    const headers = Object.fromEntries(new Headers(capturedOptions[1]?.headers))
    const expected = {
      accept: 'text/html',
      authorization: 'Bearer token',
    }

    expect(headers).toEqual(expected)
  })

  const refusedLocations = [
    'data:application/rss+xml,<rss></rss>',
    'file:///etc/passwd',
    'http://[',
  ]

  it.each(refusedLocations)('should throw for a redirect to %s', async (location) => {
    mockRedirect(302, location)
    const throwing = () => fetchFn('https://example.com/feed')
    const expected = 'Redirect to a non-HTTP URL from https://example.com/feed'

    await expect(throwing()).rejects.toThrow(expected)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('should throw after 20 redirects', async () => {
    mockFetch((url) => {
      return createMockResponse({
        url,
        status: 302,
        headers: new Headers({ location: `${url}x` }),
      })
    })
    const throwing = () => fetchFn('https://example.com/feed')
    const expected = 'Too many redirects from https://example.com/feed'

    await expect(throwing()).rejects.toThrow(expected)
    expect(fetchSpy).toHaveBeenCalledTimes(21)
  })
})
