import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';

const SCAN_EVERY_MS = 250; // about 4 frames a second is plenty
const MAX_WIDTH = 640; // smaller frames decode faster

// Opens the back camera and calls onCode(text) whenever a QR is in view.
// It may call onCode many times for the same QR; the page decides what to
// ignore. Unmounting stops the camera.
export default function QrScanner({ onCode }) {
  const videoRef = useRef(null);
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  const [error, setError] = useState('');

  useEffect(() => {
    let stream;
    let timer;
    let stopped = false;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('This browser can only use the camera on a secure (https) page. Type the code instead.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' }, // the back camera on phones
          audio: false,
        });
      } catch (err) {
        setError(
          err.name === 'NotAllowedError'
            ? 'Camera permission was denied. Allow it in your browser, or type the code instead.'
            : "We couldn't open a camera. Type the code instead."
        );
        return;
      }
      if (stopped) return stream.getTracks().forEach((track) => track.stop());

      const video = videoRef.current;
      video.srcObject = stream;
      await video.play().catch(() => {});

      // Copy a frame to a canvas, read its pixels, and ask jsQR for a code.
      timer = setInterval(() => {
        if (video.readyState < 2 || !video.videoWidth) return;
        const scale = Math.min(1, MAX_WIDTH / video.videoWidth);
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
        const found = jsQR(data, width, height, { inversionAttempts: 'dontInvert' });
        if (found?.data) onCodeRef.current(found.data);
      }, SCAN_EVERY_MS);
    }

    start();
    return () => {
      stopped = true;
      clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  if (error) return <p className="alert alert-error" role="alert">{error}</p>;
  return (
    <div className="scanner">
      {/* muted + playsInline let phones play the camera without fullscreen */}
      <video ref={videoRef} className="scanner-video" muted playsInline aria-label="Camera view" />
      <div className="scanner-frame" aria-hidden="true" />
    </div>
  );
}
