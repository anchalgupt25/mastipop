// A plus and minus counter for adults and kids, 44 px targets.
export function Counter({ label, value, onChange, max = 20 }: { label: string; value: number; onChange: (n: number) => void; max?: number }) {
  return (
    <div className="inv-counter" role="group" aria-label={label}>
      <span>{label}</span>
      <span className="inv-counter-btns">
        <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= 0} onClick={() => onChange(value - 1)}>
          −
        </button>
        <output aria-live="polite">{value}</output>
        <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)}>
          +
        </button>
      </span>
    </div>
  );
}
