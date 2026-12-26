const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const User = require('../src/models/User');
const { loginAs, ensureTestUniversity, PASSWORD, TEST_UNIVERSITY_ID } = require('./helpers');

const newUser = {
  name: 'Asha',
  email: 'asha@test.com',
  password: PASSWORD,
  universityId: String(TEST_UNIVERSITY_ID),
  roleType: 'student',
  school: 'ENG',
  year: 1,
};

beforeEach(ensureTestUniversity);

describe('register', () => {
  test('creates a user and never returns the password', async () => {
    const res = await request(app).post('/api/auth/register').send(newUser).expect(201);
    expect(res.body.user).toMatchObject({
      id: expect.any(String),
      name: 'Asha',
      email: 'asha@test.com',
      role: 'user',
      roleType: 'student',
      school: 'ENG',
      year: 1,
      university: { id: String(TEST_UNIVERSITY_ID), name: 'Test University', shortCode: 'TU' },
      communities: [],
    });
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);

    const saved = await User.findOne({ email: newUser.email }).select('+passwordHash');
    expect(saved.passwordHash).not.toBe(PASSWORD);
  });

  test('ignores a role sent by the client', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...newUser, role: 'organizer' })
      .expect(201);
    expect(res.body.user.role).toBe('user');
  });

  test('rejects a duplicate email, even in different case', async () => {
    await request(app).post('/api/auth/register').send(newUser).expect(201);
    await request(app)
      .post('/api/auth/register')
      .send({ ...newUser, email: 'ASHA@test.com' })
      .expect(409);
  });

  test.each([
    ['missing name', { name: undefined }],
    ['bad email', { email: 'nope' }],
    ['short password', { password: 'short' }],
    ['password over 72 bytes', { password: 'a'.repeat(73) }],
  ])('rejects %s', async (_, change) => {
    await request(app).post('/api/auth/register').send({ ...newUser, ...change }).expect(400);
  });

  test('rejects an empty or malformed body', async () => {
    await request(app).post('/api/auth/register').expect(400);
    await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send('{bad json')
      .expect(400);
  });
});

describe('login', () => {
  beforeEach(() => request(app).post('/api/auth/register').send(newUser).expect(201));

  test('sets an httpOnly, sameSite cookie', async () => {
    const res = await request(app).post('/api/auth/login').send(newUser).expect(200);
    const cookie = res.headers['set-cookie'][0];
    expect(cookie).toMatch(/^token=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
  });

  test('gives the same error for a wrong password and an unknown email', async () => {
    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: newUser.email, password: 'wrong-password' })
      .expect(401);
    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@test.com', password: PASSWORD })
      .expect(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
  });

  test('rejects a NoSQL injection attempt', async () => {
    await request(app)
      .post('/api/auth/login')
      .send({ email: { $gt: '' }, password: PASSWORD })
      .expect(400);
  });
});

describe('current user and logout', () => {
  test('returns the logged-in user, then 401 after logout', async () => {
    const { agent } = await loginAs('user');
    const res = await agent.get('/api/auth/me').expect(200);
    expect(res.body.user.email).toBe('user@test.com');

    await agent.post('/api/auth/logout').expect(204);
    await agent.get('/api/auth/me').expect(401);
  });

  test('rejects a missing, forged or expired token', async () => {
    const { user } = await loginAs('user');
    const forged = jwt.sign({ userId: user._id }, 'wrong-secret');
    const expired = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: -1 });

    await request(app).get('/api/auth/me').expect(401);
    await request(app).get('/api/auth/me').set('Cookie', `token=${forged}`).expect(401);
    await request(app).get('/api/auth/me').set('Cookie', `token=${expired}`).expect(401);
  });

  test('rejects a valid token if the user was deleted', async () => {
    const { agent, user } = await loginAs('user');
    await User.deleteOne({ _id: user._id });
    await agent.get('/api/auth/me').expect(401);
  });
});
