// Browser-derived IANA timezone (AUTH-INIT-06).
//
// Forwarded to /api/users/initialize as `timezone` so the user's row is
// created with a real value (e.g. "America/New_York", "Asia/Kolkata")
// instead of a server-derived UTC default. The Time/Date tools (Batch 04+)
// rely on this column for relative-time rendering.
//
// We deliberately do NOT prompt the user to confirm — Intl is reliable
// enough that the silent path is the right tradeoff. The /settings page
// (Batch 04) will let users override.

export function getUserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

// ───────────────────────────────────────────────────────────────────────────
// IANA timezone catalogue + helpers (PRD-10 §6.2 — timezone picker).
//
// The profile form's timezone field is a searchable combobox backed by the
// full IANA zone list. The backend validates the submitted value against
// `Intl.supportedValuesOf('timeZone')` (services/users/profile.ts
// `isValidIanaTimezone`), so the FE's allow-list MUST come from the same
// source to avoid a value the user picks here being rejected on PATCH.
// ───────────────────────────────────────────────────────────────────────────

/**
 * Every IANA timezone the runtime knows about, e.g. `['Africa/Abidjan', …,
 * 'UTC']`. Sorted, de-duplicated. Always includes `'UTC'` even on engines
 * whose `supportedValuesOf` omits it. Returns a minimal fallback list when
 * `Intl.supportedValuesOf` is unavailable.
 */
export function getSupportedTimezones(): string[] {
  let zones: string[] = [];
  try {
    const supported = (
      Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
    ).supportedValuesOf;
    if (typeof supported === 'function') {
      zones = supported('timeZone');
    }
  } catch {
    zones = [];
  }
  if (zones.length === 0) {
    // Engine without supportedValuesOf — degrade to a tiny, always-valid set
    // anchored on the user's own zone so the picker is never empty.
    zones = ['UTC', getUserTimezone()];
  }
  const set = new Set(zones);
  set.add('UTC');
  return [...set].sort((a, b) => a.localeCompare(b));
}

let cachedTimezoneSet: Set<string> | null = null;

/** True when `tz` is a timezone the runtime (and therefore the backend) accepts. */
export function isSupportedTimezone(tz: string): boolean {
  if (!tz) return false;
  // First trust the runtime directly — cheaper than building the full set and
  // matches the backend's `DateTimeFormat({ timeZone })` probe semantics.
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    // RangeError → not a valid zone. Fall through to the catalogue check in
    // case a runtime throws for a zone it nonetheless lists.
  }
  if (!cachedTimezoneSet) cachedTimezoneSet = new Set(getSupportedTimezones());
  return cachedTimezoneSet.has(tz);
}

/**
 * Human label for a zone, e.g. `"America/New_York (GMT-04:00)"`. The offset
 * is computed for "now", so it reflects the zone's *current* DST state. Used
 * only for display in the picker — the stored/submitted value is always the
 * raw IANA id.
 */
export function formatTimezoneLabel(tz: string): string {
  const offset = getTimezoneOffsetLabel(tz);
  return offset ? `${tz} (${offset})` : tz;
}

/** Returns the current `GMT±HH:MM` label for a zone, or '' if it can't be computed. */
export function getTimezoneOffsetLabel(tz: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      timeZoneName: 'longOffset',
    }).formatToParts(new Date());
    const name = parts.find((p) => p.type === 'timeZoneName')?.value ?? '';
    // `longOffset` yields "GMT-04:00"; "GMT" alone means UTC.
    return name === 'GMT' ? 'GMT+00:00' : name;
  } catch {
    return '';
  }
}
