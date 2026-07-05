// SnapshotView — readable renderer for a tool run's input/output snapshot.
//
// Shared by the share viewer (`/s/:code`) and the per-tool history panel. A
// snapshot is `unknown` (tools record arbitrary JSON; the backend may default
// an absent snapshot to `{}`). This renders it the way a human wants to read it:
//   - null / undefined / empty object / empty array  → treated as "no content"
//     (callers use `hasSnapshotContent` to decide whether to show a card at all,
//     so an empty snapshot never renders as a literal "{}").
//   - strings / numbers / booleans                    → plain text
//   - the sanitizer's `{ note: 'omitted' }` descriptor → a small chip
//   - nested objects / arrays                          → pretty JSON
//   - a top-level record                               → a labelled field list

import { Badge } from '@/components/ui/badge';

/** Is there anything meaningful to show for this snapshot value? */
export function hasSnapshotContent(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value as object).length > 0;
  return true; // number / boolean
}

/**
 * Is there anything a restore could actually APPLY? Stricter than
 * `hasSnapshotContent`: the sanitizer's `{ note: 'omitted' }` descriptors are
 * showable (as chips) but not restorable — an input that is nothing but
 * descriptors (e.g. an image tool's `{ image: <omitted binary> }`) must not
 * offer a Restore button that dead-clicks, nor claim "restored" on a draft.
 */
export function hasRestorableContent(value: unknown): boolean {
  if (typeof value === 'string') return value.length > 0;
  if (typeof value === 'number' || typeof value === 'boolean') return true;
  if (Array.isArray(value)) return value.some(hasRestorableContent);
  if (value !== null && typeof value === 'object') {
    if ((value as { note?: unknown }).note === 'omitted') return false;
    return Object.values(value as Record<string, unknown>).some(hasRestorableContent);
  }
  return false;
}

/** A sanitizer "omitted" descriptor (binary / too-large field). */
function asOmittedNote(value: unknown): { reason: string; approxBytes?: number } | null {
  if (value && typeof value === 'object' && (value as { note?: unknown }).note === 'omitted') {
    const v = value as { reason?: unknown; approxBytes?: unknown };
    return {
      reason: typeof v.reason === 'string' ? v.reason : 'omitted',
      approxBytes: typeof v.approxBytes === 'number' ? v.approxBytes : undefined,
    };
  }
  return null;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Render a single field value: text for primitives, chip for omitted, JSON otherwise. */
function SnapshotValue({ value }: { value: unknown }) {
  const omitted = asOmittedNote(value);
  if (omitted) {
    const size = formatBytes(omitted.approxBytes);
    return (
      <Badge variant="secondary" className="font-normal">
        {omitted.reason === 'binary'
          ? `Binary content${size ? ` (${size})` : ''} — open the tool to view`
          : `Large content${size ? ` (${size})` : ''} omitted`}
      </Badge>
    );
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return <p className="whitespace-pre-wrap break-words text-sm">{String(value)}</p>;
  }
  return (
    <pre className="max-h-72 overflow-auto rounded-md border bg-muted/30 p-3 text-xs font-mono whitespace-pre-wrap">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

/**
 * Render a snapshot. Top-level records become a labelled field list; anything
 * else (a bare string/array a tool happened to store) renders as one value.
 */
export function SnapshotView({ value, testid }: { value: unknown; testid?: string }) {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) =>
      hasSnapshotContent(v),
    );
    return (
      <dl className="space-y-3" data-testid={testid}>
        {entries.map(([key, v]) => (
          <div key={key} className="space-y-1">
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {key.replace(/[_-]+/g, ' ')}
            </dt>
            <dd>
              <SnapshotValue value={v} />
            </dd>
          </div>
        ))}
      </dl>
    );
  }
  return (
    <div data-testid={testid}>
      <SnapshotValue value={value} />
    </div>
  );
}
