# SeatLock

[![CI](https://github.com/dhruv8222/seatlock/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/dhruv8222/seatlock/actions/workflows/ci.yml)

Live seat booking for university events. Campus events with limited seats are usually run on Google Forms and a printed list, which leads to double bookings, no live view of what's left, and tickets used twice. In SeatLock, organizers publish an event with a seat map, students pick exact seats live and pay (or reserve free), and volunteers scan QR tickets at the door.

## Key features

- **Live seat map:** tap a seat to hold it for 5 minutes, and everyone watching sees the change instantly.
- **Free and paid events:** free events reserve in one click; paid events use Razorpay in test mode.
- **Per-person seat limit** (1 to 6 per event).
- **QR tickets and camera check-in:** each ticket gets in exactly once.
- **Eligibility rules:** an event can be limited to students or staff, and to certain schools or years.
- **Several universities:** each university sees only its own events.
- **Organizer dashboard:** seats sold, held and available, revenue, refunds and check-ins, updating live.
- **Phone first:** works at 360px wide.

## Tech stack

- **Client:** React 19, Vite, React Router, plain CSS
- **Server:** Node.js 24, Express 5, Socket.IO
- **Database:** MongoDB Atlas with Mongoose (a replica set, so transactions work)
- **Payments:** Razorpay test mode, called with plain `fetch` (no SDK)
- **Tests and CI:** Jest, Supertest, mongodb-memory-server, `node --test`, GitHub Actions
- **Deploy:** Docker, Nginx, Let's Encrypt, Azure VM

JavaScript only. In production, one Express server serves the API, Socket.IO and the React build on one port.

## Key engineering decisions

- **Atomic holds:** a hold is a single conditional update ("held by me only if available or expired"). A test fires 100 holds at the same seat in parallel: exactly 1 succeeds and 99 get `409`. No locks, no Redis.
- **Transactions:** a booking moves seats, payment and booking together in one MongoDB transaction. If `modifiedCount` shows a hold has expired, the whole booking is rolled back.
- **Idempotent payments and webhooks:** there's one Razorpay order per booking, and webhook signatures are checked on the raw body. Each webhook event id is stored once, and `confirmPayment` gives the same result however often and in whatever order it's called. Money that arrives after the holds expired is refunded automatically.
- **Socket.IO only after commit:** seat changes are broadcast only after the database commits, never inside a transaction. Messages carry the seat id and status only, never who holds the seat.
- **Multi-tenancy tripwire:** every event query is scoped to the viewer's university. A Mongoose plugin throws if any `Event` query forgets that filter.
- **Server-side eligibility:** who may book is checked on the server, both when holding seats and at checkout. The client only shows the rules as a hint.
- **Atomic check-in:** each scan is one `findOneAndUpdate` on "confirmed and not checked in", so if ten volunteers scan the same ticket, only one scan lets the person in.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[React app]
    RZP[Razorpay Checkout]
    CAM[Camera + jsQR]
  end

  subgraph Server["Node.js server (one port)"]
    STATIC[Static React build]
    API[Express REST API<br/>routes → controllers → services]
    WS[Socket.IO<br/>one room per event]
    JOBS[Timers: release expired holds,<br/>retry refunds]
  end

  DB[(MongoDB Atlas<br/>replica set)]
  RAZ[Razorpay API]

  UI -- "HTTPS + cookie" --> API
  UI <-- "seat updates" --> WS
  UI --> STATIC
  CAM --> UI
  UI --> RZP
  RZP -- "payment result" --> UI
  API -- "orders, payments, refunds" --> RAZ
  RAZ -- "webhook (raw body + HMAC)" --> API
  API --> DB
  JOBS --> DB
  API -- "after commit" --> WS
  JOBS -- "after commit" --> WS
```

Controllers only read the request, call a service and send the response. All business logic is in `server/src/services`.

## Run locally

You need Node.js 24 and a MongoDB Atlas cluster (the free tier works).

```bash
npm run build                                   # install both folders, build the client
cp server/.env.example server/.env              # then fill it in
npm --prefix server run migrate:universities    # university, schools, default community
npm --prefix server run seed                    # first organizer (from SEED_ORGANIZER_*)
npm --prefix server run seed:demo               # optional: demo events and 2 demo students
npm run dev                                     # API on :4000, app on http://localhost:5173
```

You can also run it with Docker, which brings its own MongoDB:

```bash
docker compose up -d --build
docker compose run --rm app npm run migrate:universities
docker compose run --rm app npm run seed
```

Then open http://localhost:4000. The example `.env` uses `PAYMENT_PROVIDER=simulated`, so nothing calls Razorpay until you switch it. To deploy, follow [`deploy/DEPLOY.md`](deploy/DEPLOY.md) (Azure VM, Nginx and HTTPS).

## Tests and CI

```bash
npm test                    # server tests
npm --prefix client test    # client tests
```

The server tests run against an in-memory MongoDB replica set. They never touch Atlas or the network, and need no secrets. They cover:

- the 100-way seat race and the seat limit under parallel requests
- payment and webhook idempotency, and refunds
- live Socket.IO messages
- check-in races
- tenancy and eligibility

On every push and pull request to `main`, GitHub Actions runs the server tests, the client tests and build, and a Docker build with a `/api/health` check.

## Limitations

- **One server instance only.** Socket.IO rooms, the background timers and the check-in rate limiter live in memory. Scaling out would need a Socket.IO adapter and a single job runner.
- **Limited cancellation.** Paid bookings, and events that have bookings, can't be cancelled yet, because there's no refund flow for them.
- **No waitlist and no email.** Tickets live in the app only.
- **QR codes are bearer tokens.** Only the first scan gets in, but there's no ID check.
- **Organizers are created by a script.** There's no admin screen.

## Disclaimer

This is a student project. It is not an official product of any university and is not affiliated with or endorsed by Bennett University or any other institution. University and school names are used only as sample data.
