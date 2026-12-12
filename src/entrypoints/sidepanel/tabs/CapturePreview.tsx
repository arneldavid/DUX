import type { FieldSource } from '../../../features/capture/types';
import { Tag } from '../../../ui/components';

export const SOURCE_LABEL: Record<FieldSource, string> = {
  selector: 'from the page',
  layout: 'from the page layout',
  structured: 'from page data',
  fallback: 'best guess',
  ai: 'AI',
  none: 'not found',
};

/** A labelled, editable field that shows where its value came from, so broken selectors are easy to spot. */
export function FieldRow({
  label, value, onChange, source, multiline,
}: { label: string; value: string; onChange: (v: string) => void; source?: FieldSource; multiline?: boolean }) {
  const id = `f-${label.replace(/\W+/g, '-').toLowerCase()}`;
  const cls = 'w-full rounded-xl bg-field px-3 text-sm outline-none focus:ring-2 focus:ring-primary placeholder:text-muted';
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <label htmlFor={id} className="text-xs font-medium text-muted">{label}</label>
        {source && <span className={`text-xs ${source === 'none' ? 'text-accent' : 'text-muted'}`}>{SOURCE_LABEL[source]}</span>}
      </div>
      {multiline ? (
        <textarea id={id} value={value} onChange={(e) => onChange(e.target.value)} rows={3} className={`${cls} py-2`} />
      ) : (
        <input id={id} value={value} onChange={(e) => onChange(e.target.value)} className={`${cls} h-10`} />
      )}
    </div>
  );
}

export function Warnings({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <ul role="status" className="flex flex-col gap-1">
      {items.map((w) => (
        <li key={w} className="rounded-xl bg-accent/15 px-3 py-2 text-xs text-ink">
          <Tag tone="accent">Heads up</Tag> <span className="ml-1">{w}</span>
        </li>
      ))}
    </ul>
  );
}

