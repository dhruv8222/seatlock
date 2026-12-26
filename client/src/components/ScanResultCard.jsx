import { CircleCheck, CircleX, TriangleAlert } from 'lucide-react';

const ICONS = { ok: CircleCheck, bad: CircleX, warn: TriangleAlert };

// The big green/red answer after a scan. role="alert" reads it out.
export default function ScanResultCard({ result, onNext }) {
  const Icon = ICONS[result.kind];
  return (
    <div className={`scan-result ${result.kind}`} role="alert">
      <Icon className="big" aria-hidden="true" />
      <p className="title">{result.title}</p>
      {result.who && (
        <p className="who">
          {result.who.name}
          {result.who.seats && <> · Seats {result.who.seats}</>}
        </p>
      )}
      {result.detail && <p>{result.detail}</p>}
      <button type="button" className="btn btn-dark btn-lg" onClick={onNext}>Scan next</button>
    </div>
  );
}
