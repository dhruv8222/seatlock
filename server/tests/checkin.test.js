const request = require('supertest');
const app = require('../src/app');
const Booking = require('../src/models/Booking');
const Seat = require('../src/models/Seat');
const User = require('../src/models/User');
const Volunteer = require('../src/models/Volunteer');
const { generateTicketCode } = require('../src/utils/ticketCode');
const checkInService = require('../src/services/checkInService');
const { loginAs, eventData, holdSeats } = require('./helpers');

let organizer;
let attendee;
let eventId;
let seats;

beforeEach(async () => {
  organizer = await loginAs('organizer');
  attendee = await loginAs('user', 'asha@test.com');
  eventId = await createEvent(organizer);
  seats = await Seat.find({ event: eventId }).sort({ number: 1 });
});

async function createEvent(owner, overrides = {}) {
  const res = await owner.agent
    .post('/api/events')
    .send(eventData({ rows: 1, seatsPerRow: 8, ...overrides }))
    .expect(201);
  return res.body.event._id;
}

// Hold, check out and pay (simulated). Returns the booking as its owner sees it.
async function confirmedBooking(owner, onEvent, list) {
  await holdSeats(owner.agent, onEvent, list);
  const checkout = await owner.agent
    .post('/api/bookings/checkout')
    .send({ eventId: onEvent, seatIds: list.map((seat) => String(seat._id)) })
    .expect(201);
  const paid = await owner.agent
    .post(`/api/bookings/${checkout.body.booking.id}/pay`)
    .send({ outcome: 'success' })
    .expect(200);
  return paid.body.booking;
}

async function addVolunteer(email, onEvent = eventId) {
  const res = await organizer.agent.post(`/api/events/${onEvent}/volunteers`).send({ email }).expect(201);
  return res.body.volunteer;
}

const checkIn = (agent, ticketCode, onEvent = eventId) =>
  agent.post(`/api/events/${onEvent}/check-in`).send({ ticketCode });

// ---- Tickets ----

describe('ticket code', () => {
  test('is set when the booking confirms: random, 20 characters, never the booking id', async () => {
    const booking = await confirmedBooking(attendee, eventId, [seats[0]]);
    const other = await confirmedBooking(attendee, eventId, [seats[1]]);

    expect(booking.ticketCode).toMatch(/^[A-HJ-NP-Z2-9]{20}$/);
    expect(booking.ticketCode).not.toContain(booking.id);
    expect(other.ticketCode).not.toBe(booking.ticketCode);
    expect((await Booking.findById(booking.id)).ticketCode).toBe(booking.ticketCode);
  });

  test('a pending booking has no code', async () => {
    await holdSeats(attendee.agent, eventId, [seats[0]]);
    const res = await attendee.agent
      .post('/api/bookings/checkout')
      .send({ eventId, seatIds: [String(seats[0]._id)] })
      .expect(201);
    expect(res.body.booking.ticketCode).toBeUndefined();
    expect((await Booking.findById(res.body.booking.id)).ticketCode).toBeUndefined();
  });

  test('only the owner can view their ticket', async () => {
    const booking = await confirmedBooking(attendee, eventId, [seats[0]]);
    const stranger = await loginAs('user', 'stranger@test.com');

    const own = await attendee.agent.get(`/api/bookings/${booking.id}`).expect(200);
    expect(own.body.booking.ticketCode).toBe(booking.ticketCode);

    await stranger.agent.get(`/api/bookings/${booking.id}`).expect(404);
    await organizer.agent.get(`/api/bookings/${booking.id}`).expect(404); // even the organizer
    await request(app).get(`/api/bookings/${booking.id}`).expect(401);
  });

  test('a booking confirmed before stage 6 gets a code when its owner opens it', async () => {
    const booking = await confirmedBooking(attendee, eventId, [seats[0]]);
    await Booking.updateOne({ _id: booking.id }, { $unset: { ticketCode: 1 } });

    const [a, b] = await Promise.all([
      attendee.agent.get(`/api/bookings/${booking.id}`).expect(200),
      attendee.agent.get(`/api/bookings/${booking.id}`).expect(200),
    ]);
    expect(a.body.booking.ticketCode).toMatch(/^[A-HJ-NP-Z2-9]{20}$/);
    expect(b.body.booking.ticketCode).toBe(a.body.booking.ticketCode); // one code, not two
  });
});

// ---- Check-in ----

