# SeatLock

[![CI](https://github.com/dhruv8222/seatlock/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/dhruv8222/seatlock/actions/workflows/ci.yml)

**An event and seating platform for universities.** Organizers publish events with a seat map, students and staff pick their exact seats live, pay, and get a QR ticket that volunteers scan at the door.

> Built as a student project. It is not an official product of any university, and is not affiliated with or endorsed by Bennett University or any other institution. University and school names are used only as sample data.

## The problem

Campus events with limited seats (convocations, guest lectures, fests, hackathons) are usually run through Google Forms, spreadsheets and a printed list at the door. That leads to:

- **Double bookings and overbooking**: two people "get" the same seat, or more people register than there are seats.
- **No live picture**: nobody can see which seats are left until someone updates a spreadsheet.
- **Slow, unreliable entry**: names are checked off by hand, and the same ticket can be used twice.
- **Wrong audience**: an event meant for one school or year is filled by people who can't attend.

SeatLock makes the seat map the single source of truth: a seat can only ever belong to one person, everyone sees changes instantly, and each ticket gets in exactly once.

## Screenshots

> _Placeholders: add images to `docs/screenshots/` and link them here._

| Phone | Laptop |
|---|---|
| `docs/screenshots/seat-map-phone.png` | `docs/screenshots/seat-map-laptop.png` |
| `docs/screenshots/ticket-phone.png` | `docs/screenshots/dashboard-laptop.png` |
| `docs/screenshots/check-in-phone.png` | `docs/screenshots/events-laptop.png` |

**Demo video:** _link coming soon_

## Key features

- **Live seat map**: tap a seat to hold it for 5 minutes. Everyone watching sees holds and bookings appear instantly.
- **Free events**: the most common case on campus. "Reserve seats" confirms the booking in one click, with no payment step and no call to Razorpay. Students can cancel a free booking before the event starts, and the seats go straight back on the live map.
- **Seat limit per person**: each event sets how many seats one person may hold or book (1 to 6, default 6; free events often use 1 or 2).
- **Checkout and payments**: Razorpay in test mode, or a built-in simulated provider for development and CI.
- **QR tickets**: a notched ticket with a QR code and a booking reference. It updates itself when it's scanned.
- **Camera check-in**: organizers and assigned volunteers scan tickets on their phone. A big green or red result says whether to let someone in.
- **Eligibility**: events can be open to everyone, students only or faculty and staff only, and limited to some schools or years. The server enforces it.
- **Several universities**: each university only ever sees its own events. Organizers publish on behalf of communities (clubs, societies, departments).
- **Organizer dashboard**: seats sold, held and available, revenue, refunds and check-in progress for each event, updating live.
- **Phone first**: bottom tabs on phones and a top nav on laptops. Tested at 360px wide. Keyboard friendly and respects reduced motion.

## Tech stack

| Part | Choice |
|---|---|
| Client | React 19, Vite, React Router, plain CSS with variables, lucide-react icons, Plus Jakarta Sans |
| Server | Node.js, Express 5, Socket.IO |
| Database | MongoDB Atlas with Mongoose (a replica set, for transactions) |
| Payments | Razorpay (test mode) through plain `fetch`, no SDK |
| QR | `qrcode` to draw tickets, `jsqr` to read the camera |
| Tests | Jest, Supertest, socket.io-client, mongodb-memory-server |
| CI | GitHub Actions |
| Containers | Docker (multi-stage image, non-root), Docker Compose with a MongoDB replica set for local use |

JavaScript only. In production one Express server serves the API, Socket.IO and the built React app from the same domain and port.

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

Controllers only read the request, call a service and send the response; all business logic is in `server/src/services`.

## Key engineering decisions

**Atomic seat holds, tested with 100 requests at once.** A hold is a single conditional update: "set this seat to held by me *only if* it is available, or its hold has expired". MongoDB applies it atomically, so when 100 users tap the same seat at the same moment, exactly one succeeds and 99 get `409`. `server/tests/seats.test.js` fires those 100 requests in parallel to prove it. No locks, no Redis.

**A seat limit per person, safe under parallel requests.** Each event has `maxSeatsPerUser` (default 6), so nobody can block a whole row. It counts the seats a person holds right now *plus* the seats they have booked, in one query, so reserving two free seats and then holding two more doesn't get around it. A seat moving from held to booked matches that query either way, so it can't slip between two counts. The count is checked before the hold and again after it (parallel requests could all pass the first check), and an extra hold is undone.

**Free bookings reuse the same confirmation step.** Paid and free bookings share one function that turns held seats into booked ones inside a transaction (`bookHeldSeats`). A free booking has no Payment at all and never reaches Razorpay, which refuses 0-amount orders anyway. Reserving twice, or twice at the same moment, gives one confirmation: the second transaction conflicts, is retried, and finds the booking already confirmed. Cancelling is one guarded update ("confirmed *and* not checked in"), so a cancel and a check-in at the same moment can't both win.

**Transactions, and checking `modifiedCount`.** Confirming a booking changes seats, the payment and the booking together, inside one MongoDB transaction. The seat update says "booked only if still held by this user and not expired". If `modifiedCount` is lower than the number of seats, one hold ran out, so the transaction throws and nothing is booked. The same pattern stops a payment being used twice.

**Idempotent payments and webhooks.** Each booking has exactly one Razorpay order, reused for every attempt. The browser's success callback and Razorpay's webhook can both arrive in any order and any number of times. `confirmPayment` gives the same result each time, and each webhook event id is stored once (a unique index), so repeats are ignored. Money that arrives after the holds expired is recorded and refunded automatically, with an idempotency key so a retry never refunds twice.

**Signature checks on the raw body.** The webhook route is mounted before `express.json()` and reads the raw bytes, because the HMAC must be computed on exactly what Razorpay sent. The checkout signature is verified too, and the real amount and status are fetched from Razorpay instead of trusting the browser. Comparisons use `crypto.timingSafeEqual`.

**Socket.IO only after commit.** Services broadcast seat changes only after the database change has committed, never inside a transaction callback (MongoDB may retry or roll those back). Messages carry a seat id and a status only, never who holds a seat. The organizer dashboard gets a content-free "something changed" message and refetches through an owner-only API.

**Atomic check-in.** A scan is one `findOneAndUpdate` on "this code, this event, confirmed, not yet checked in". If ten volunteers scan the same ticket at once, only one update matches, and the rest get "Already checked in at 7:42 PM".

**Multi-tenancy with a query tripwire.** Every event query goes through one gateway, `findEventFor(viewer, id, purpose)`, which always scopes by the viewer's university (another university's event is simply "not found"). As a safety net, a Mongoose plugin throws if any `Event` query forgets the university filter, so a mistake fails loudly in tests instead of leaking data.

**Eligibility decided on the server.** Who may register (role type, school, year, registration window) is checked on the server when holding and again at checkout. The client shows the same rules only as a hint.

**Dashboard numbers from aggregation pipelines.** Seats, sales, refunds and check-ins are computed by MongoDB (`$group`, `$lookup`) using indexes, instead of loading every booking into JavaScript. A `{ event, createdAt }` index on bookings keeps these to one event's bookings.

## Running locally

**Requirements:** Node.js 24 (see `.nvmrc`), a MongoDB Atlas cluster (free tier is fine; transactions need a replica set, which Atlas always is).

```bash
npm run build            # installs server and client, builds the client
cp server/.env.example server/.env   # then fill it in
npm --prefix server run migrate:universities   # creates the university, schools and default community
npm --prefix server run seed                   # creates the first organizer from SEED_ORGANIZER_*
npm run dev              # API on :4000 and the app on http://localhost:5173
```

| Script (from the root) | What it does |
|---|---|
| `npm run dev` | Starts the API (restarts on changes) and the Vite client together |
| `npm run build` | Installs both folders and builds the client |
| `npm start` | Starts the server (serves the built client when `NODE_ENV=production`) |
| `npm test` | Runs the server tests |

The per-folder scripts still work (`npm run dev` inside `server/` or `client/`).

## Run with Docker

The quickest way to run SeatLock: Docker starts the app and its own MongoDB (a single-node replica set, because transactions need one). Nothing else to install.

```bash
cp server/.env.example server/.env    # then fill it in (JWT_SECRET at least)
docker compose up -d --build          # build the image, start MongoDB and the app
docker compose run --rm app npm run migrate:universities   # once: university, schools, default community
docker compose run --rm app npm run seed                   # once: the first organizer (SEED_ORGANIZER_*)
```

Then open **http://localhost:4000**: the app, the API and Socket.IO all use that one port.

| Command | What it does |
|---|---|
| `docker compose ps` | Shows both services and whether they are healthy |
| `docker compose logs -f app` | Follows the server's log |
| `docker compose down` | Stops everything. Your data stays in the `mongo-data` volume |
| `docker compose down -v` | Stops everything **and deletes the database** |

Good to know:

- **Secrets stay out of the image.** `.env` files are excluded by `.dockerignore`. Compose reads `server/.env` when the container starts. In Docker the app always uses the bundled MongoDB: compose sets `MONGODB_URI`, `NODE_ENV=production` and `PORT=4000`, which win over the same names in `server/.env`.
- **Deploying the image elsewhere** (Render, Railway, a VM): build it from this folder and pass `MONGODB_URI` (for example your Atlas string), `JWT_SECRET` and the payment variables as environment variables when it starts. It listens on `PORT` (default 4000) and has a health check at `/api/health`.
- **Cookies need HTTPS outside localhost.** The image runs with `NODE_ENV=production`, so the login cookie is marked secure. Chrome and Firefox accept it on `http://localhost`. On any other address (such as your laptop's LAN IP) put HTTPS in front, or logins won't stick.
- **Seeing the data in Compass:** the database is reachable only inside Docker. To open it from your machine, add `ports: ["27017:27017"]` under `mongo` and connect to `mongodb://localhost:27017/?directConnection=true`.

### Environment variables

Set in `server/.env` (names only; never commit real values):

| Name | Purpose |
|---|---|
| `NODE_ENV` | `production` serves the React build and uses secure cookies |
| `PORT` | Port to listen on (default 4000) |
| `MONGODB_URI` | MongoDB Atlas connection string, including the database name |
| `JWT_SECRET` | Long random string for login tokens |
| `PAYMENT_PROVIDER` | `simulated` or `razorpay` |
| `RAZORPAY_KEY_ID` | Razorpay test key id |
| `RAZORPAY_KEY_SECRET` | Razorpay test key secret |
| `RAZORPAY_WEBHOOK_SECRET` | The secret set on the webhook in the Razorpay Dashboard |
| `SEED_ORGANIZER_NAME`, `SEED_ORGANIZER_EMAIL`, `SEED_ORGANIZER_PASSWORD` | Used only by `npm run seed` |
| `SEED_DEMO_PASSWORD` | Optional. Password for the two demo students made by `npm run seed:demo`. If it isn't set, each new demo account gets a random password, printed once |

### Scripts in `server/`

| Command | What it does | Safe to run again? |
|---|---|---|
| `npm run migrate:universities` | Creates the university, its schools and a default community, and moves older data into them. Maps or clears school codes that no longer exist. | Yes |
| `npm run seed` | Creates the first organizer (organizers can't sign up themselves). Also syncs the school list. | Yes |
| `npm run seed:demo` | Demo data for Bennett University in the current database: 3 communities, 7 published events (free and paid, some with eligibility limits) and 2 demo students. Needs the organizer from `npm run seed`, and prints what it created and the demo logins. Never runs automatically | Yes (adds only what's missing) |
| `npm run backfill:seats` | Creates seats for events made before seat maps existed, and records who booked each older booked seat (for the seat limit) | Yes |

The list of universities and schools lives in `server/src/config/universities.js`.

## Deploy to Azure

[`deploy/DEPLOY.md`](deploy/DEPLOY.md) is a step-by-step guide for one Ubuntu 24.04 VM (Standard_B2s, Azure for Students), all in one resource group:

- Docker runs only the app ([`docker-compose.prod.yml`](docker-compose.prod.yml)), bound to `127.0.0.1:4000`.
- Nginx is the only public entry ([`deploy/nginx/seatlock.conf`](deploy/nginx/seatlock.conf)), with WebSocket support for Socket.IO.
- HTTPS is free, from Let's Encrypt on the VM's Azure DNS name (`<label>.centralindia.cloudapp.azure.com`).
- MongoDB Atlas is the database.

Express trusts exactly one proxy hop (`trust proxy` 1), so behind Nginx it sees the visitor's IP and that they used HTTPS. Redeploy with [`deploy/update.sh`](deploy/update.sh). The guide covers auto-shutdown to save credit, and ends with a teardown checklist: delete the resource group, then clean up Atlas, GitHub and Razorpay.

## Payments

Free events (price 0) skip payment entirely: there is no Payment record and no Razorpay order. Paid events use **Razorpay test mode** only. No real money moves. With `PAYMENT_PROVIDER=razorpay` and test keys, Checkout accepts Razorpay's test cards and UPI ids. Add a webhook in the Razorpay Dashboard pointing to `https://<your-domain>/api/payments/webhook` with the events `payment.captured`, `order.paid` and `payment.failed`. With `PAYMENT_PROVIDER=simulated`, checkout shows "Pay (simulated)" and "Simulate failed payment" buttons instead, which is what tests and CI use.

## Tests and CI

```bash
npm test
```

The server tests start a temporary in-memory MongoDB replica set: they never touch Atlas, never use the network (Razorpay calls are faked), and need no secrets. They cover the 100-way seat race, holds and expiry, checkout and payment idempotency, free bookings (reserve, cancel and the per-event seat limit under parallel requests), webhooks and refunds, live Socket.IO messages, check-in races, tenancy and eligibility, the dashboard numbers and access rules, and profile validation.

GitHub Actions runs the server tests, the client build and a Docker image build on every push and pull request to `main`. The Docker job also starts the image next to a temporary MongoDB and checks that `/api/health` answers 200. Nothing is pushed anywhere.

## Known limitations

- **One server instance.** Socket.IO rooms, the hold-cleanup and refund timers, and the check-in rate limiter live in memory. Running two instances would need a Socket.IO adapter (for example Redis) and a single job runner.
- **Events with confirmed bookings can't be cancelled**, even free ones. There is no "cancel and tell everyone" flow yet (or refunds, for paid events).
- **Paid bookings can't be cancelled by the user.** Only free bookings can, before the event starts and before check-in. Cancelling a paid one would need a refund flow.
- **No waitlist.** When a free event is full, a seat freed by a cancellation goes to whoever taps it first.
- **QR codes are bearer tokens.** Anyone with a screenshot of a ticket can use it. Only the first scan gets in, but there's no photo or ID check.
- **Organizers are created by a script.** There is no admin screen to promote users or manage universities.
- **No email.** Tickets live in the app only.
- **My events numbers are not live.** The single event dashboard updates live; the list refreshes on page load.
- **Refund amounts** on the dashboard use the booking price. In the rare case where a different amount was paid, the amount actually refunded is the amount paid.
- **Holds are released every 15 seconds.** An expired hold already counts as available everywhere, but the seat document is only reset on the next cleanup run.

## Future improvements

- Cancel an event with automatic refunds for every ticket, and let users cancel paid bookings with a refund.
- A waitlist for full free events, offering a cancelled seat to the next person.
- Email or WhatsApp tickets and reminders.
- Seat sections with different prices, and accessible-seating flags.
- An admin area for universities, communities and organizer roles.
- CSV export of attendees and check-ins.
- Horizontal scaling: Socket.IO Redis adapter, a job queue, and a shared rate limiter.
- Offline check-in for venues with poor signal.
