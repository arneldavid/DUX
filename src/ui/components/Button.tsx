import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';

/**
 * Each variant has one job so buttons are easy to tell apart:
 * primary = main commit action, ai = calls an AI model, secondary = alternative action,
 * ghost = utility, link = small text action (Clear, Reset), danger = destructive.
 */
export type ButtonVariant = 'primary' | 'ai' | 'secondary' | 'ghost' | 'link' | 'danger';
type Size = 'sm' | 'md';
interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: Size;
  icon?: ReactNode;
  /** Shows a busy state; `ai` buttons get a shimmer, others a spinner. Also disables the button. */
  loading?: boolean;
  block?: boolean;
}
const styles: Record<ButtonVariant, string> = {
  primary: 'text-white bg-gradient-to-r from-primary to-secondary shadow-md shadow-primary/20 hover:brightness-110 hover:shadow-lg',
  ai: 'dux-ai-button text-white shadow-md shadow-secondary/25 hover:brightness-110 hover:shadow-lg',
  secondary: 'text-primary border border-primary/60 bg-primary/5 hover:bg-primary/10 hover:border-primary',
  ghost: 'text-ink bg-neutral border border-[var(--card-border)] hover:bg-primary/10 hover:text-primary',
  link: 'text-primary bg-transparent hover:underline underline-offset-2 !px-1 !h-auto',
  danger: 'text-danger bg-danger/10 border border-danger/25 hover:bg-danger/15',
};
const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-xs gap-1.5',
  md: 'h-10 px-5 text-sm gap-2',
};

export function Button({
  variant = 'primary', size = 'md', icon, loading = false, block = false, className = '', children, disabled, ...rest
}: Props) {
  const busyIcon = loading && variant !== 'ai'
    ? <LoaderCircle size={size === 'sm' ? 14 : 16} className="animate-spin" aria-hidden />
    : icon;
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      data-loading={loading || undefined}
      className={`inline-flex cursor-pointer select-none items-center justify-center whitespace-nowrap rounded-full font-medium transition duration-150 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none disabled:active:scale-100 ${sizes[size]} ${styles[variant]} ${block ? 'w-full' : ''} ${loading && variant === 'ai' ? 'disabled:!opacity-100' : ''} ${className}`}
    >
      {busyIcon}
      {children}
    </button>
  );
}

/** Round icon button; `label` is required so every icon button is accessible. */
export function IconButton({
  label, size = 'md', tone = 'default', children, className = '', ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; size?: Size; tone?: 'default' | 'danger' | 'active' }) {
  const toneCls = tone === 'danger'
    ? 'text-muted hover:bg-danger/10 hover:text-danger'
    : tone === 'active'
      ? 'bg-primary/15 text-primary hover:bg-primary/20'
      : 'text-muted hover:bg-primary/10 hover:text-primary';
  return (
    <button
      type="button"
      {...rest}
      aria-label={label}
      title={label}
      className={`inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--card-border)] bg-neutral transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 ${size === 'sm' ? 'size-7' : 'size-9'} ${toneCls} ${className}`}
    >
      {children}
    </button>
  );
}