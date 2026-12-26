import { useState } from 'react';

// The university's logo if it has one, otherwise a badge with its short
// code ("BU"). We never ship a real logo file.
export default function UniversityMark({ university, size = '' }) {
  const [broken, setBroken] = useState(false);
  if (!university) return null;
  const showLogo = university.logoUrl && !broken;
  return (
    <span className={`uni-mark ${size}`} title={university.name}>
      {showLogo ? (
        <img src={university.logoUrl} alt={university.name} onError={() => setBroken(true)} />
      ) : (
        <>
          <span aria-hidden="true">{university.shortCode}</span>
          <span className="visually-hidden">{university.name}</span>
        </>
      )}
    </span>
  );
}
