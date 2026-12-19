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

## Rules
- Build only the stage I ask for, then stop.
- No Redis, Docker, TypeScript or extra libraries without asking.
- Keep code simple enough for me to explain in an interview.
- Never run git commit or git push. Suggest a commit message instead.
- Never print or ask for secrets. I fill in .env myself.
- After each stage: run the tests, list the 5 files to read in order,
  then ask me 3 interview questions one at a time and correct me.i'm n