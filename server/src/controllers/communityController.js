const communityService = require('../services/communityService');

async function searchCommunities(req, res) {
  res.json(await communityService.searchCommunities(req.user, req.query.q));
}

async function createCommunity(req, res) {
  const community = await communityService.createCommunity(req.user, req.body);
  res.status(201).json({ community });
}

module.exports = { searchCommunities, createCommunity };
