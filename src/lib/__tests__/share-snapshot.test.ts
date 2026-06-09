// Tests for the share-snapshot seam (SHARING-01 "blank shares" fix):
//   - the module-level run registry (record / read / clear)
//   - the sanitize + size-guard pipeline (heavy/binary stripping, budget drop)

import { describe, it, expect, beforeEach } from 'vitest';
import {
  recordToolRun,
  getToolRunSnapshot,
  clearToolRunSnapshot,
  sanitizeSnapshot,
  SNAPSHOT_BYTE_BUDGET,
  __resetToolRunRegistry,
  type OmittedFieldNote,
} from '@/lib/sharing/share-snapshot';

const KEY = '/tools/text/case-converter';

function byteLen(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

describe('run registry', () => {
  beforeEach(() => __resetToolRunRegistry());

  it('records and reads the last run for a tool', () => {
    expect(getToolRunSnapshot(KEY)).toBeNull();
    recordToolRun(KEY, { inputSnapshot: { text: 'hi' }, outputSnapshot: { text: 'HI' } });
    expect(getToolRunSnapshot(KEY)).toEqual({
      inputSnapshot: { text: 'hi' },
      outputSnapshot: { text: 'HI' },
    });
  });

  it('keeps only the most recent run per tool', () => {
    recordToolRun(KEY, { outputSnapshot: { v: 1 } });
    recordToolRun(KEY, { outputSnapshot: { v: 2 } });
    expect(getToolRunSnapshot(KEY)?.outputSnapshot).toEqual({ v: 2 });
  });

  it('clears a recorded run', () => {
    recordToolRun(KEY, { outputSnapshot: { v: 1 } });
    clearToolRunSnapshot(KEY);
    expect(getToolRunSnapshot(KEY)).toBeNull();
  });

  it('is a no-op for an empty key (never pollutes the registry)', () => {
    recordToolRun('', { outputSnapshot: { v: 1 } });
    expect(getToolRunSnapshot('')).toBeNull();
  });
});

describe('sanitizeSnapshot', () => {
  it('passes through small textual snapshots untouched', () => {
    const out = sanitizeSnapshot({
      inputSnapshot: { text: 'hello' },
      outputSnapshot: { text: 'HELLO' },
    });
    expect(out.inputSnapshot).toEqual({ text: 'hello' });
    expect(out.outputSnapshot).toEqual({ text: 'HELLO' });
    expect(out.dropped).toEqual([]);
  });

  it('replaces a data: URL with a binary descriptor (never embeds the bytes)', () => {
    const dataUrl = `data:video/mp4;base64,${'A'.repeat(50_000)}`;
    const out = sanitizeSnapshot({ outputSnapshot: { data_url: dataUrl } });
    const field = (out.outputSnapshot as { data_url: OmittedFieldNote }).data_url;
    expect(field.note).toBe('omitted');
    expect(field.reason).toBe('binary');
    expect(field.approxBytes).toBeGreaterThan(40_000);
    expect(out.dropped).toEqual([]);
  });

  it('replaces an over-long plain string with a too-large descriptor', () => {
    const big = 'x'.repeat(10_000);
    const out = sanitizeSnapshot({ outputSnapshot: { blob: big } });
    const field = (out.outputSnapshot as { blob: OmittedFieldNote }).blob;
    expect(field.note).toBe('omitted');
    expect(field.reason).toBe('too-large');
  });

  it('drops the larger snapshot when the combined size still exceeds the budget', () => {
    // Build an output that survives per-field stripping (many small fields)
    // but is collectively over the budget; inputs stay small.
    const fields: Record<string, string> = {};
    for (let i = 0; i < 20_000; i++) fields[`k${i}`] = 'v';
    const out = sanitizeSnapshot({
      inputSnapshot: { text: 'keep me' },
      outputSnapshot: fields,
    });
    expect(out.dropped).toContain('output');
    expect(out.inputSnapshot).toEqual({ text: 'keep me' });
    expect(out.outputSnapshot).toBeUndefined();
    expect(byteLen(out.inputSnapshot) + byteLen(out.outputSnapshot)).toBeLessThanOrEqual(
      SNAPSHOT_BYTE_BUDGET,
    );
  });

  it('guarantees the final combined payload is within the budget', () => {
    const fields: Record<string, string> = {};
    for (let i = 0; i < 50_000; i++) fields[`k${i}`] = 'value';
    const out = sanitizeSnapshot({ inputSnapshot: fields, outputSnapshot: fields });
    const combined = byteLen(out.inputSnapshot) + byteLen(out.outputSnapshot);
    expect(combined).toBeLessThanOrEqual(SNAPSHOT_BYTE_BUDGET);
  });

  it('carries title + summary through untouched', () => {
    const out = sanitizeSnapshot({ title: 'My run', summary: 'a result' });
    expect(out.title).toBe('My run');
    expect(out.summary).toBe('a result');
  });
});
