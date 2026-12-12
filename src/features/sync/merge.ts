/**
 * Two-way merge between the local copy and what was just downloaded from Airtable.
 *
 * Rules (a record is matched by its Airtable record ID, or by DUX's Local ID):
 * - A local record with unsaved changes (syncState not "synced") keeps the local version; it is uploaded afterwards.
 * - Otherwise the Airtable version wins, so edits made in Airtable show up in DUX.
 * - Records that exist only in Airtable are added.
 * - A record that was synced before but is gone from Airtable was deleted there, so it is removed locally
 *   (unless it has unsaved local edits, then it is kept and re-created in Airtable).
 * - Records deleted in DUX but not yet in Airtable (deletedRecordIds) are not brought back.
 * With preferRemote ("Reload from Airtable") the local copy is replaced by Airtable's, discarding unsaved local work.
 */
export interface Syncable {
  id: string;
  airtableRecordId: string | null;
  syncState: 'local-only' | 'synced' | 'pending' | 'error';
}

export interface MergeOptions<T> {
  preferRemote: boolean;
  deletedRecordIds: ReadonlySet<string>;
  /** Rows that exist in Airtable but couldn't be read (e.g. cells cleared by hand); matching local records are kept as they are. */
  unreadableRecordIds?: ReadonlySet<string>;
  /** Combines a matched pair, keeping fields Airtable doesn't store (history, timestamps, icons…). */
  combine: (local: T, remote: T) => T;
  newId: () => string;
}

export interface MergeResult<T> {
  records: T[];
  added: number;
  updated: number;
  removed: number;
}

const comparable = (r: object) => JSON.stringify({ ...r, updatedAt: undefined });

export function mergeRecords<T extends Syncable>(local: T[], remote: T[], opts: MergeOptions<T>): MergeResult<T> {
  const visibleRemote = opts.preferRemote
    ? remote
    : remote.filter((r) => !r.airtableRecordId || !opts.deletedRecordIds.has(r.airtableRecordId));
  const byRecordId = new Map(visibleRemote.filter((r) => r.airtableRecordId).map((r) => [r.airtableRecordId as string, r]));
  const byLocalId = new Map(visibleRemote.map((r) => [r.id, r]));
  const used = new Set<T>();
  const out: T[] = [];
  let updated = 0;
  let removed = 0;

  for (const l of local) {
    const pending = !opts.preferRemote && l.syncState !== 'synced';
    const r = (l.airtableRecordId ? byRecordId.get(l.airtableRecordId) : undefined) ?? byLocalId.get(l.id);
    if (r && !used.has(r)) {
      used.add(r);
      if (pending) {
        out.push({ ...l, airtableRecordId: r.airtableRecordId });
      } else {
        const next = opts.combine(l, r);
        if (comparable(next) !== comparable(l)) updated += 1;
        out.push(next);
      }
      continue;
    }
    if (l.airtableRecordId && opts.unreadableRecordIds?.has(l.airtableRecordId)) {
      // The row is still in Airtable, it just couldn't be read: never treat that as a deletion.
      out.push(l);
      continue;
    }
    if (pending) {
      // Never uploaded yet, or deleted in Airtable while edited here: keep it and (re-)create it in Airtable.
      out.push(l.airtableRecordId ? { ...l, airtableRecordId: null } : l);
      continue;
    }
    removed += 1;
  }

  const ids = new Set(out.map((r) => r.id));
  let added = 0;
  for (const r of visibleRemote) {
    if (used.has(r)) continue;
    const record = ids.has(r.id) ? { ...r, id: opts.newId() } : r;
    ids.add(record.id);
    out.push(record);
    added += 1;
  }
  return { records: out, added, updated, removed };
}

export interface ReconcileResult<T> {
  records: T[];
  /** Airtable record IDs created by this sync for records the user deleted meanwhile: delete them on the next sync. */
  orphanRecordIds: string[];
}

/**
 * A sync takes a few seconds. Applies its result to the list as it is *now*, so nothing done meanwhile is lost:
 * - records unchanged since the snapshot take the sync's version (or disappear if the sync removed them);
 * - records edited or added during the sync stay as they are now (they are sent on the next sync),
 *   only picking up the Airtable record ID the sync may have just created for them;
 * - records deleted during the sync stay deleted.
 */
export function reconcile<T extends Syncable>(snapshot: T[], current: T[], result: T[]): ReconcileResult<T> {
  const before = new Map(snapshot.map((r) => [r.id, JSON.stringify(r)]));
  const synced = new Map(result.map((r) => [r.id, r]));
  const currentIds = new Set(current.map((r) => r.id));
  const out: T[] = [];
  for (const c of current) {
    const s = synced.get(c.id);
    if (before.get(c.id) === JSON.stringify(c)) {
      if (s) out.push(s);
      continue;
    }
    out.push(s && !c.airtableRecordId && s.airtableRecordId ? { ...c, airtableRecordId: s.airtableRecordId } : c);
  }
  const orphanRecordIds: string[] = [];
  for (const s of result) {
    if (currentIds.has(s.id)) continue;
    if (before.has(s.id)) {
      // Deleted here during the sync.
      if (s.airtableRecordId) orphanRecordIds.push(s.airtableRecordId);
      continue;
    }
    out.push(s);
  }
  return { records: out, orphanRecordIds };
}
