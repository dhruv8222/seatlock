const express = require('express');
const { updateMe } = require('../controllers/userController');
const { requireAuth } = require('../middlewares/auth');
const { validateProfile } = require('../middlewares/validate');

const router = express.Router();

// My own profile: name, school, year.
router.patch('/', requireAuth, validateProfile, updateMe);

module.exports = router;
