// Unit tests for the `cn` class-merge helper (T-416 seed; PRD-33 §4).
//
// Why this is the first test: `cn` is the most-imported utility in the
// repo (every shadcn-derived component routes through it) and has the
// simplest pure-function contract. If anything ever breaks the
// clsx + tailwind-merge wiring — Tailwind 4 migration, a wrong version
// bump — these assertions surface it before a single render fails.

import { describe, it, expect } from 'vitest';
import { cn } from '@/lib/utils';

describe('cn()', () => {
  it('joins simple class names', () => {
    expect(cn('px-2', 'py-1')).toBe('px-2 py-1');
  });

  it('skips falsy values without leaving stray whitespace', () => {
    expect(cn('px-2', null, undefined, false, 'py-1')).toBe('px-2 py-1');
  });

  it('resolves conditional object syntax (clsx)', () => {
    expect(cn('text-sm', { 'font-bold': true, hidden: false })).toBe('text-sm font-bold');
  });

  it('flattens array inputs', () => {
    expect(cn(['rounded', 'border'], 'p-4')).toBe('rounded border p-4');
  });

  it('merges conflicting Tailwind utilities (last-wins)', () => {
    // tailwind-merge collapses to the rightmost padding-x utility.
    expect(cn('px-2', 'px-4')).toBe('px-4');
  });

  it('preserves non-conflicting utilities of the same family', () => {
    // Padding axis and direction are independent → no collapse.
    expect(cn('pt-2', 'pb-4')).toBe('pt-2 pb-4');
  });

  it('returns an empty string when given no truthy inputs', () => {
    expect(cn()).toBe('');
    expect(cn(null, undefined, false, '')).toBe('');
  });
});
