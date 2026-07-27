// Locale-native relative-time formatting for the Domain Valuation hub
// ("Valued" table column + deep-report footer). Every other relative-time
// spot in the app (NotificationBell, useDrafts, useRuns, blog engagement)
// keeps its own small copy rather than sharing one across unrelated feature
// boundaries — this mirrors that convention. Fully Intl-driven (no
// translation keys needed: `Intl.RelativeTimeFormat` localizes the words
// itself for every `SUPPORTED_LANGUAGES` locale).
export function formatRelativeTime(iso: string, language: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const diffMs = t - now;
  const abs = Math.abs(diffMs);
  const rtf = new Intl.RelativeTimeFormat(language, { numeric: 'auto', style: 'narrow' });
  const MIN = 60_000;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;
  if (abs < MIN) return rtf.format(Math.round(diffMs / 1000), 'second');
  if (abs < HOUR) return rtf.format(Math.round(diffMs / MIN), 'minute');
  if (abs < DAY) return rtf.format(Math.round(diffMs / HOUR), 'hour');
  if (abs < 30 * DAY) return rtf.format(Math.round(diffMs / DAY), 'day');
  return new Date(t).toLocaleDateString(language, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** Last DNS label of an ASCII domain (e.g. "example.com" → "com"), used only for the `domain_valued` telemetry event's `tld` prop. Never rendered to the user. */
export function tldOf(asciiDomain: string): string {
  const parts = asciiDomain.split('.');
  return parts[parts.length - 1] ?? '';
}
