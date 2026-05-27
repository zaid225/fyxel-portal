# Nexvert app — scripts

## `themes:sync` (sync-tweakcn-themes.mjs)

Pulls themes from [tweakcn.com](https://tweakcn.com)'s public registry into
the local catalog.

### Usage

1. Browse https://tweakcn.com/community, click into themes you like.
2. From each theme URL (`/themes/cmlh…`), copy the id into
   [`scripts/theme-ids.txt`](./theme-ids.txt) — one per line, comments with `#`.
3. Run:
   ```bash
   pnpm themes:sync
   ```
4. Commit the regenerated [`src/lib/themes/tweakcn-themes.generated.ts`](../src/lib/themes/tweakcn-themes.generated.ts).

The generator never overwrites the hand-curated
[`src/lib/themes/tweakcn-themes.ts`](../src/lib/themes/tweakcn-themes.ts).
Curated entries with the same id always win at runtime (see
[`src/lib/themes/index.ts`](../src/lib/themes/index.ts)).

### How discovery works

Tweakcn's bulk listing endpoint (`/api/v1/themes`) requires an account, so
we can't dump every theme anonymously. Individual themes at
`/r/themes/{id}` are public, so we maintain a curated id list and fetch
each one. That's also a feature, not a bug — the dropdown's UX gets worse
past ~50 themes.

### Failure modes

- Missing id → warning, skipped, rest of the run continues.
- Network error → warning per id, rest continues.
- Invalid cuid format → warning, skipped.
- Empty `theme-ids.txt` → writes an empty `.generated.ts` so the build
  never breaks.
