export default function SimulatedBanner() {
  return (
    <p className="alert alert-warning simulated" role="note">
      <span aria-hidden="true">⚠</span>
      <span>
        <strong>Simulated payment.</strong> No real money is charged.
      </span>
    </p>
  );
}
