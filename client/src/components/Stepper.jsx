// Shows which step of a form you are on. The heading of each step says
// the same thing in words, so this bar is extra, not required.
export default function Stepper({ steps, current }) {
  return (
    <ol className="stepper" aria-label={`Step ${current + 1} of ${steps.length}`}>
      {steps.map((name, i) => (
        <li key={name} className={i < current ? 'done' : i === current ? 'current' : ''} aria-current={i === current ? 'step' : undefined}>
          <span className="bar" aria-hidden="true" />
          <span className="step-name">{name}</span>
        </li>
      ))}
    </ol>
  );
}
