export function formatPrice(paise) {
  if (paise === 0) return 'Free';
  return (paise / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
}

export function formatDate(isoDate) {
  return new Date(isoDate).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}
