import { Info } from 'lucide-react';
import { usePaymentConfig } from '../payments.js';

// Says when no real money is charged: simulated payments, or Razorpay test
// keys (they start with rzp_test_). Shows nothing for live Razorpay keys.
export default function PaymentModeBanner() {
  const { config } = usePaymentConfig();
  if (!config) return null;

  let text;
  if (config.provider === 'simulated') {
    text = <><strong>Simulated payment.</strong> No real money is charged.</>;
  } else if (config.keyId?.startsWith('rzp_test_')) {
    text = <><strong>Razorpay test mode.</strong> No real money is charged. Use a Razorpay test card or UPI ID.</>;
  } else {
    return null;
  }

  return (
    <p className="alert alert-warning simulated" role="note">
      <Info size={18} aria-hidden="true" />
      <span className="alert-text">{text}</span>
    </p>
  );
}
