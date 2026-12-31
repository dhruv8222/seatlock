// Run with: npm test (in client/). Uses Node's built-in test runner.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loginLink, nextPath } from './nextPath.js';

test('without ?next, login goes home', () => {
  assert.equal(nextPath(''), '/');
  assert.equal(nextPath('?other=1'), '/');
  assert.equal(nextPath('?next='), '/');
});

test('with ?next, login goes back to that page (with its query)', () => {
  assert.equal(nextPath('?next=%2Fbookings'), '/bookings');
  assert.equal(nextPath('?next=%2Fevents%2Fabc123'), '/events/abc123');
  assert.equal(nextPath('?next=' + encodeURIComponent('/events?category=music')), '/events?category=music');
});

test('never back to the login or sign-up page (the "Logging in..." bug)', () => {
  for (const next of ['/login', '/login/', '/LOGIN', '/login?next=%2Flogin', '/register', '/register#top']) {
    assert.equal(nextPath('?next=' + encodeURIComponent(next)), '/', next);
  }
  // Pages that only start with the same letters are fine.
  assert.equal(nextPath('?next=%2Flogins-help'), '/logins-help');
});

test('never to another site', () => {
  for (const next of ['//evil.com', '/\\evil.com', 'https://evil.com', 'evil.com', 'javascript:alert(1)']) {
    assert.equal(nextPath('?next=' + encodeURIComponent(next)), '/', next);
  }
});

test('the navbar "Log in" link comes back to the current page', () => {
  assert.equal(loginLink('/', ''), '/login?next=%2F');
  assert.equal(loginLink('/events/abc123', ''), '/login?next=%2Fevents%2Fabc123');
});

test('on the login or sign-up page, the navbar link keeps the existing ?next', () => {
  assert.equal(loginLink('/login', ''), '/login');
  assert.equal(loginLink('/login', '?next=%2Fbookings'), '/login?next=%2Fbookings');
  assert.equal(loginLink('/register', '?next=%2Fbookings'), '/login?next=%2Fbookings');
});
