import { CircleAlert } from 'lucide-react';

// The error under one field. Give the input aria-invalid and
// aria-describedby={id} so screen readers read it with the field.
export default function FieldError({ id, children }) {
  if (!children) return null;
  return (
    <span className="field-error" id={id}>
      <CircleAlert size={14} aria-hidden="true" />
      {children}
    </span>
  );
}
