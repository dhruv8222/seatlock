import { useEffect, useState } from 'react';
import { api } from './api.js';

// ---- Which payment provider the server uses ----

let configPromise = null; // fetched once, shared by every page

function loadConfig() {
  configPromise ??= api('/payments/config').catch((err) => {
    configPromise = null; // try again next time
    throw err;
  });
  return configPromise;
}

// { provider: 'simulated' | 'razorpay', keyId } or null while loading.
export function usePaymentConfig() {
  const [config, setConfig] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    loadConfig().then(setConfig, (err) => setError(err.message));
  }, []);
  return { config, error };
}

// ---- Razorpay Checkout ----

// Razorpay's script is loaded only when someone pays, and only once.
let scriptPromise = null;

export function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = resolve;
    script.onerror = () => {
      scriptPromise = null;
      script.remove();
      reject(new Error("We couldn't load Razorpay. Check your connection and try again."));
    };
    document.body.appendChild(script);
  });
  return scriptPromise;
}
