const app = require('../src/app');

// In production Nginx is the one hop in front of the app (see deploy/).
// Nginx connects over plain HTTP from the Docker network and adds headers
// saying who the visitor is and whether they used HTTPS.
function requestFromNginx(headers) {
  const req = Object.create(app.request); // a bare Express request object
  req.app = app;
  req.headers = headers;
  req.socket = { remoteAddress: '172.18.0.1', encrypted: false };
  req.connection = req.socket;
  return req;
}

test('trusts exactly one proxy hop: Nginx', () => {
  const trust = app.get('trust proxy fn');
  expect(trust('172.18.0.1', 0)).toBe(true); // the hop right before us: Nginx
  expect(trust('203.0.113.9', 1)).toBe(false); // anything further: not trusted
});

test('behind Nginx, Express sees HTTPS and the visitor IP', () => {
  const req = requestFromNginx({
    'x-forwarded-proto': 'https',
    'x-forwarded-for': '203.0.113.9',
  });
  expect(req.protocol).toBe('https');
  expect(req.secure).toBe(true);
  expect(req.ip).toBe('203.0.113.9');
});

test('a visitor cannot fake an IP by sending their own X-Forwarded-For', () => {
  // Nginx appends the real address, so the header becomes "fake, real".
  // Only the last entry (added by Nginx, the trusted hop) counts.
  const req = requestFromNginx({ 'x-forwarded-for': '1.1.1.1, 203.0.113.9' });
  expect(req.ip).toBe('203.0.113.9');
});
