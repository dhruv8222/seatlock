const express = require('express');
const { searchCommunities, createCommunity } = require('../controllers/communityController');
const { requireAuth, requireRole } = require('../middlewares/auth');
const { validateCommunity, validateCommunitySearch } = require('../middlewares/validate');

const router = express.Router();
const organizerOnly = [requireAuth, requireRole('organizer')];

// Used by the event form. Always inside the organizer's own university.
router.get('/', organizerOnly, validateCommunitySearch, searchCommunities);
router.post('/', organizerOnly, validateCommunity, createCommunity);

module.exports = router;
