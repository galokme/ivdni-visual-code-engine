export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <article className="stat">
      <span className="label">{label}</span>
      <strong className="value">{value}</strong>
    </article>
  );
}
