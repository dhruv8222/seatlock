const userService = require('../services/userService');
const { toPublicUser } = require('../services/authService');

async function updateMe(req, res) {
  const user = await userService.updateProfile(req.user, req.body);
  res.json({ user: await toPublicUser(user) });
}

module.exports = { updateMe };
