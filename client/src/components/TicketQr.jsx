import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

// The QR holds only the ticket code: no URL, name or booking id.
export default function TicketQr({ code }) {
  const [src, setSrc] = useState('');

  useEffect(() => {
    // Error correction "M" still scans if a phone screen has some glare.
    QRCode.toDataURL(code, { errorCorrectionLevel: 'M', margin: 2, width: 480 })
      .then(setSrc)
      .catch(() => setSrc(''));
  }, [code]);

  if (!src) return <div className="ticket-qr" aria-hidden="true" />;
  return <img className="ticket-qr" src={src} alt="QR code for this ticket" width="240" height="240" />;
}
