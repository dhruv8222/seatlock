const { Server } = require('socket.io');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');
const Event = require('../models/Event');
const { findUserFromCookie } = require('../middlewares/auth');
const { setIo, roomFor } = require('./broadcast');

// Attaches Socket.IO to the same HTTP server (and port) as Express.
// The browser connects to the same origin, so no CORS setup is needed.
function initSocket(httpServer) {
  const io = new Server(httpServer);

  // Same login cookie as the API. Visitors who are not logged in may watch.
  io.engine.use(cookieParser());
  io.use(async (socket, next) => {
    try {
      const user = await findUserFromCookie(socket.request);
      socket.data.userId = user ? String(user._id) : null;
      next();
    } catch (err) {
      next(err);
    }
  });

  io.on('connection', (socket) => {
    socket.on('seats:join', async (data, reply = () => {}) => {
      const eventId = data?.eventId;
      if (typeof eventId !== 'string' || !mongoose.isValidObjectId(eventId)) {
        return reply({ ok: false, message: 'Event not found' });
      }
      try {
        if (!(await Event.exists({ _id: eventId }))) {
          return reply({ ok: false, message: 'Event not found' });
        }
      } catch {
        return reply({ ok: false, message: 'Could not join this event' });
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
