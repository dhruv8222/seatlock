const mongoose = require('mongoose');
const Community = require('../src/models/Community');
const University = require('../src/models/University');
const User = require('../src/models/User');
const communityService = require('../src/services/communityService');
const { migrateToUniversities } = require('../src/services/migrationService');
const { loginAs, eventData, TEST_UNIVERSITY_ID, TEST_COMMUNITY_ID } = require('./helpers');

let organizer;
beforeEach(async () => {
  organizer = await loginAs('organizer');
});

const create = (agent, name, type = 'club') => agent.post('/api/communities').send({ name, type });
const search = (agent, q) => agent.get('/api/communities').query({ q });

describe('creating a community', () => {
  test('adds it to my university, makes me a member, and I can use it for an event', async () => {
    const res = await create(organizer.agent, '  Robotics    Club ', 'society').expect(201);
    expect(res.body.community).toMatchObject({ name: 'Robotics Club', type: 'society', isMember: true });

    const saved = await Community.findById(res.body.community.id);
    expect(saved).toMatchObject({ nameKey: 'robotics club', university: TEST_UNIVERSITY_ID, createdBy: organizer.user._id });
    const me = await User.findById(organizer.user._id);
    expect(me.communities.map(String)).toContain(res.body.community.id);

    await organizer.agent.post('/api/events').send(eventData({ community: res.body.community.id })).expect(201);
    const meNow = await organizer.agent.get('/api/auth/me').expect(200);
    expect(meNow.body.user.communities.map((c) => c.name)).toEqual(['Test Club', 'Robotics Club']);
  });

  test('"ACM" and "acm " are the same community: the second is refused with 409', async () => {
    const first = await create(organizer.agent, 'ACM').expect(201);
    for (const name of ['acm ', '  Acm', 'ACM']) {
      const res = await create(organizer.agent, name).expect(409);
      expect(res.body).toMatchObject({
        message: 'ACM already exists',
        reason: 'duplicate',
        community: { id: first.body.community.id, name: 'ACM', isMember: true },
      });
    }
    expect(await Community.countDocuments({ nameKey: 'acm' })).toBe(1);
  });

  test('another organizer trying to create it learns it exists, and is not made a member', async () => {
    await create(organizer.agent, 'ACM').expect(201);
    const other = await loginAs('organizer', 'other@test.com');
    const res = await create(other.agent, 'acm').expect(409);
    expect(res.body.community).toMatchObject({ name: 'ACM', isMember: false });
    expect((await User.findById(other.user._id)).communities.map(String)).toEqual([String(TEST_COMMUNITY_ID)]);
  });

  test('the unique index itself rejects a duplicate, even without the service', async () => {
    await Community.create({ name: 'ACM', type: 'club', university: TEST_UNIVERSITY_ID });
    await expect(Community.create({ name: ' acm', type: 'club', university: TEST_UNIVERSITY_ID })).rejects.toMatchObject({ code: 11000 });
  });

  test('when many create the same name at once, exactly one wins', async () => {
    const users = await Promise.all(
      Array.from({ length: 5 }, (_, i) => loginAs('organizer', `org${i}@test.com`).then((x) => x.user))
    );
    for (let round = 0; round < 5; round++) {
      const results = await Promise.allSettled(
        users.map((user, i) => communityService.createCommunity(user, { name: i % 2 ? `Race ${round}` : `race ${round} `, type: 'club' }))
      );
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter((r) => r.status === 'rejected').map((r) => r.reason.status)).toEqual([409, 409, 409, 409]);
    }
    // And only the winner became a member: the loser's transaction made no change.
    for (let round = 0; round < 5; round++) {
      const community = await Community.findOne({ nameKey: `race ${round}` });
      expect(await User.countDocuments({ communities: community._id })).toBe(1);
    }
  });

  test('the same name is fine in another university', async () => {
    await create(organizer.agent, 'ACM').expect(201);
    const ou = await University.create({ name: 'Other University', shortCode: 'OU' });
    const theirs = await loginAs('organizer', 'org@ou.test', { university: ou._id, communities: [] });
    await create(theirs.agent, 'acm').expect(201);
  });

  test('names and types are checked; only organizers can create', async () => {
    await create(organizer.agent, ' a ').expect(400); // 1 character once trimmed
    await create(organizer.agent, 'x'.repeat(61)).expect(400);
    await create(organizer.agent, 'ACM', 'cult').expect(400);
    await organizer.agent.post('/api/communities').send({ name: { $gt: '' } }).expect(400);
    const student = await loginAs('user', 's@test.com');
    await create(student.agent, 'ACM').expect(403);
    await student.agent.get('/api/communities').expect(403);
  });
});

describe('searching', () => {
  test('matches part of the name, ignoring case and spaces, only in my university, members first', async () => {
    const other = await loginAs('organizer', 'other@test.com');
    await create(other.agent, 'ACM Student Chapter').expect(201); // not mine
    await create(organizer.agent, 'ACM').expect(201); // mine
    await create(organizer.agent, 'Drama Club').expect(201);
    const ou = await University.create({ name: 'Other University', shortCode: 'OU' });
    await Community.create({ name: 'ACM Other Uni', type: 'club', university: ou._id });

    const res = await search(organizer.agent, '  acm ').expect(200);
    expect(res.body.communities.map((c) => [c.name, c.isMember])).toEqual([
      ['ACM', true],
      ['ACM Student Chapter', false],
    ]);
    expect(res.body.exact).toBe(true);

    const partial = await search(organizer.agent, 'ac').expect(200);
    expect(partial.body.exact).toBe(false);
  });

  test('regex characters are plain text', async () => {
    await create(organizer.agent, 'C++ Club').expect(201);
    const res = await search(organizer.agent, 'c++').expect(200);
    expect(res.body.communities.map((c) => c.name)).toEqual(['C++ Club']);
    expect((await search(organizer.agent, '.*').expect(200)).body.communities).toEqual([]);
  });

  test('an existing community I am not in still cannot be used for my event', async () => {
    const other = await loginAs('organizer', 'other@test.com');
    const acm = await create(other.agent, 'ACM').expect(201);
    await organizer.agent.post('/api/events').send(eventData({ community: acm.body.community.id })).expect(403);
  });
});

test('the migration fills in nameKey for old communities instead of making a second "General"', async () => {
  const bu = await University.create({ name: 'Bennett University', shortCode: 'BU' });
  await mongoose.connection.collection('communities').insertOne({ name: 'General', type: 'other', university: bu._id });

  const first = await migrateToUniversities();
  expect(first.changed.communityNameKeys).toBe(1);
  expect(await Community.countDocuments({ university: bu._id })).toBe(1);
  expect((await Community.findOne({ university: bu._id })).nameKey).toBe('general');

  const second = await migrateToUniversities();
  expect(second.changed.communityNameKeys).toBe(0);
});
