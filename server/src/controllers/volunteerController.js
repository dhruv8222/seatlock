const volunteerService = require('../services/volunteerService');

async function listVolunteers(req, res) {
  const volunteers = await volunteerService.listVolunteers(req.params.id, req.user);
  res.json({ volunteers });
}

async function addVolunteer(req, res) {
  const volunteer = await volunteerService.addVolunteer(req.params.id, req.body.email, req.user);
  res.status(201).json({ volunteer });
}

async function removeVolunteer(req, res) {
  await volunteerService.removeVolunteer(req.params.id, req.params.userId, req.user);
  res.status(204).end();
}

module.exports = { listVolunteers, addVolunteer, removeVolunteer };
