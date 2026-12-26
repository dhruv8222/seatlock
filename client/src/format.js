export function formatPrice(paise) {
  if (paise === 0) return 'Free';
  return (paise / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
}

export function formatDate(isoDate) {
  return new Date(isoDate).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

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

export const EVENT_STATUS_TEXT = { draft: 'Draft', published: 'Published', cancelled: 'Cancelled' };
