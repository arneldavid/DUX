import type { InputHTMLAttributes, ReactNode } from 'react';

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  icon?: ReactNode;
}
export function Input({ label, icon, className = '', id, ...rest }: Props) {
  const inputId = id ?? `in-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div className={className}>
      <label htmlFor={inputId} className="mb-1 block text-xs font-medium text-muted">{label}</label>
      <div className="dux-input-shell flex items-center gap-2 rounded-xl bg-field px-3 focus-within:ring-2 focus-within:ring-primary">
        {icon && <span className="text-muted">{icon}</span>}
        <input id={inputId} {...rest} className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted" />
      </div>
    </div>
  );
}
