// useCurrency — pick INR vs USD for pricing display.
//
// Priority: explicit user override (localStorage) > geo suggestion from the
// plans API (Cloudflare cf-ipcountry) > 'USD' default. The toggle persists so a
// returning visitor keeps their choice.
import { useCallback, useEffect, useState } from 'react';
import type { Currency } from '@/lib/billingApi';

const KEY = 'nexvert.currency';

function read(): Currency | null {
  if (typeof window === 'undefined') return null;
  const v = window.localStorage.getItem(KEY);
  return v === 'INR' || v === 'USD' ? v : null;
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
