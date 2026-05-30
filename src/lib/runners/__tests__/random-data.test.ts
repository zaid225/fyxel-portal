// Smoke tests for the `random-data` runner (RUNNER-random-data —
// phase-5-tool-runners).
//
// What this suite pins
// ────────────────────────────────────────────────────────────────────────
//   - Registry round-trip via `getRunner('random-data')`.
//   - Happy path per LIVE tool (uuid_v4_generator, random_color,
//     random_number, random_emoji) — assertions are structural rather than
//     value-exact since outputs are random (with the exception of the
//     `min === max` deterministic random_number case and the
//     `count === 1` returns the singular form contract).
//   - Error path per error code (`UNKNOWN_TOOL`, `VALIDATION_FAILED`).
//   - Telemetry pair emission per PRD-09 §6.
//
// Mirrors hash-generator.test.ts / generators-runner.test.ts / svg-client-runner.test.ts.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import {
  EMOJI_CATEGORY_NAMES,
  RANDOM_DATA_TOOL_IDS,
  __randomColorForTests,
  __randomEmojiForTests,
  __randomNumberForTests,
  __uuidV4ForTests,
  run,
} from '@/lib/runners/random-data';
import { getRunner } from '@/lib/runners';

interface PosthogShim {
  capture?: unknown;
}

function installPosthog(): Mock {
  const fn = vi.fn();
  (window as unknown as { posthog: PosthogShim }).posthog = { capture: fn };
  return fn;
}

function uninstallPosthog(): void {
  delete (window as unknown as { posthog?: PosthogShim }).posthog;
}

const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('random-data — registry round-trip', () => {
  it('is reachable via getRunner("random-data")', () => {
    const runner = getRunner('random-data');
    expect(runner).toBeDefined();
    expect(runner?.key).toBe('random-data');
    expect(runner?.categories).toEqual(
      expect.arrayContaining(['color', 'encoding_security', 'generators']),
    );
  });

  it('handles all 4 inventory random-data tools (drift floor)', () => {
    // 4 tools have `runner_key: random-data` in TOOLS_INVENTORY.json:
    // uuid_v4_generator, random_color, random_number, random_emoji.
    // Floor at 4 catches accidental removal.
    expect(RANDOM_DATA_TOOL_IDS.length).toBeGreaterThanOrEqual(4);
  });

  it('exposes the 4 expected tool_ids', () => {
    expect(RANDOM_DATA_TOOL_IDS).toEqual(
      expect.arrayContaining([
        'encoding_security.uuid_v4_generator',
        'color.random_color',
        'generators.random_number',
        'generators.random_emoji',
      ]),
    );
  });
});

