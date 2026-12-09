/** A segment bar: four accent blocks that light up in turn. Static and stepped under reduced motion. */
export function Spinner({ label }: { label: string }) {
  return (
    <span className="spinner" role="status" aria-label={label}>
      <span className="spinner-seg" aria-hidden="true" />
      <span className="spinner-seg" aria-hidden="true" />
      <span className="spinner-seg" aria-hidden="true" />
      <span className="spinner-seg" aria-hidden="true" />
      <span className="visually-hidden">{label}</span>
    </span>
  );
}
