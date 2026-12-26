const bcrypt = require('bcrypt');
const University = require('../models/University');
const User = require('../models/User');
const { AppError } = require('../middlewares/errorHandler');

async function registerUser({ name, email, password, universityId, roleType, school, year }) {
  const university = await University.findById(universityId);
  if (!university) throw new AppError(400, 'Choose your university');

  // Only enforced when the university has a domain (Bennett has none yet).
  if (university.emailDomain && !email.endsWith(`@${university.emailDomain}`)) {
    throw new AppError(400, `Use your @${university.emailDomain} email address`);
  }
  if (!university.schools.some((s) => s.code === school)) {
    throw new AppError(400, 'Choose your school or department from the list');
  }

  const passwordHash = await bcrypt.hash(password, 10);
  // Role is hardcoded. A duplicate email is rejected by the unique index,
  // which stays correct even if two requests arrive at the same moment.
  return User.create({
    name,
    email,
    passwordHash,
    role: 'user',
    university: university._id,
    roleType,
    school,
    year: roleType === 'student' ? year : undefined,
  });
}

// Everything the client needs about the logged-in user.
async function toPublicUser(user) {
  await user.populate([
    { path: 'university', select: 'name shortCode logoUrl schools' },
    { path: 'communities', select: 'name type' },
  ]);
  const university = user.university;
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    roleType: user.roleType ?? null,
    school: user.school ?? null,
    year: user.year ?? null,
    university: university && {
      id: university._id,
      name: university.name,
      shortCode: university.shortCode,
      logoUrl: university.logoUrl ?? null,
      schools: university.schools,
    },
    communities: user.communities.map((c) => ({ id: c._id, name: c.name, type: c.type })),
  };
}

module.exports = { registerUser, toPublicUser };
