// Demo data for Bennett University in the database MONGODB_URI points to:
// 3 communities, 7 published events and 2 demo student accounts.
// Run with: npm run seed:demo   (never run automatically)
// Needs the organizer from `npm run seed` (SEED_ORGANIZER_EMAIL).
// Safe to run again: it only adds what is missing.
//
// Demo passwords: set SEED_DEMO_PASSWORD in .env to choose one (it is then
// also reset on every run). Otherwise each NEW account gets a random one,
// printed once below; existing accounts keep theirs.
const mongoose = require('mongoose');
const connectDB = require('../src/db/db');
const { seedDemo } = require('../src/services/demoSeedService');
const { cleanNewPassword } = require('../src/middlewares/validate');

const when = (date) =>
  date.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function whoCanBook({ openTo, schools, years }) {
  const parts = [{ all: 'Everyone', students: 'Students', faculty_staff: 'Faculty and staff' }[openTo]];
  if (years.length) parts.push(`year ${years.join(', ')}`);
  if (schools.length) parts.push(schools.join(' + '));
  return parts.join(', ');
}

async function main() {
  const password = process.env.SEED_DEMO_PASSWORD ? cleanNewPassword(process.env.SEED_DEMO_PASSWORD) : null;
  await connectDB();
  // Which database, without the host or credentials.
  console.log(`Database: ${mongoose.connection.name}\n`);

  const result = await seedDemo({ organizerEmail: process.env.SEED_ORGANIZER_EMAIL, password });
  const mark = (created) => (created ? 'created ' : 'existing');

  console.log(`${result.university.name}, events by ${result.organizer.name}\n`);
  console.log('Communities');
  for (const c of result.communities) console.log(`  ${mark(c.created)}  ${c.name}`);

  console.log('\nEvents (published)');
  for (const { event, communityName, created } of result.events) {
    const price = event.pricePaise === 0 ? 'Free' : `Rs ${event.pricePaise / 100}`;
    const past = event.startsAt <= new Date() ? '  (already started: delete it and run again for a new date)' : '';
    console.log(`  ${mark(created)}  ${event.title}${past}`);
    console.log(`            ${when(event.startsAt)} | ${price} | ${whoCanBook(event.eligibility)} | max ${event.maxSeatsPerUser} per person | ${event.rows * event.seatsPerRow} seats | ${communityName}`);
  }

  console.log('\nDemo student logins');
  for (const s of result.students) {
    const pw = s.password ?? '(unchanged: shown when it was created; set SEED_DEMO_PASSWORD and run again to reset)';
    console.log(`  ${mark(s.created)}  ${s.email}  password: ${pw}`);
    console.log(`            ${s.name}, ${s.school} year ${s.year}`);
  }
  const made = [...result.communities, ...result.events, ...result.students].filter((x) => x.created).length;
  console.log(`\nDone: ${made} created, the rest already existed.`);
}

main()
  .catch((err) => {
    console.error('Demo seed failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
