// USD money formatting for the Domain Valuation hub.
//
// Why not the shared `formatMoney` (`@/lib/format-money.ts`): that helper
// expects MINOR-unit amounts (paise/cents) because every OTHER money surface
// in the app (billing, credits, transactions) stores minor units. The domain
// appraisal API (`POST /api/domains/value`) returns `auction_usd` /
// `marketplace_usd` / `brokerage_usd` as MAJOR-unit floats straight from the
// valuation model (e.g. `1284.5`, not `128450`) — feeding those through
// `formatMoney` would silently divide every figure by 100. This module is a
// small, single-purpose formatter for exactly this (major-unit, USD-only)
// surface.
import i18next from 'i18next';

/**
 * Static display-only USD→INR approximation for the secondary "≈₹X" line
 * under each USD figure. NOT a live FX rate and never used for billing —
 * purely so an INR-first user gets an intuitive sense of scale next to the
 * authoritative USD number. Revisit if this drifts far enough to mislead.
 */
export const INR_PER_USD = 84;

function activeLocale(locale?: string): string {
  return locale ?? i18next.language ?? 'en-US';
}

/** Formats a major-unit USD amount. Whole dollars drop the ".00"; fractional amounts keep 2 decimals. */
export function formatUsd(amount: number, locale?: string): string {
  const whole = Number.isInteger(amount);
  return new Intl.NumberFormat(activeLocale(locale), {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: whole ? 0 : 2,
    minimumFractionDigits: whole ? 0 : 2,
  }).format(amount);
}

/** Formats the display-only "≈₹X" approximation of a major-unit USD amount, whole rupees (no paise). */
export function formatInrApprox(usdAmount: number, locale?: string): string {
  return new Intl.NumberFormat(activeLocale(locale), {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(usdAmount * INR_PER_USD);
}
