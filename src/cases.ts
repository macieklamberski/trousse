import type { UrlHookCase } from './types.js'

const baseUrl = 'https://example.org/blog/'

const throwingHook = (): never => {
  // biome-ignore lint/plugin: A case's error reaches no user, only the hook's onThrow.
  throw new Error('The url hook failed')
}

// The url hook contract every feed package keeps, as cases a package runs through its own entry,
// so a package that composes the hooks differently fails its own suite.
export const urlHookCases: Array<UrlHookCase> = [
  {
    name: 'repairs a missing scheme colon before resolving',
    hooks: {},
    url: 'http//example.com/feed.xml',
    baseUrl,
    expected: 'http://example.com/feed.xml',
  },
  {
    name: 'resolves a relative link against the base',
    hooks: {},
    url: 'feed.xml',
    baseUrl,
    expected: 'https://example.org/blog/feed.xml',
  },
  {
    name: 'resolves a protocol-relative link over https',
    hooks: {},
    url: '//cdn.example.com/a.png',
    baseUrl,
    expected: 'https://cdn.example.com/a.png',
  },
  {
    name: 'drops a link of another scheme',
    hooks: {},
    url: 'mailto:editor@example.com',
    baseUrl,
    expected: undefined,
  },
  {
    name: 'drops an empty link',
    hooks: {},
    url: '',
    baseUrl,
    expected: undefined,
  },
  {
    name: 'drops a blank link',
    hooks: {},
    url: '  ',
    baseUrl,
    expected: undefined,
  },
  {
    name: 'repairs a link once',
    hooks: {},
    url: 'https://example.com/a?q=&amp;lt;b',
    baseUrl,
    expected: 'https://example.com/a?q=&lt;b',
  },
  {
    name: 'resolves the input of a throwing repairUrlFn',
    hooks: { repairUrlFn: throwingHook },
    url: 'https://example.com/a?b=1&amp;c=2',
    baseUrl,
    expected: 'https://example.com/a?b=1&amp;c=2',
  },
  {
    name: 'keeps an absolute url a throwing resolveUrlFn was handed',
    hooks: { resolveUrlFn: throwingHook },
    url: 'https://example.com/feed.xml',
    baseUrl,
    expected: 'https://example.com/feed.xml',
  },
  {
    name: 'drops a relative url a throwing resolveUrlFn was handed',
    hooks: { resolveUrlFn: throwingHook },
    url: '/feed.xml',
    baseUrl,
    expected: undefined,
  },
  {
    name: 'drops a resolveUrlFn answer of another scheme',
    hooks: { resolveUrlFn: () => 'javascript:alert(1)' },
    url: '/feed.xml',
    baseUrl,
    expected: undefined,
  },
]
