const mongoose = require('mongoose');
const Community = require('../models/Community');
const User = require('../models/User');
const { AppError } = require('../middlewares/errorHandler');

const { nameKeyOf } = Community;

// Text typed by a user, made safe to use inside a regular expression,
// so "C++" searches for "c++" instead of breaking the query.
function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function view(community, user) {
  return {
    id: community._id,
    name: community.name,
    type: community.type,
    isMember: (user.communities ?? []).some((id) => id.equals(community._id)),
  };
}

// Communities in MY university whose name contains the text, members first.
// exact: whether one has exactly this name, so the client knows whether
// to offer "Create <name>".
async function searchCommunities(user, text) {
  const key = nameKeyOf(text ?? '');
  const filter = { university: user.university };
  if (key) filter.nameKey = { $regex: escapeRegex(key) };

  const found = await Community.find(filter).sort({ nameKey: 1 }).limit(20);
  const communities = found
    .map((c) => view(c, user))
    .sort((a, b) => Number(b.isMember) - Number(a.isMember))
    .slice(0, 10);
  return { communities, exact: Boolean(key) && found.some((c) => c.nameKey === key) };
}

// Creates a community in my university and makes me a member, together:
// either both happen or neither does.
async function createCommunity(user, { name, type }) {
  let community;
  try {
    await mongoose.connection.transaction(async (session) => {
      [community] = await Community.create(
        [{ name, type, university: user.university, createdBy: user._id }],
        { session }
      );
      await User.updateOne({ _id: user._id }, { $addToSet: { communities: community._id } }, { session });
    });
  } catch (err) {
    if (err.code !== 11000) throw err;
    // The unique index says it already exists (maybe created a moment ago).
    const existing = await Community.findOne({ university: user.university, nameKey: nameKeyOf(name) });
    throw new AppError(409, `${existing?.name ?? name} already exists`, {
      reason: 'duplicate',
      community: existing && view(existing, user),
    });
  }
  return view(community, { communities: [community._id] });
}

module.exports = { searchCommunities, createCommunity, escapeRegex };