describe('check-in', () => {
  test('a valid ticket checks in once; a second scan returns 409 with the time', async () => {
    const booking = await confirmedBooking(attendee, eventId, seats.slice(0, 2));
    const volunteer = await loginAs('user', 'vol@test.com');
    await addVolunteer('vol@test.com');

    const first = await checkIn(volunteer.agent, booking.ticketCode).expect(200);
    // Only what the volunteer needs: name, seats, status. No email, amount or ids.
    expect(Object.keys(first.body).sort()).toEqual(['attendee', 'checkedInAt', 'result', 'seatLabels']);
    expect(first.body).toMatchObject({ result: 'checked_in', attendee: { name: 'user' }, seatLabels: ['A1', 'A2'] });
    expect(first.body.attendee).toEqual({ name: 'user' });

    const second = await checkIn(volunteer.agent, booking.ticketCode).expect(409);
    expect(second.body).toMatchObject({
      reason: 'already_checked_in',
      attendee: { name: 'user' },
      seatLabels: ['A1', 'A2'],
      checkedInAt: first.body.checkedInAt,
    });

    const saved = await Booking.findById(booking.id);
    expect(String(saved.checkedInBy)).toBe(String(volunteer.user._id));
  });

  test('10 scans of the same ticket at once: exactly one succeeds', async () => {
    for (let round = 0; round < 5; round++) {
      const booking = await confirmedBooking(attendee, eventId, [seats[round]]);

      // Calls the service directly so the ten calls really overlap.
      const results = await Promise.allSettled(
        Array.from({ length: 10 }, () => checkInService.checkIn(eventId, booking.ticketCode, organizer.user._id))
      );

      const succeeded = results.filter((r) => r.status === 'fulfilled');
      const refused = results.filter((r) => r.status === 'rejected');
      expect(succeeded).toHaveLength(1);
      expect(refused).toHaveLength(9);
      for (const r of refused) expect(r.reason.details.reason).toBe('already_checked_in');
      // Every refusal reports the winner's time.
      for (const r of refused) expect(r.reason.details.checkedInAt).toEqual(succeeded[0].value.checkedInAt);
    }
  });

  test('the organizer can check in; others who are not assigned get 403', async () => {
    const booking = await confirmedBooking(attendee, eventId, [seats[0]]);
    const otherEvent = await createEvent(organizer);
    const elsewhere = await loginAs('user', 'elsewhere@test.com');
    await addVolunteer('elsewhere@test.com', otherEvent); // a volunteer, but for another event
    const plainUser = await loginAs('user', 'plain@test.com');
    const otherOrganizer = await loginAs('organizer', 'org2@test.com');

    for (const outsider of [elsewhere, plainUser, otherOrganizer, attendee]) {
      const res = await checkIn(outsider.agent, booking.ticketCode).expect(403);
      expect(res.body.message).toBe('You are not a volunteer for this event');
    }
    await request(app).post(`/api/events/${eventId}/check-in`).send({ ticketCode: booking.ticketCode }).expect(401);
    expect((await Booking.findById(booking.id)).checkedInAt).toBeUndefined();

    await checkIn(organizer.agent, booking.ticketCode).expect(200);
  });

  test('a ticket for a different event is rejected', async () => {
    const otherEvent = await createEvent(organizer, { title: 'Battle of the Bands' });
    const otherSeats = await Seat.find({ event: otherEvent }).sort({ number: 1 });
    const booking = await confirmedBooking(attendee, otherEvent, [otherSeats[0]]);

    const res = await checkIn(organizer.agent, booking.ticketCode, eventId).expect(409);

    expect(res.body).toMatchObject({ reason: 'wrong_event', otherEvent: 'Battle of the Bands' });
    expect((await Booking.findById(booking.id)).checkedInAt).toBeUndefined();
  });

  test.each(['pending', 'cancelled', 'expired'])('a %s booking cannot check in', async (status) => {
    // Codes are only made on confirmation, so give one directly to test the
    // status filter (e.g. a future refund that cancels a booking).
    const booking = await confirmedBooking(attendee, eventId, [seats[0]]);
    await Booking.updateOne({ _id: booking.id }, { status });

    const res = await checkIn(organizer.agent, booking.ticketCode).expect(409);

    expect(res.body).toMatchObject({ reason: 'not_confirmed', status });
    expect((await Booking.findById(booking.id)).checkedInAt).toBeUndefined();
  });

  test('a real pending booking has no code, so nothing it could show checks in', async () => {
    await holdSeats(attendee.agent, eventId, [seats[0]]);
    const checkout = await attendee.agent
      .post('/api/bookings/checkout')
      .send({ eventId, seatIds: [String(seats[0]._id)] })
      .expect(201);

    // The booking id is never a ticket code.
    const res = await checkIn(organizer.agent, checkout.body.booking.id).expect(404);
    expect(res.body.reason).toBe('unknown_code');
  });

  test('unknown and badly formed codes are "unknown"', async () => {
    for (const code of [generateTicketCode(), 'https://example.com', '', 'A'.repeat(20)]) {
      const res = await checkIn(organizer.agent, code);
      expect(res.status).toBe(404);
      expect(res.body.reason).toBe('unknown_code');
    }
    await checkIn(organizer.agent, { $ne: null }).expect(400); // not text: refused
  });

  test('lower case, spaces and dashes are accepted', async () => {
    const booking = await confirmedBooking(attendee, eventId, [seats[0]]);
    const typed = booking.ticketCode.toLowerCase().match(/.{1,4}/g).join('- ');
    await checkIn(organizer.agent, typed).expect(200);
  });

  test('the 61st check-in request in a minute gets 429', async () => {
    const code = generateTicketCode();
    for (let i = 0; i < 60; i++) await checkIn(organizer.agent, code).expect(404);
    const res = await checkIn(organizer.agent, code).expect(429);
    expect(res.body.message).toMatch(/Too many check-ins/);

    // Counted per user: someone else is not affected.
    const volunteer = await loginAs('user', 'vol@test.com');
    await addVolunteer('vol@test.com');
    await checkIn(volunteer.agent, code).expect(404);
  });
});

