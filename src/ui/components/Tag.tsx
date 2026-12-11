const tones = {
  grey: 'bg-neutral text-muted',
  primary: 'bg-primary/15 text-primary',
  success: 'bg-success/15 text-success',
  danger: 'bg-danger/15 text-danger',
  accent: 'bg-accent/20 text-accent',
} as const;

/** Small pill with a coloured dot (spec section 13 status tags). */
export function Tag({ tone = 'grey', children }: { tone?: keyof typeof tones; children: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {children}
    </span>
  );
}
