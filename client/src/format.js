export function formatPrice(paise) {
  if (paise === 0) return 'Free';
  return (paise / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
}

// For big numbers in small tiles: "₹597", "₹1,234.50", "₹0".
export function formatRupees(paise) {
  return (paise / 100).toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: paise % 100 === 0 ? 0 : 2,
  });
}

export function formatDate(isoDate) {
  return new Date(isoDate).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

// "Sat, 28 Dec"
export function formatDay(isoDate) {
  return new Date(isoDate).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

// "5:27 pm"
export function formatClock(isoDate) {
  return new Date(isoDate).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

// "2026-12-28" in the browser's time zone: used to group events by day.
export function dayKey(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// "Asha Verma" -> "AV"
export function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts.at(-1)[0] : '')).toUpperCase() || '?';
}

export const ROLE_TYPE_TEXT = { student: 'Student', faculty: 'Faculty', staff: 'Staff' };

// "7:42 PM", in the browser's own time zone.
export function formatTime(isoDate) {
  return new Date(isoDate).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

// "K7QM3XRD..." -> "K7QM-3XRD-...", easier to read out and type.
export function formatTicketCode(code) {
  return code.match(/.{1,4}/g).join('-');
}

export function formatTimeLeft(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export const STATUS_TEXT = {
  pending: 'Awaiting payment',
  confirmed: 'Confirmed',
  expired: 'Expired',
  cancelled: 'Cancelled',
};

export const CATEGORY_TEXT = {
  convocation: 'Convocation',
  summit_conference: 'Summit / conference',
  guest_lecture: 'Guest lecture',
  workshop: 'Workshop',
  seminar: 'Seminar',
  meeting: 'Meeting',
  cultural: 'Cultural',
  social: 'Social',
  music_night: 'Music night',
  fest: 'Fest',
  sports: 'Sports',
  hackathon: 'Hackathon',
  club_event: 'Club event',
  orientation: 'Orientation',
  other: 'Other',
};

export const OPEN_TO_TEXT = {
  all: 'Everyone',
  students: 'Students only',
  faculty_staff: 'Faculty and staff only',
};

// "Students only · Year 1, 2 · School of Law" in plain words.
export function eligibilityText(eligibility, schools = []) {
  if (!eligibility) return OPEN_TO_TEXT.all;
  const parts = [OPEN_TO_TEXT[eligibility.openTo] ?? OPEN_TO_TEXT.all];
  if (eligibility.years?.length) parts.push(`Year ${eligibility.years.join(', ')}`);
  if (eligibility.schools?.length) {
    parts.push(eligibility.schools.map((code) => schools.find((s) => s.code === code)?.name ?? code).join(', '));
  }
  return parts.join(' · ');
}

export const EVENT_STATUS_TEXT = { draft: 'Draft', published: 'Published', cancelled: 'Cancelled' };