// ---- Volunteers ----

describe('volunteers', () => {
  test('adding a user by email makes them a volunteer for this event only', async () => {
    const vol = await loginAs('user', 'vol@test.com');

    const added = await addVolunteer('VOL@test.com'); // email case doesn't matter
    expect(added).toEqual({ id: String(vol.user._id), name: 'user', email: 'vol@test.com' });
    expect((await User.findById(vol.user._id)).role).toBe('volunteer');

    const list = await organizer.agent.get(`/api/events/${eventId}/volunteers`).expect(200);
    expect(list.body.volunteers).toEqual([added]);

    const mine = await vol.agent.get('/api/check-in/events').expect(200);
    expect(mine.body.events.map((event) => event._id)).toEqual([eventId]);
  });

  test('unknown emails, organizers and duplicates are refused', async () => {
    await loginAs('user', 'vol@test.com');
    await loginAs('organizer', 'org2@test.com');

    await organizer.agent.post(`/api/events/${eventId}/volunteers`).send({ email: 'nobody@test.com' }).expect(404);
    await organizer.agent.post(`/api/events/${eventId}/volunteers`).send({ email: 'org2@test.com' }).expect(409);
    await organizer.agent.post(`/api/events/${eventId}/volunteers`).send({ email: 'organizer@test.com' }).expect(409);
    await addVolunteer('vol@test.com');
    await organizer.agent.post(`/api/events/${eventId}/volunteers`).send({ email: 'vol@test.com' }).expect(409);
    await organizer.agent.post(`/api/events/${eventId}/volunteers`).send({ email: { $ne: null } }).expect(400);

    expect(await Volunteer.countDocuments()).toBe(1);
    expect((await User.findOne({ email: 'org2@test.com' })).role).toBe('organizer');
  });

  test("an organizer can't manage volunteers for someone else's event", async () => {
    const vol = await loginAs('user', 'vol@test.com');
    const other = await loginAs('organizer', 'org2@test.com');

    await other.agent.get(`/api/events/${eventId}/volunteers`).expect(403);
    await other.agent.post(`/api/events/${eventId}/volunteers`).send({ email: 'vol@test.com' }).expect(403);
    await addVolunteer('vol@test.com');
    await other.agent.delete(`/api/events/${eventId}/volunteers/${vol.user._id}`).expect(403);
    await vol.agent.get(`/api/events/${eventId}/volunteers`).expect(403); // volunteers can't either

    expect(await Volunteer.countDocuments()).toBe(1);
  });

  test('removing someone from their last event makes them a user again, and blocks check-in', async () => {
    const vol = await loginAs('user', 'vol@test.com');
    const otherEvent = await createEvent(organizer);
    await addVolunteer('vol@test.com');
    await addVolunteer('vol@test.com', otherEvent);
    const booking = await confirmedBooking(attendee, eventId, [seats[0]]);

    await organizer.agent.delete(`/api/events/${eventId}/volunteers/${vol.user._id}`).expect(204);
    expect((await User.findById(vol.user._id)).role).toBe('volunteer'); // still on the other event
    await checkIn(vol.agent, booking.ticketCode).expect(403);

    await organizer.agent.delete(`/api/events/${otherEvent}/volunteers/${vol.user._id}`).expect(204);
    expect((await User.findById(vol.user._id)).role).toBe('user');

    await organizer.agent.delete(`/api/events/${otherEvent}/volunteers/${vol.user._id}`).expect(404);
    await organizer.agent.delete(`/api/events/${otherEvent}/volunteers/not-an-id`).expect(404);
  });

  test('deleting an event removes its volunteers', async () => {
    await loginAs('user', 'vol@test.com');
    await addVolunteer('vol@test.com');
    await organizer.agent.delete(`/api/events/${eventId}`).expect(204);
    expect(await Volunteer.countDocuments()).toBe(0);
  });
});
