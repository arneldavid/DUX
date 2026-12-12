import type { ReactNode } from 'react';

/** Frosted glass card (spec section 13). `step` shows a numbered badge, `action` sits at the top right. */
export function Card({
  title, step, optional, subtitle, action, children, className = '',
}: {
  title?: string;
  step?: number;
  optional?: boolean;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-[var(--radius-card)] border border-[var(--card-border)] bg-[var(--card)] p-4 shadow-[var(--shadow)] backdrop-blur-md ${className}`}
    >
      {title && (
        <header className="mb-3 flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2.5">
            {step !== undefined && (
              <span className="mt-px flex size-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-secondary text-xs font-semibold text-white shadow-sm" aria-hidden>
                {step}
              </span>
            )}
            <div className="min-w-0">
              <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold leading-6">
                {title}
                {optional && <span className="rounded-full bg-neutral px-2 py-px text-[11px] font-medium text-muted">Optional</span>}
              </h2>
              {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
            </div>
          </div>
          {action && <div className="flex shrink-0 items-center gap-1.5">{action}</div>}
        </header>
      )}
      {children}
    </section>
  );
}