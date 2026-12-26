const LOOK = {
  connecting: ['Connecting…', ''],
  live: ['Live', 'live-on'],
  reconnecting: ['Reconnecting…', 'reconnecting'],
};

// The "Live" dot. status comes from useLiveSeats.
export default function LiveBadge({ status }) {
  const [text, look] = LOOK[status];
  return (
    <span className={`live ${look}`} role="status">
      <span className="live-dot" aria-hidden="true" />
      {text}
    </span>
  );
}