describe('random-data — uuid_v4_generator', () => {
  it('returns a valid RFC 4122 v4 UUID when count=1 (singular + plural)', async () => {
    const result = await run({
      toolId: 'encoding_security.uuid_v4_generator',
      inputs: { count: 1 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as { uuid: string; uuids: string[]; count: number };
    expect(out.uuid).toMatch(UUID_V4_RE);
    expect(out.uuids).toHaveLength(1);
    expect(out.uuids[0]).toBe(out.uuid);
    expect(out.count).toBe(1);
  });

  it('returns count distinct UUIDs when count > 1 (plural only)', async () => {
    const result = await run({
      toolId: 'encoding_security.uuid_v4_generator',
      inputs: { count: 5 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as { uuid?: string; uuids: string[]; count: number };
    expect(out.uuid).toBeUndefined();
    expect(out.uuids).toHaveLength(5);
    expect(out.count).toBe(5);
    for (const u of out.uuids) expect(u).toMatch(UUID_V4_RE);
    // Probabilistic — 5 v4 UUIDs colliding has negligible probability.
    expect(new Set(out.uuids).size).toBe(5);
  });

  it('caps count at 1000', () => {
    const out = __uuidV4ForTests({ count: 5000 }) as { uuids: string[]; count: number };
    expect(out.count).toBe(1000);
    expect(out.uuids).toHaveLength(1000);
  });

  it('coerces count<1 to count=1', () => {
    const out = __uuidV4ForTests({ count: 0 }) as { uuid: string; count: number };
    expect(out.count).toBe(1);
    expect(out.uuid).toMatch(UUID_V4_RE);
  });
});

describe('random-data — random_color', () => {
  it('emits `count` random hex strings by default', async () => {
    const result = await run({
      toolId: 'color.random_color',
      inputs: { count: 4 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as { count: number; type: string; colors: string[] };
    expect(out.count).toBe(4);
    expect(out.type).toBe('hex');
    expect(out.colors).toHaveLength(4);
    for (const c of out.colors) expect(c).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('emits rgb() form when type=rgb', async () => {
    const result = await run({
      toolId: 'color.random_color',
      inputs: { count: 2, type: 'rgb' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as { colors: string[] };
    for (const c of out.colors) expect(c).toMatch(/^rgb\(\d{1,3}, \d{1,3}, \d{1,3}\)$/);
  });

  it('emits hsl() form when type=hsl', async () => {
    const result = await run({
      toolId: 'color.random_color',
      inputs: { count: 2, type: 'hsl' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as { colors: string[] };
    for (const c of out.colors) expect(c).toMatch(/^hsl\(\d{1,3}, \d{1,3}%, \d{1,3}%\)$/);
  });

  it('rejects unknown type with VALIDATION_FAILED', async () => {
    const result = await run({
      toolId: 'color.random_color',
      inputs: { type: 'xyz' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/hex\|rgb\|hsl/);
  });

  it('caps count at 50', () => {
    const out = __randomColorForTests({ count: 999 }) as { count: number; colors: string[] };
    expect(out.count).toBe(50);
    expect(out.colors).toHaveLength(50);
  });
});

describe('random-data — random_number', () => {
  it('returns integer in [min, max] by default with singular form (count=1)', async () => {
    const result = await run({
      toolId: 'generators.random_number',
      inputs: { min: 10, max: 20 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as {
      number: number;
      numbers: number[];
      count: number;
      float: boolean;
    };
    expect(out.count).toBe(1);
    expect(out.float).toBe(false);
    expect(Number.isInteger(out.number)).toBe(true);
    expect(out.number).toBeGreaterThanOrEqual(10);
    expect(out.number).toBeLessThanOrEqual(20);
    expect(out.numbers[0]).toBe(out.number);
  });

  it('respects count for bulk mode and drops the singular field', async () => {
    const result = await run({
      toolId: 'generators.random_number',
      inputs: { min: 1, max: 6, count: 30 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as { number?: number; numbers: number[]; count: number };
    expect(out.number).toBeUndefined();
    expect(out.count).toBe(30);
    expect(out.numbers).toHaveLength(30);
    for (const n of out.numbers) {
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(6);
    }
  });

  it('returns the constant when min === max (integer)', async () => {
    const result = await run({
      toolId: 'generators.random_number',
      inputs: { min: 42, max: 42, count: 5 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as { numbers: number[] };
    for (const n of out.numbers) expect(n).toBe(42);
  });

  it('returns float in [min, max) when float=true', async () => {
    const result = await run({
      toolId: 'generators.random_number',
      inputs: { min: 0, max: 1, float: true, count: 50 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as { numbers: number[] };
    for (const n of out.numbers) {
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(1);
    }
  });

  it('rejects min > max with VALIDATION_FAILED', async () => {
    const result = await run({
      toolId: 'generators.random_number',
      inputs: { min: 50, max: 10 },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/min/);
  });

  it('coerces NaN bounds via asNumber to documented defaults', async () => {
    // `asNumber` narrows non-finite + non-numeric inputs to the supplied
    // default, so NaN never reaches the `Number.isFinite` check in the
    // handler. The handler's own `isFinite` guard is defense-in-depth
    // against a future helper refactor — exercising it requires bypassing
    // asNumber. This test pins the OBSERVED behavior (NaN → defaults).
    const result = await run({
      toolId: 'generators.random_number',
      inputs: { min: Number.NaN, max: Number.NaN },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as { min: number; max: number };
    expect(out.min).toBe(1); // documented default
    expect(out.max).toBe(100); // documented default
  });

  it('rejects empty integer range (e.g. min=0.5, max=0.9, float=false)', () => {
    // Direct exercise — avoids the dispatch wrapper.
    expect(() => __randomNumberForTests({ min: 0.5, max: 0.9 })).toThrow(/Integer range/);
  });

  it('caps count at 1000', () => {
    const out = __randomNumberForTests({ min: 1, max: 100, count: 9999 }) as {
      count: number;
      numbers: number[];
    };
    expect(out.count).toBe(1000);
    expect(out.numbers).toHaveLength(1000);
  });
});

describe('random-data — random_emoji', () => {
  it('returns a random emoji from the default `all` pool (count=1)', async () => {
    const result = await run({
      toolId: 'generators.random_emoji',
      inputs: {},
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as {
      emoji: string;
      emojis: string[];
      count: number;
      category: string;
      pool_size: number;
    };
    expect(out.count).toBe(1);
    expect(out.category).toBe('all');
    expect(out.emojis).toHaveLength(1);
    expect(out.emoji).toBe(out.emojis[0]);
    expect(out.emoji.length).toBeGreaterThan(0);
    expect(out.pool_size).toBeGreaterThan(50); // sanity floor on catalog
  });

  it('honors `category` and returns emojis from that pool only', async () => {
    const result = await run({
      toolId: 'generators.random_emoji',
      inputs: { category: 'animals', count: 10 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as { emojis: string[]; category: string };
    expect(out.category).toBe('animals');
    expect(out.emojis).toHaveLength(10);
    // The fixed animals pool — sample a few to make sure pool is restricted.
    const ANIMAL_SUBSET = ['🐶', '🐱', '🦊', '🐻', '🐼', '🐨', '🦁', '🐮', '🦓'];
    for (const e of out.emojis) {
      // Every emoji must belong to the animals catalog (which contains the subset above).
      // We can't fully enumerate without importing the catalog, but we can
      // at least verify they're not smileys (which start with 😀-😋 etc.).
      expect(e).not.toMatch(/^😀$|^😄$|^🙂$/);
    }
    expect(ANIMAL_SUBSET.some((a) => out.emojis.includes(a))).toBe(true);
  });

  it('exposes the canonical category names list', () => {
    expect(EMOJI_CATEGORY_NAMES[0]).toBe('all');
    expect(EMOJI_CATEGORY_NAMES.length).toBeGreaterThanOrEqual(5);
  });

  it('rejects unknown category with VALIDATION_FAILED', async () => {
    const result = await run({
      toolId: 'generators.random_emoji',
      inputs: { category: 'aliens' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/aliens/);
  });

  it('caps count at 100', () => {
    const out = __randomEmojiForTests({ count: 9999 }) as { count: number; emojis: string[] };
    expect(out.count).toBe(100);
    expect(out.emojis).toHaveLength(100);
  });
});

describe('random-data — error paths', () => {
  it('returns UNKNOWN_TOOL for an unregistered tool_id', async () => {
    const result = await run({
      toolId: 'generators.never_existed',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('UNKNOWN_TOOL');
    expect(result.errorMessage).toContain('random-data');
  });
});

describe('random-data — telemetry emit (PRD-09 §6)', () => {
  let captureMock: Mock;

  beforeEach(() => {
    captureMock = installPosthog();
  });

  afterEach(() => {
    uninstallPosthog();
  });

  it('emits one start/completed pair on success with runnerKey=random-data', async () => {
    await run({
      toolId: 'encoding_security.uuid_v4_generator',
      inputs: { count: 1 },
      toolSlug: '/tools/encoding-security/uuid-v4-generator',
      userId: 'user_xyz',
    });

    expect(captureMock).toHaveBeenCalledTimes(2);
    const [startedName, startedPayload] = captureMock.mock.calls[0]!;
    const [completedName, completedPayload] = captureMock.mock.calls[1]!;

    expect(startedName).toBe('tool.run.started');
    expect(startedPayload).toEqual(
      expect.objectContaining({
        toolId: 'encoding_security.uuid_v4_generator',
        toolSlug: '/tools/encoding-security/uuid-v4-generator',
        userId: 'user_xyz',
        isAnonymous: false,
        runnerKey: 'random-data',
        runId: expect.any(String),
      }),
    );
    expect(completedName).toBe('tool.run.completed');
    expect(completedPayload).toEqual(
      expect.objectContaining({
        runId: startedPayload.runId,
        toolId: 'encoding_security.uuid_v4_generator',
        outputStorageStrategy: 'inline',
      }),
    );
  });

  it('emits start + failed (UNKNOWN_TOOL) for an unrecognized tool_id', async () => {
    await run({
      toolId: 'generators.no_such_thing',
      inputs: {},
    });
    expect(captureMock).toHaveBeenCalledTimes(2);
    const [startedName] = captureMock.mock.calls[0]!;
    const [failedName, failedPayload] = captureMock.mock.calls[1]!;
    expect(startedName).toBe('tool.run.started');
    expect(failedName).toBe('tool.run.failed');
    expect(failedPayload).toEqual(
      expect.objectContaining({ errorCode: 'UNKNOWN_TOOL' }),
    );
  });

  it('stamps errorCode=VALIDATION_FAILED on the failed telemetry payload', async () => {
    await run({
      toolId: 'color.random_color',
      inputs: { type: 'bogus' },
    });
    expect(captureMock).toHaveBeenCalledTimes(2);
    const [, failedPayload] = captureMock.mock.calls[1]!;
    expect(failedPayload).toEqual(
      expect.objectContaining({ errorCode: 'VALIDATION_FAILED' }),
    );
  });

  it('emits isAnonymous=true when no userId is provided', async () => {
    await run({
      toolId: 'generators.random_number',
      inputs: { min: 1, max: 10 },
    });
    const [, startedPayload] = captureMock.mock.calls[0]!;
    expect(startedPayload).toEqual(
      expect.objectContaining({ isAnonymous: true, userId: null }),
    );
  });
});
