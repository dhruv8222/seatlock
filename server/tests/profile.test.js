const request = require('supertest');
const app = require('../src/app');
const University = require('../src/models/University');
const User = require('../src/models/User');
const { loginAs, TEST_UNIVERSITY_ID } = require('./helpers');

// PATCH /api/me: name, school and year only.

let student;

beforeEach(async () => {
  student = await loginAs('user', 'asha@test.com', { name: 'Asha' });
});

const patch = (who, body) => who.agent.patch('/api/me').send(body);

describe('valid changes', () => {
  test('a student changes name, school and year', async () => {
    const res = await patch(student, { name: '  Asha Verma ', school: 'law', year: 3 }).expect(200);

    expect(res.body.user).toMatchObject({ name: 'Asha Verma', school: 'LAW', year: 3, roleType: 'student' });
    expect(res.body.user.university.shortCode).toBe('TU'); // same shape as GET /api/auth/me
    const saved = await User.findById(student.user._id);
    expect(saved).toMatchObject({ name: 'Asha Verma', school: 'LAW', year: 3 });
  });

  test('fields left out do not change', async () => {
    await patch(student, { year: 4 }).expect(200);
    expect(await User.findById(student.user._id)).toMatchObject({ name: 'Asha', school: 'ENG', year: 4 });
  });

  test('a user whose school was cleared can choose one again', async () => {
    await User.updateOne({ _id: student.user._id }, { $unset: { school: 1 } });
    const res = await patch(student, { school: 'MGMT' }).expect(200);
    expect(res.body.user.school).toBe('MGMT');
  });

  test('faculty can change their school', async () => {
    const teacher = await loginAs('user', 'prof@test.com', { roleType: 'faculty', year: undefined });
    await patch(teacher, { school: 'LAW' }).expect(200);
  });
});

describe('refused', () => {
  test("a school from another university, or one that doesn't exist", async () => {
    await University.create({ name: 'Other University', shortCode: 'OU', schools: [{ code: 'ART', name: 'Art' }] });

    const other = await patch(student, { school: 'ART' }).expect(400);
    expect(other.body.message).toBe('Choose a school or department from your university');
    await patch(student, { school: 'NOPE' }).expect(400);
    expect((await User.findById(student.user._id)).school).toBe('ENG');
  });

  test('a year for someone who is not a student', async () => {
    const staff = await loginAs('user', 'staff@test.com', { roleType: 'staff', year: undefined });
    const res = await patch(staff, { year: 2 }).expect(400);
    expect(res.body.message).toBe('Only students have a year');
  });

  test.each([0, 7, 2.5, '3', null])('year %p', async (year) => {
    await patch(student, { year }).expect(400);
  });

  test.each(['', '   ', 'x'.repeat(81), 42])('name %p', async (name) => {
    await patch(student, { name }).expect(400);
  });

  test('an empty school', async () => {
    await patch(student, { school: '' }).expect(400);
  });

  test.each([
    { university: String(TEST_UNIVERSITY_ID) },
    { role: 'organizer' },
    { roleType: 'faculty' },
    { name: 'Asha', role: 'organizer' },
  ])('university, role and role type: %p', async (body) => {
    const res = await patch(student, body).expect(400);
    expect(res.body.message).toBe("University, role and role type can't be changed here");
    expect(await User.findById(student.user._id)).toMatchObject({ name: 'Asha', role: 'user', roleType: 'student' });
  });

  test('unknown fields and an empty body', async () => {
    await patch(student, { email: 'new@test.com' }).expect(400);
    await patch(student, {}).expect(400);
  });

  test('NoSQL-style values are not accepted', async () => {
    await patch(student, { name: { $gt: '' } }).expect(400);
    await patch(student, { school: { $ne: null } }).expect(400);
  });

  test('a visitor gets 401', async () => {
    await request(app).patch('/api/me').send({ name: 'Someone' }).expect(401);
  });
});
