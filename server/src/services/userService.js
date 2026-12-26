const University = require('../models/University');
const { AppError } = require('../middlewares/errorHandler');

// Change my own name, school or year. The fields were cleaned by
// validateProfile; here we check them against MY university and role type.
// University, role and role type can't change here (validate.js refuses them).
async function updateProfile(user, changes) {
  if ('school' in changes) {
    const university = await University.findById(user.university).select('schools');
    const known = (university?.schools ?? []).some((school) => school.code === changes.school);
    if (!known) throw new AppError(400, 'Choose a school or department from your university');
  }
  if ('year' in changes && user.roleType !== 'student') {
    throw new AppError(400, 'Only students have a year');
  }

  Object.assign(user, changes);
  await user.save();
  return user;
}

module.exports = { updateProfile };
