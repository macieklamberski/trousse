// Feed pseudo-schemes, replaced as in `feed://host` or unwrapped as in `feed:https://host`.
// `feed:` is provisional in the IANA registry, the others are unregistered.
// See: https://www.iana.org/assignments/uri-schemes/prov/feed.
export const feedSchemes = [
  'feed:',
  'rss:',
  'podcast:',
  'podcasts:',
  'pcast:',
  'itpc:',
  'itms:',
  'itms-pcast:',
  'itms-pcasts:',
  'itms-podcast:',
  'itms-podcasts:',
]
