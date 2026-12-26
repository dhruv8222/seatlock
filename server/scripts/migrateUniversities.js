// Stage 7A migration. Puts every existing user, organizer and event in
// Bennett University and its "General" community. Safe to run again.
// Also copies the school list from src/config/universities.js.
// Run with: npm run migrate:universities
const mongoose = require('mongoose');
const connectDB = require('../src/db/db');
const { migrateToUniversities } = require('../src/services/migrationService');

async function main() {
  await connectDB();
  const { university, community, changed, eventsToCheck } = await migrateToUniversities();
  console.log(`University: ${university.name} (${university.shortCode}), ${university.schools.length} schools`);
  console.log(`Default community: ${community.name}`);
  console.log('Documents changed:', changed);
  if (Object.values(changed).every((n) => n === 0)) console.log('Nothing to change: already migrated.');
  if (eventsToCheck.length) {
    console.log('These events are limited to schools that no longer exist. Edit them and choose schools again:');
    eventsToCheck.forEach((id) => console.log(`  ${id}`));
  }
}

main()
  .catch((err) => {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
