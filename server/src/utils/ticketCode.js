const crypto = require('crypto');

// 32 characters, without 0/O and 1/I, which are easy to mix up when typing.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LENGTH = 20; // 20 characters x 5 bits = 100 random bits
const PATTERN = /^[A-HJ-NP-Z2-9]{20}$/;

// Random and unguessable. Never based on the booking id.
// 256 is a multiple of 32, so (byte % 32) picks every character equally often.
function generateTicketCode() {
  return Array.from(crypto.randomBytes(LENGTH), (byte) => ALPHABET[byte % 32]).join('');
}

// What a volunteer typed or scanned -> the stored form, or null if it
// can't be a ticket code. "k7qm-3xrd ..." and "K7QM3XRD..." are the same.
function normalizeTicketCode(input) {
  if (typeof input !== 'string' || input.length > 100) return null;
  const code = input.toUpperCase().replace(/[\s-]/g, '');
  return PATTERN.test(code) ? code : null;
}

module.exports = { generateTicketCode, normalizeTicketCode };
