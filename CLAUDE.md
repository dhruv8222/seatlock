# SeatLock
Live seat booking for college events. Organizers create events, users
book seats, volunteers check in QR tickets.

Stack: React (Vite), Node, Express, MongoDB Atlas/Mongoose, JavaScript only.
In production, Express serves the React build from the same domain.

## Stages
1. Auth, roles, event create/edit/delete
2. Seat map, 5-minute hold, auto-release, concurrency test
3. Booking with simulated payment, then deploy
4. Socket.IO live seat updates
5. Razorpay test mode with idempotent webhook
6. QR tickets and camera check-in
7. Organizer dashboard, UI polish, README

## Server structure
```
server/
  src/
    config/env.js   # loads server/.env
    db/db.js        # MongoDB connection
    controllers/    # handle request and response only
    services/       # business logic, added from stage 2
    realtime/       # Socket.IO setup and broadcasts, added in stage 4
    middlewares/
    models/
    routes/
    app.js          # builds the Express app
  scripts/
  tests/
  server.js         # connects to the DB, starts listening
```
- From stage 2, business logic goes in src/services. Controllers only
  read the request, call a service and send the response.
- From stage 4, services broadcast seat changes only after the database
  change commits, never inside a transaction callback. Messages carry
  seat id and status only, never who holds a seat.

## Notes for stage 5 (Razorpay)
- Keep one Razorpay order per booking (Payment.orderId). One order can
  have several payment attempts, so a failed attempt does not need a
  new order.
- Replace the simulated POST /api/bookings/:id/pay route (marked TODO).
  The webhook calls bookingService.confirmPayment, which is idempotent.
- A payment can arrive after the holds expired: record it and refund it.

## Stage 7C (done)
The three gaps left by 7B are closed: tickets get the event's cover,
category and status; GET /api/events/mine has sales numbers (plus
GET /api/events/:id/dashboard); PATCH /api/me edits name, school and year.

## Rules
- Build only the stage I ask for, then stop.
- No Redis, TypeScript or extra libraries without asking. Docker is
  approved for local setup and deployment.
- Keep code simple enough for me to explain in an interview.
- Never run git commit or git push. Suggest a commit message instead.
- Never print or ask for secrets. I fill in .env myself.
- After each stage: run the tests, list the 5 files to read in order,
  then ask me 3 interview questions one at a time and correct me.i'm n