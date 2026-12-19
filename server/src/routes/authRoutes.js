const express = require('express');
const { register, login, logout, getCurrentUser } = require('../controllers/authController');
const { requireAuth } = require('../middlewares/auth');
const { validateRegister, validateLogin } = require('../middlewares/validate');

const router = express.Router();

router.post('/register', validateRegister, register);
router.post('/login', validateLogin, login);
router.post('/logout', logout);
router.get('/me', requireAuth, getCurrentUser);

module.exports = router;
