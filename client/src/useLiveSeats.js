import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { getChosenUniversity } from './universityChoice.js';

const RETRY_MS = 5000;

// Opens a Socket.IO connection while a seat map is on screen and joins that
// event's room. Returns 'connecting', 'live' or 'reconnecting'.
//
// handlers: { onJoined, onUpdate, onReset, onDeleted, onActivity? }
// onActivity (optional): a check-in, checkout or refund happened. Only the
// organizer dashboard uses it; it carries no details, just "refetch".
// onJoined runs after every (re)connect, so the page can refetch the map:
// the database is the source of truth, and we may have missed messages.
export function useLiveSeats(eventId, userId, handlers) {
  const [status, setStatus] = useState('connecting');
  // Always call the latest handlers without reconnecting on every render.
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    // Same origin, so the browser sends the login cookie by itself.
    // A new socket when the user logs in or out, so the cookie is read again.
    // Visitors also say which university they chose (ignored when logged in).
    const socket = io({ auth: { university: getChosenUniversity()?.shortCode } });
    let retryTimer;

    // Socket.IO reconnects by itself after a network drop. If the server
    // refused us (socket.active is false), try again ourselves.
    function retryIfStopped() {
      setStatus('reconnecting');
      if (!socket.active) retryTimer = setTimeout(() => socket.connect(), RETRY_MS);
    }

    socket.on('connect', async () => {
      try {
        // Join first, then refetch, so no change can fall in the gap.
        const reply = await socket.timeout(RETRY_MS).emitWithAck('seats:join', { eventId });
        if (!reply.ok) return setStatus('reconnecting');
        setStatus('live');
        handlersRef.current.onJoined();
      } catch {
        setStatus('reconnecting');
      }
    });
    socket.on('disconnect', retryIfStopped);
    socket.on('connect_error', retryIfStopped);

    socket.on('seats:update', (data) => handlersRef.current.onUpdate(data.seats));
    socket.on('seats:reset', () => handlersRef.current.onReset());
    socket.on('event:deleted', () => handlersRef.current.onDeleted());
    socket.on('event:activity', () => handlersRef.current.onActivity?.());

    // Leaving the page closes the socket, which also leaves the room.
    // Listeners go first, so our own disconnect doesn't schedule a retry.
    return () => {
      clearTimeout(retryTimer);
      socket.off();
      socket.disconnect();
    };
  }, [eventId, userId]);

  return status;
}
