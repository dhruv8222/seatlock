// Where to go after logging in: the ?next= path, but only a path on this
// site. "//evil.com" or "https://..." would send people to another site.
export function nextPath(search) {
  const next = new URLSearchParams(search).get('next');
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/';
  return next;
}
