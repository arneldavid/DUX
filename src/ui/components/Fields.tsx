import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { Button, IconButton, type ButtonVariant } from './Button';

/** Text field with a trailing "open in new tab" icon, used for every URL in the UI. */
export function UrlField({
  label, value, onChange, placeholder, hint, openLabel,
}: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; hint?: ReactNode; openLabel?: string }) {
  const id = `f-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <label htmlFor={id} className="text-xs font-medium text-muted">{label}</label>
        {hint && <span className="text-xs text-muted">{hint}</span>}
      </div>
      <div className="dux-input-shell flex items-center gap-1 rounded-xl bg-field pl-3 pr-1 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/40">
        <input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder ?? 'https://'}
          className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
        />
        <IconButton size="sm" label={openLabel ?? `Open ${label.toLowerCase()} in a new tab`} disabled={!value.trim()} onClick={() => openInNewTab(value)} className="border-transparent bg-transparent">
          <ExternalLink size={14} strokeWidth={1.75} />
        </IconButton>
      </div>
    </div>
  );
}

export function openInNewTab(raw: string) {
  const url = raw.trim();
  if (!url) return;
  void chrome.tabs.create({ url: /^https?:\/\//i.test(url) ? url : `https://${url}` });
}

/** Copy button that turns into a check mark for 1.5 s (spec section 13). */
export function CopyButton({
  text, label = 'Copy', variant = 'primary', size = 'md', className = '', onCopied, disabled,
}: { text: string; label?: string; variant?: ButtonVariant; size?: 'sm' | 'md'; className?: string; onCopied?: () => void; disabled?: boolean }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      disabled={disabled ?? !text.trim()}
      icon={copied ? <Check size={size === 'sm' ? 14 : 16} /> : <Copy size={size === 'sm' ? 14 : 16} />}
      onClick={() => void navigator.clipboard.writeText(text).then(() => {
        setCopied(true);
        onCopied?.();
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 1500);
      })}
    >
      {copied ? 'Copied' : label}
    </Button>
  );
}

/** Pill-shaped filter/choice chip. */
export function Chip({ active, onClick, children, className = '' }: { active: boolean; onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition active:scale-95 ${active ? 'border-primary/40 bg-primary/15 text-primary' : 'border-[var(--card-border)] bg-field text-muted hover:text-ink'} ${className}`}
    >
      {children}
    </button>
  );
}

/** Two-or-more option switch (for example Cover letter | Ask). */
export function SegmentedControl<T extends string>({
  value, onChange, options, label,
}: { value: T; onChange: (v: T) => void; options: Array<{ value: T; label: string; icon?: ReactNode }>; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-full border border-[var(--card-border)] bg-neutral p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${value === o.value ? 'bg-[var(--card)] text-primary shadow-sm ring-1 ring-primary/20' : 'text-muted hover:text-ink'}`}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Small uppercase label used to group fields inside a card. */
export function SectionLabel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{children}</p>
      {action}
    </div>
  );
}