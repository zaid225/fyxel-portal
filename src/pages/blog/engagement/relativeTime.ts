// Locale-aware relative timestamps ("3 hours ago") for blog comments, with no
// new dependency — built on Intl.RelativeTimeFormat. Falls back to an absolute
// localized date for anything older than ~30 days (where "27 days ago" reads
// worse than a real date).

const DIVISIONS: { amount: number; unit: Intl.RelativeTimeFormatUnit }[] = [
  { amount: 60, unit: 'second' },
  { amount: 60, unit: 'minute' },
  { amount: 24, unit: 'hour' },
  { amount: 30, unit: 'day' },
];

export function formatRelativeTime(iso: string, locale: string, now: number = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';

  const diffMs = then - now; // negative for the past
  let duration = diffMs / 1000; // seconds

  for (const division of DIVISIONS) {
    if (Math.abs(duration) < division.amount) {
      const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
      return rtf.format(Math.round(duration), division.unit);
    }
    duration /= division.amount;
  }

  // Older than ~30 days → absolute localized date.
  return new Date(then).toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' });
}
