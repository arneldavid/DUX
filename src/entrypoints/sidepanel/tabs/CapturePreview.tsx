import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { CaptureResult, FieldSource } from '../../../features/capture/types';
import { Tag } from '../../../ui/components';

const SOURCE_LABEL: Record<FieldSource, string> = {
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

/** Collapsible preview of the captured text. */
export function TextPreview({ capture }: { capture: CaptureResult }) {
  const [open, setOpen] = useState(false);
  const words = capture.mainText ? capture.mainText.split(/\s+/).length : 0;
  return (
    <div>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between rounded-xl bg-neutral px-3 py-2 text-left text-xs font-medium"
      >
        <span>
          Captured text · {words.toLocaleString()} words · {SOURCE_LABEL[capture.mainTextSource]}
        </span>
        {open ? <ChevronUp size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
      </button>
      {open && (
        <pre className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-xl bg-field p-3 font-mono text-xs">
          {capture.mainText || 'Nothing found.'}
        </pre>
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

