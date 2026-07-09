// consumeCurrencyParam — cross-subdomain currency handoff receiver (Task 1).
//
// The landing (fyxel.com) appends `?currency=inr|usd` to its portal CTAs; the
// portal consumes that at bootstrap, persists it to `fyxel.currency`, and
// strips the param. These tests pin the precedence + fail-safe contract.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { consumeCurrencyParam, useCurrency } from './useCurrency';

const KEY = 'fyxel.currency';

function setUrl(path: string) {
  window.history.replaceState({}, '', path);
}

beforeEach(() => {
  window.localStorage.clear();
  setUrl('/');
});

afterEach(() => {
  window.localStorage.clear();
  setUrl('/');
});

describe('consumeCurrencyParam', () => {
  it('persists a lowercase INR param and strips it from the URL', () => {
    setUrl('/pricing?currency=inr');
    consumeCurrencyParam();
    expect(window.localStorage.getItem(KEY)).toBe('INR');
    expect(window.location.search).toBe('');
  });

  it('persists an uppercase USD param', () => {
    setUrl('/pricing?currency=USD');
    consumeCurrencyParam();
    expect(window.localStorage.getItem(KEY)).toBe('USD');
    expect(window.location.search).toBe('');
  });

  it('is case-insensitive and trims whitespace', () => {
    setUrl('/pricing?currency=%20Inr%20');
    consumeCurrencyParam();
    expect(window.localStorage.getItem(KEY)).toBe('INR');
  });

  it('ignores an invalid value but still strips the param', () => {
    setUrl('/pricing?currency=eur');
    consumeCurrencyParam();
    expect(window.localStorage.getItem(KEY)).toBeNull();
    expect(window.location.search).toBe('');
  });

  it('preserves other query params and the hash while stripping currency', () => {
    setUrl('/pricing?foo=bar&currency=inr&baz=1#plans');
    consumeCurrencyParam();
    expect(window.localStorage.getItem(KEY)).toBe('INR');
    expect(window.location.pathname).toBe('/pricing');
    expect(window.location.search).toBe('?foo=bar&baz=1');
    expect(window.location.hash).toBe('#plans');
  });

  it('is a no-op when no currency param is present', () => {
    window.localStorage.setItem(KEY, 'USD');
    setUrl('/pricing?foo=bar');
    consumeCurrencyParam();
    expect(window.localStorage.getItem(KEY)).toBe('USD');
    expect(window.location.search).toBe('?foo=bar');
  });

  it('lets the handoff win over a conflicting geo suggestion', () => {
    // Landing said INR; geo (cf-ipcountry) would suggest USD. The persisted
    // handoff must beat the suggestion — same precedence as an in-app toggle.
    setUrl('/pricing?currency=inr');
    consumeCurrencyParam();
    const { result } = renderHook(() => useCurrency('USD'));
    expect(result.current.currency).toBe('INR');
  });
});
