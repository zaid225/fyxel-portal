// useCurrency — pick INR vs USD for pricing display.
//
// Priority: explicit user override (localStorage) > geo suggestion from the
// plans API (Cloudflare cf-ipcountry) > 'USD' default. The toggle persists so a
// returning visitor keeps their choice.
import { useCallback, useEffect, useState } from 'react';
import type { Currency } from '@/lib/billingApi';

const KEY = 'fyxel.currency';
const PARAM = 'currency';

function read(): Currency | null {
  if (typeof window === 'undefined') return null;
  const v = window.localStorage.getItem(KEY);
  return v === 'INR' || v === 'USD' ? v : null;
}

/**
 * Cross-subdomain currency handoff (landing → portal).
 *
 * The landing site (fyxel.com) and this app (app.fyxel.com) are separate
 * origins, so the shared `fyxel.currency` localStorage key does NOT carry
 * across. The landing appends `?currency=inr|usd` to its portal CTA links; we
 * honour that here on first load. An explicit param is treated exactly like an
 * in-app toggle: it persists to `fyxel.currency` and therefore WINS over the
 * geo suggestion (see `read()` precedence — localStorage beats `suggested`).
 * The param is then stripped from the URL so it neither sticks on refresh nor
 * leaks into shared/bookmarked links.
 *
 * Fail-safe: any value that isn't INR/USD (case-insensitive) is ignored (not
 * persisted) but still stripped, since `?currency=` is purely our handoff
 * channel and a junk value should never linger in the address bar.
 *
 * MUST run once at app bootstrap, BEFORE React renders any pricing surface, so
 * `useCurrency`'s initial `read()` already sees the persisted choice (no flash
 * of the geo-suggested currency). Wired from `main.tsx`.
 */
export function consumeCurrencyParam(): void {
  if (typeof window === 'undefined' || !window.location) return;

  const url = new URL(window.location.href);
  const raw = url.searchParams.get(PARAM);
  if (raw === null) return; // nothing to consume — avoid a needless history write

  const normalized = raw.trim().toUpperCase();
  if (normalized === 'INR' || normalized === 'USD') {
    try {
      window.localStorage.setItem(KEY, normalized);
    } catch {
      // localStorage can throw in strict-privacy modes; the param is stripped
      // below regardless, so we simply fall back to the geo suggestion.
    }
  }

  // Strip the handoff param (valid or not) while preserving path, other query
  // params, and hash. Runs before BrowserRouter mounts, so replaceState is safe.
  url.searchParams.delete(PARAM);
  const query = url.searchParams.toString();
  const next = `${url.pathname}${query ? `?${query}` : ''}${url.hash}`;
  try {
    window.history.replaceState(window.history.state, '', next);
  } catch {
    // replaceState can throw on exotic/opaque origins; a lingering param is
    // harmless (already consumed), so swallow.
  }
}

export function useCurrency(suggested?: Currency) {
  const [currency, setCurrencyState] = useState<Currency>(() => read() ?? suggested ?? 'USD');

  // Adopt the geo suggestion once it arrives, unless the user already chose.
  useEffect(() => {
    if (suggested && !read()) setCurrencyState(suggested);
  }, [suggested]);

  const setCurrency = useCallback((c: Currency) => {
    setCurrencyState(c);
    if (typeof window !== 'undefined') window.localStorage.setItem(KEY, c);
  }, []);

  return { currency, setCurrency };
}
