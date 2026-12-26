const path = require('path');
const express = require('express');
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
