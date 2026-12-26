import { CircleCheck } from 'lucide-react';

// One badge for booking and event statuses.
const LOOK = {
  confirmed: ['Confirmed', 'good'],
  checked_in: ['Checked in', 'dark'],
  pending: ['Awaiting payment', 'warn'],
  pending_free: ['Not reserved yet', 'warn'],
  expired: ['Expired', 'quiet'],
  cancelled: ['Cancelled', 'bad'],
  draft: ['Draft', 'warn'],
  published: ['Published', 'good'],
  past: ['Ended', 'quiet'],
  event_cancelled: ['Event cancelled', 'bad'],
};

export default function StatusBadge({ status }) {
  const [text, tone] = LOOK[status] ?? [status, ''];
  return (
    <span className={`badge ${tone}`}>
      {status === 'checked_in' && <CircleCheck aria-hidden="true" />}
      {text}
    </span>
  );
}
