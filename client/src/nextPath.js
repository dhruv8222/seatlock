// Where to go after logging in: the ?next= path, but only a path on this
// site. "//evil.com" or "https://..." would send people to another site.
// Never back to /login or /register either: a logged-in user has nothing to
// do there, and "next=/login" used to leave the login page stuck on
// "Logging in..." (it navigated to the page it was already on).
const AUTH_PAGES = ['/login', '/register'];

export function nextPath(search) {
  const next = new URLSearchParams(search).get('next');
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/';
  const path = next.split(/[?#]/)[0].replace(/\/+$/, '').toLowerCase();
  if (AUTH_PAGES.includes(path)) return '/';
  return next;
}

// The navbar's "Log in" link: come back to this page afterwards. On the
// login or sign-up page itself, keep the ?next= it already has instead.
export function loginLink(pathname, search) {
  if (AUTH_PAGES.includes(pathname)) return `/login${search}`;
  return `/login?next=${encodeURIComponent(pathname)}`;
}
