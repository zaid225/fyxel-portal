// Unit tests for the `resolveCategoryIcon` registry-lookup helper
// (T-416 portal-slice extension; PRD-33 §4 + §9.1).
//
// Why these specs exist
// ────────────────────────────────────────────────────────────────────────
// `lib/category-icons.ts` is the single point that translates the
// backend `tool_categories.icon` enum (a free-form string column today)
// into a concrete lucide-react component. Three pages depend on it
// (`/tools`, `/tools/[category]`, `/tools/[category]/[slug]`) plus a
// near-duplicate lookup inside `components/layout/Sidebar.tsx` (the
// duplication is intentional per the file's leading comment — kept
// tree-shake-friendly).
//
// The contract is small but load-bearing: if the backend ever adds a
// new enum value, the FE must either render the mapped icon OR fall
// back to `Box`. A silent crash (e.g. `undefined` as a JSX type) would
// blow up category cards repo-wide. These specs pin:
//
//   - every name listed in the in-file `CATEGORY_ICONS` map resolves
//     to its specific lucide component (no accidental ImageIcon ↔
//     FileImage swaps if the alphabetical sort ever drifts);
//   - the lookup is case-sensitive ('image' ≠ 'Image');
//   - all three "no value" cases (`null`, `undefined`, `''`) fall back
//     to `Box`, not to one of the mapped icons;
//   - an unknown string falls back to `Box`;
//   - the returned value is always a *renderable* React component
//     (function or forwardRef object), never `undefined` — guards the
//     JSX `<Icon />` site at every consumer.
//
// The set of mapped names mirrors the keys the backend currently emits
// from the `tool_categories.icon` column; when that set grows, add a
// row to the table-driven block below in the same PR.

import { describe, expect, it } from 'vitest';
import {
  Box,
  Braces,
  Code2,
  FileImage,
  FileText,
  Image as ImageIcon,
  Sparkles,
  Type,
  Video,
  type LucideIcon,
} from 'lucide-react';
import { resolveCategoryIcon } from '@/lib/category-icons';

describe('resolveCategoryIcon()', () => {
  // ─────────────────────────────────────────────────────────────────
  // Mapped names — exact identity per the in-file CATEGORY_ICONS map.
  // Table-driven so a future addition is a one-line change here too.
  // ─────────────────────────────────────────────────────────────────
  const mapped: ReadonlyArray<readonly [name: string, icon: LucideIcon]> = [
    ['Type', Type],
    ['Braces', Braces],
    ['Code2', Code2],
    ['Image', ImageIcon],
    ['FileImage', FileImage],
    ['FileText', FileText],
    ['Sparkles', Sparkles],
    ['Video', Video],
  ];

  it.each(mapped)('maps backend name %q to its lucide component', (name, icon) => {
    expect(resolveCategoryIcon(name)).toBe(icon);
  });

  it('preserves the Image → ImageIcon rename (backend emits "Image", FE imports lucide `Image as ImageIcon`)', () => {
    // Pinning the rename specifically: if a future refactor drops the
    // alias and re-uses the global `Image` identifier, the assertion
    // still holds because `ImageIcon` in this test imports the same
    // lucide export. The spec name documents the original intent.
    expect(resolveCategoryIcon('Image')).toBe(ImageIcon);
  });

  // ─────────────────────────────────────────────────────────────────
  // Falsy / empty input — falls back to `Box`.
  // The implementation guards with `if (!name)` so all three falsy
  // string-ish values land in the same branch, but pin each one so a
  // future refactor that switches to e.g. `name == null` does not
  // silently flip empty-string behaviour.
  // ─────────────────────────────────────────────────────────────────
  it('returns Box for null', () => {
    expect(resolveCategoryIcon(null)).toBe(Box);
  });

  it('returns Box for undefined', () => {
    expect(resolveCategoryIcon(undefined)).toBe(Box);
  });

  it('returns Box for the empty string', () => {
    // `''` is falsy so the early-return path catches it before the
    // map lookup. Pinned because a future "trim then look up" refactor
    // could accidentally allow `''` to reach the lookup and still
    // return Box via the `?? Box` fallback — same outcome but via a
    // different path. Either is acceptable; this spec just documents
    // the current path.
    expect(resolveCategoryIcon('')).toBe(Box);
  });

  // ─────────────────────────────────────────────────────────────────
  // Unknown / mistyped names — fall back to `Box` via `?? Box`.
  // ─────────────────────────────────────────────────────────────────
  it('returns Box for a name that is not in the registry', () => {
    expect(resolveCategoryIcon('NotARealCategory')).toBe(Box);
  });

  it('is case-sensitive — lowercase "image" is NOT the mapped key', () => {
    // The backend enum is PascalCase; matching `lib/category-icons.ts`'s
    // map exactly. If the backend ever switches case, the FE map must
    // update in lockstep; this spec catches a silent drift.
    expect(resolveCategoryIcon('image')).toBe(Box);
    expect(resolveCategoryIcon('IMAGE')).toBe(Box);
  });

  it('does not match whitespace-padded names', () => {
    // The lookup does no trimming — pinned so a "be lenient" refactor
    // is a deliberate change, not an accident.
    expect(resolveCategoryIcon(' Image')).toBe(Box);
    expect(resolveCategoryIcon('Image ')).toBe(Box);
  });

  // ─────────────────────────────────────────────────────────────────
  // Type guarantee — the return is always a *renderable* value.
  // Consumers do `const Icon = resolveCategoryIcon(...)` then `<Icon />`.
  // If the helper ever returned `undefined` (e.g. a removed `?? Box`),
  // React would throw "type is invalid". Pin the shape directly so
  // the failure surfaces in a unit test, not a page render.
  // ─────────────────────────────────────────────────────────────────
  it('always returns a renderable React component (never undefined/null)', () => {
    const samples: ReadonlyArray<string | null | undefined> = [
      'Type',
      'Braces',
      'NotAKey',
      '',
      null,
      undefined,
    ];
    for (const s of samples) {
      const Icon = resolveCategoryIcon(s);
      expect(Icon).toBeDefined();
      expect(Icon).not.toBeNull();
      // Lucide icons are `forwardRef` objects: typeof === 'object',
      // with a `$$typeof` symbol. Some lucide builds expose function
      // components instead; accept either to stay version-tolerant.
      const kind = typeof Icon;
      expect(kind === 'function' || kind === 'object').toBe(true);
    }
  });

  // ─────────────────────────────────────────────────────────────────
  // Determinism — same input → same output across calls (no
  // module-scope mutation, no per-call factory).
  // ─────────────────────────────────────────────────────────────────
  it('returns referentially-identical components across repeated calls', () => {
    const a = resolveCategoryIcon('Sparkles');
    const b = resolveCategoryIcon('Sparkles');
    expect(a).toBe(b);

    const fallbackA = resolveCategoryIcon('does-not-exist');
    const fallbackB = resolveCategoryIcon(null);
    // All "no match" paths route to the same Box reference.
    expect(fallbackA).toBe(fallbackB);
    expect(fallbackA).toBe(Box);
  });
});
