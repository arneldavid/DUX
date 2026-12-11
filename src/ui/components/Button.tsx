import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost';
interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  icon?: ReactNode;
}
const styles: Record<Variant, string> = {
  primary: 'text-white bg-gradient-to-r from-primary to-secondary shadow-md hover:brightness-110',
  secondary: 'text-primary border border-primary bg-transparent hover:bg-primary/10',
  ghost: 'text-ink bg-neutral hover:bg-white/10',
};

export function Button({ variant = 'primary', icon, className = '', children, ...rest }: Props) {
  return (
    <button
      {...rest}
      className={`inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-sm font-medium transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 ${styles[variant]} ${className}`}
    >
      {icon}
      {children}
    </button>
  );
}

/** Round icon button; `label` is required so every icon button is accessible. */
export function IconButton({ label, children, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      {...rest}
      aria-label={label}
      title={label}
      className={`inline-flex size-9 cursor-pointer items-center justify-center rounded-full bg-neutral text-ink transition hover:bg-white/10 active:scale-95 ${className}`}
    >
      {children}
    </button>
  );
}
