const express = require('express');
const University = require('../models/University');

const router = express.Router();

// Public: the signup form and the visitor's university picker. Lists only
// universities that exist in the database.
router.get('/', async (req, res) => {
  const universities = await University.find().sort({ name: 1 });
  res.json({
    universities: universities.map((u) => ({
      id: u._id,
      name: u.name,
      shortCode: u.shortCode,
      logoUrl: u.logoUrl ?? null,
      schools: u.schools,
    })),
  });
});

module.exports = router;
