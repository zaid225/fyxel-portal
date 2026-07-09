// Shared minor-unit money formatter for billing/pricing surfaces (PRD-07).
//
// Renders a MINOR-unit amount (paise / cents) as a localized currency string
// via Intl.NumberFormat, so every money surface shows amounts one way. Replaces
// five copy-pasted `money()` / `formatMoney()` helpers that disagreed on paise
// display ("₹149.00" in the transactions table vs "₹149" in the CreditsCard
// directly above it) and never grouped digits (₹12000 instead of ₹12,000 on an
// INR-first product).
//
// Policy — INR whole-rupee: Indian pricing is quoted in whole rupees, so when an
// INR amount has no paise (minor % 100 === 0) we drop the ".00". Fractional INR
// (e.g. a prorated ₹149.50) keeps two decimals so we never hide paise that
// actually exist. USD (and any other currency) always shows its standard 2
// decimals. Grouping and the currency symbol follow the active locale, so hi-IN
// gets lakh grouping (₹1,49,000) while en-US gets ₹149,000.
//
// NOT for india-tool outputs: the `inr()` helpers in src/pages/tools/india/*
// format MAJOR-unit calculator results, not billing money — leave those alone.
import i18next from 'i18next';

/**
 * Format a minor-unit amount (paise / cents) as a localized currency string.
 *
 * @param minor    Amount in the currency's minor unit (e.g. 14900 = ₹149.00).
 * @param currency ISO-4217 code ('INR', 'USD', …).
 * @param locale   BCP-47 tag; defaults to the active i18n language (falls back
 *                 to 'en-US' before i18next has initialized, e.g. in unit tests).
 */
export function formatMoney(
  minor: number,
  currency: string,
  locale: string = i18next.language || 'en-US',
): string {
  const wholeRupees = currency === 'INR' && minor % 100 === 0;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    ...(wholeRupees ? { maximumFractionDigits: 0 } : {}),
  }).format(minor / 100);
}
