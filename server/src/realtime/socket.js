const { Server } = require('socket.io');
const cookieParser = require('cookie-parser');
const { findUserFromCookie, viewerFor } = require('../middlewares/auth');
const { findEventFor } = require('../services/eventAccess');
const { setIo, roomFor } = require('./broadcast');

// Attaches Socket.IO to the same HTTP server (and port) as Express.
// The browser connects to the same origin, so no CORS setup is needed.
function initSocket(httpServer) {
  const io = new Server(httpServer);

  // Same login cookie as the API. Visitors who are not logged in may watch
  // the university they chose: io({ auth: { university: 'BU' } }).
  io.engine.use(cookieParser());
  io.use(async (socket, next) => {
    try {
      const user = await findUserFromCookie(socket.request);
      socket.data.userId = user ? String(user._id) : null;
      socket.data.viewer = await viewerFor(user, socket.handshake.auth?.university);
      next();
    } catch (err) {
      next(err);
    }
  });

  io.on('connection', (socket) => {
    socket.on('seats:join', async (data, reply = () => {}) => {
      const eventId = data?.eventId;
      if (typeof eventId !== 'string') return reply({ ok: false, message: 'Event not found' });
      try {
        // The same check as the API: another university's event or someone
        // else's draft is "not found".
        await findEventFor(socket.data.viewer, eventId, 'view');
      } catch (err) {
        return reply({ ok: false, message: err.status === 404 ? 'Event not found' : 'Could not join this event' });
      }
      // One event room at a time: leave any other one first.
      for (const room of socket.rooms) {
        if (room.startsWith('event:')) socket.leave(room);
      }
      socket.join(roomFor(eventId));
      reply({ ok: true });
    });

    socket.on('seats:leave', (data) => {
      if (typeof data?.eventId === 'string') socket.leave(roomFor(data.eventId));
    });
  });

  setIo(io);
  return io;
}

module.exports = { initSocket };
