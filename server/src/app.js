const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const cookieParser = require('cookie-parser');
const authRoutes = require('./routes/authRoutes');
const eventRoutes = require('./routes/eventRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const seatRoutes = require('./routes/seatRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const checkInRoutes = require('./routes/checkInRoutes');
const universityRoutes = require('./routes/universityRoutes');
const communityRoutes = require('./routes/communityRoutes');
const userRoutes = require('./routes/userRoutes');
const { notFound, errorHandler } = require('./middlewares/errorHandler');
const { isProduction } = require('./config/env');

const app = express();

// In production, Nginx sits in front of the app and passes on the visitor's
// IP (X-Forwarded-For) and whether they used HTTPS (X-Forwarded-Proto).
// Trust exactly one hop: Nginx. Safe because port 4000 is only reachable
// from the server itself, so nobody can skip Nginx and fake these headers.
app.set('trust proxy', 1);

// For Docker's HEALTHCHECK and hosting platforms. No login, no query: it only
// reports whether we are connected to MongoDB (readyState 1 = connected).
app.get('/api/health', (req, res) => {
  const up = mongoose.connection.readyState === 1;
  res.status(up ? 200 : 503).json({ ok: up, db: up ? 'up' : 'down' });
});

// Before express.json(): the webhook needs the raw body to check its signature.
app.use('/api/payments', paymentRoutes);

app.use(express.json());
app.use(cookieParser());

app.use('/api/auth', authRoutes);
app.use('/api/me', userRoutes);
app.use('/api/universities', universityRoutes);
app.use('/api/communities', communityRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/events/:eventId/seats', seatRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/check-in', checkInRoutes);

// In production, Express also serves the built React app (npm run build in
// /client), so the site, the API and Socket.IO all use one domain and port.
if (isProduction) {
  const dist = path.join(__dirname, '../../client/dist');
  app.use(express.static(dist));
  // Any other page that isn't /api is a React route: send index.html.
  app.get(/^(?!\/api(\/|$)).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// These go last. Express 5 also sends errors from async handlers here,
// so controllers don't need try/catch.
app.use(notFound);
app.use(errorHandler);

module.exports = app;
