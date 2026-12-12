/** Switch. With `text`, renders as a full clickable row: label on the left, switch on the right. */
export function Toggle({
  checked, onChange, label, text, hint, disabled,
}: { checked: boolean; onChange: (v: boolean) => void; label: string; text?: string; hint?: string; disabled?: boolean }) {
  const sw = (
    <span className={`relative inline-block h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? 'bg-gradient-to-r from-primary to-secondary' : 'bg-neutral ring-1 ring-inset ring-[var(--card-border)]'}`}>
      <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
    </span>
  );
  if (!text) {
    return (
      <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)} className="cursor-pointer disabled:cursor-not-allowed disabled:opacity-50">
        {sw}
      </button>
    );
  }
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-1 py-1 text-left disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className="min-w-0">
        <span className="block text-xs font-medium text-ink">{text}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      {sw}
    </button>
  );
}