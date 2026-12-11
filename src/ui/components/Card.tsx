import type { ReactNode } from 'react';

/** Frosted glass card (spec section 13). */
export function Card({ title, children, className = '' }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section
      className={`rounded-[var(--radius-card)] border border-[var(--card-border)] bg-[var(--card)] p-4 shadow-[var(--shadow)] backdrop-blur-md ${className}`}
    >
      {title && <h2 className="mb-3 text-base font-semibold">{title}</h2>}
      {children}
    </section>
  );
}
