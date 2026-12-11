import type { ReactNode } from 'react';
import { Card } from '../../../ui/components';

/** Friendly one-line empty state used by tabs that arrive in later milestones. */
export function Placeholder({ title, icon, children }: { title: string; icon: ReactNode; children: string }) {
  return (
    <Card className="mt-2 text-center">
      <div className="mx-auto mb-2 flex size-10 items-center justify-center rounded-full bg-primary/15 text-primary">{icon}</div>
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-muted">{children}</p>
    </Card>
  );
}
