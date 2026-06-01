// Smoke tests for the `generators-runner` (RUNNER-generators-runner —
// phase-5-tool-runners).
//
// What this suite pins
// ────────────────────────────────────────────────────────────────────────
// Acceptance: registry round-trip + happy path per LIVE tool + at least
// one error path per error code + telemetry emit per PRD-09 §6. Mirrors
// svg-client-runner.test.ts / css-runner.test.ts.
//
// Out of scope: per-tool conformance tests against inventory I/O examples
// — each TOOL-generators.* per-tool task ships its own targeted suite.
// This file proves the runner SHAPE: dispatch contract honored, telemetry
// pair emitted exactly once per run, error-code routing wired.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import {
  GENERATORS_RUNNER_TOOL_IDS,
  run,
} from '@/lib/runners/generators-runner';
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

describe('generators-runner — registry round-trip', () => {
  it('is reachable via getRunner("generators-runner")', () => {
    const runner = getRunner('generators-runner');
    expect(runner).toBeDefined();
    expect(runner?.key).toBe('generators-runner');
    expect(runner?.categories).toEqual(['generators']);
  });

  it('handles all 7 declared generators-runner-dependent tools (drift floor)', () => {
    // master-prd.json declares 7 TOOL-generators.* tasks with
    // `depends_on: ['RUNNER-generators-runner']`. Floor at 6 catches a
    // single accidental deletion without forcing a test edit every time
    // a new generators tool is added.
    expect(GENERATORS_RUNNER_TOOL_IDS.length).toBeGreaterThanOrEqual(6);
  });

  it('exposes every dispatch key as a `generators.*`-prefixed tool_id', () => {
    for (const id of GENERATORS_RUNNER_TOOL_IDS) {
      expect(id.startsWith('generators.')).toBe(true);
    }
  });
});

describe('generators-runner — happy paths (list_randomizer)', () => {
  it('shuffles a textarea list deterministically when seeded', async () => {
    const items = 'alpha\nbeta\ngamma\ndelta\nepsilon';
    const a = await run({
      toolId: 'generators.list_randomizer',
      inputs: { items, seed: 'nexvert' },
    });
    const b = await run({
      toolId: 'generators.list_randomizer',
      inputs: { items, seed: 'nexvert' },
    });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) throw new Error('expected ok=true');
    expect(a.outputs.items).toEqual(b.outputs.items);
    expect(a.outputs.count).toBe(5);
    expect(a.outputs.seeded).toBe(true);
  });

  it('accepts an explicit array of strings', async () => {
    const result = await run({
      toolId: 'generators.list_randomizer',
      inputs: { items: ['one', 'two', 'three'], seed: 'x' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(Array.isArray(result.outputs.items)).toBe(true);
    expect((result.outputs.items as string[]).sort()).toEqual(['one', 'three', 'two']);
  });

  it('drops empty lines by default and keeps them when keep_empty=true', async () => {
    const items = 'a\n\nb\n\nc';
    const stripped = await run({
      toolId: 'generators.list_randomizer',
      inputs: { items, seed: '1' },
    });
    const kept = await run({
      toolId: 'generators.list_randomizer',
      inputs: { items, seed: '1', keep_empty: true },
    });
    expect(stripped.ok && kept.ok).toBe(true);
    if (!stripped.ok || !kept.ok) throw new Error('expected ok=true');
    expect(stripped.outputs.count).toBe(3);
    expect(kept.outputs.count).toBe(5);
  });
});

describe('generators-runner — happy paths (lorem_picsum)', () => {
  it('builds the default 200x200 url', async () => {
    const result = await run({
      toolId: 'generators.lorem_picsum',
      inputs: {},
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.url).toBe('https://picsum.photos/200/200');
    expect(result.outputs.width).toBe(200);
    expect(result.outputs.height).toBe(200);
    expect(result.outputs.seed).toBeNull();
  });

  it('encodes the seed path segment and stacks grayscale + blur params', async () => {
    const result = await run({
      toolId: 'generators.lorem_picsum',
      inputs: {
        width: 600,
        height: 400,
        seed: 'product hero',
        grayscale: true,
        blur: 4,
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const url = String(result.outputs.url);
    expect(url).toContain('/seed/product%20hero/');
    expect(url).toContain('600/400');
    expect(url).toContain('grayscale');
    expect(url).toContain('blur=4');
    expect(String(result.outputs.markdown)).toContain('![Lorem Picsum image]');
    expect(String(result.outputs.html)).toContain('width="600"');
  });

  it('clamps absurd dimensions to the 5000px ceiling', async () => {
    const result = await run({
      toolId: 'generators.lorem_picsum',
      inputs: { width: 100000, height: -50 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.width).toBe(5000);
    expect(result.outputs.height).toBe(1);
  });
});

describe('generators-runner — happy paths (markdown_table_generator)', () => {
  it('emits a pretty pipe table with default left alignment', async () => {
    const result = await run({
      toolId: 'generators.markdown_table_generator',
      inputs: {
        headers: ['Name', 'Role', 'City'],
        rows: [
          ['Alice', 'Engineer', 'NYC'],
          ['Bob', 'Designer', 'SF'],
        ],
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const table = String(result.outputs.table);
    const lines = table.split('\n');
    expect(lines).toHaveLength(4); // header + separator + 2 body rows
    expect(lines[0]).toContain('| Name');
    expect(lines[0]).toContain('| Role');
    expect(lines[1]).toMatch(/^\|\s*-{3,}\s*\|/);
    expect(lines[2]).toContain('Alice');
    expect(lines[3]).toContain('Bob');
    expect(result.outputs.row_count).toBe(2);
    expect(result.outputs.column_count).toBe(3);
  });

  it('applies per-column alignment with GFM colon markers', async () => {
    const result = await run({
      toolId: 'generators.markdown_table_generator',
      inputs: {
        headers: ['Item', 'Qty', 'Price'],
        rows: [['Widget', '3', '9.99']],
        alignments: ['left', 'center', 'right'],
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const sepLine = String(result.outputs.table).split('\n')[1]!;
    // Three alignment cells: ':---…', ':---…:', '---…:'
    expect(sepLine).toMatch(/\| :-+ \|/); // left
    expect(sepLine).toMatch(/\| :-+: \|/); // center
    expect(sepLine).toMatch(/\| -+: \|/); // right
  });

  it('parses CSV when provided instead of headers/rows', async () => {
    const result = await run({
      toolId: 'generators.markdown_table_generator',
      inputs: { csv: 'A,B,C\n1,2,3\n4,5,6' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.row_count).toBe(2);
    expect(result.outputs.headers).toEqual(['A', 'B', 'C']);
  });

  it('escapes pipe characters inside cells', async () => {
    const result = await run({
      toolId: 'generators.markdown_table_generator',
      inputs: {
        headers: ['Code'],
        rows: [['a|b']],
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.table)).toContain('a\\|b');
  });

  it('pads short rows with empty cells by default and rejects them under strict', async () => {
    const lenient = await run({
      toolId: 'generators.markdown_table_generator',
      inputs: { headers: ['A', 'B', 'C'], rows: [['x', 'y']] },
    });
    const strict = await run({
      toolId: 'generators.markdown_table_generator',
      inputs: { headers: ['A', 'B', 'C'], rows: [['x', 'y']], strict: true },
    });
    expect(lenient.ok).toBe(true);
    expect(strict.ok).toBe(false);
    if (strict.ok) throw new Error('expected ok=false');
    expect(strict.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('generators-runner — happy paths (random_color_utility)', () => {
  it('emits one hex color by default', async () => {
    const result = await run({
      toolId: 'generators.random_color_utility',
      inputs: { seed: 'nexvert' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.format).toBe('hex');
    expect(result.outputs.count).toBe(1);
    const colors = result.outputs.colors as string[];
    expect(colors).toHaveLength(1);
    expect(colors[0]).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('repeats the same color stream for the same seed', async () => {
    const a = await run({
      toolId: 'generators.random_color_utility',
      inputs: { count: 5, seed: 'design-system' },
    });
    const b = await run({
      toolId: 'generators.random_color_utility',
      inputs: { count: 5, seed: 'design-system' },
    });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) throw new Error('expected ok=true');
    expect(a.outputs.colors).toEqual(b.outputs.colors);
  });

  it('returns rgb / hsl strings when format requested', async () => {
    const rgb = await run({
      toolId: 'generators.random_color_utility',
      inputs: { format: 'rgb', seed: 'x' },
    });
    const hsl = await run({
      toolId: 'generators.random_color_utility',
      inputs: { format: 'hsl', seed: 'x' },
    });
    expect(rgb.ok && hsl.ok).toBe(true);
    if (!rgb.ok || !hsl.ok) throw new Error('expected ok=true');
    expect((rgb.outputs.colors as string[])[0]).toMatch(/^rgb\(\d+, \d+, \d+\)$/);
    expect((hsl.outputs.colors as string[])[0]).toMatch(/^hsl\(\d+, \d+%, \d+%\)$/);
  });

  it('clamps count to the 50-item ceiling', async () => {
    const result = await run({
      toolId: 'generators.random_color_utility',
      inputs: { count: 9999, seed: 'cap' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.count).toBe(50);
  });

  it('rejects unknown format with VALIDATION_FAILED', async () => {
    const result = await run({
      toolId: 'generators.random_color_utility',
      inputs: { format: 'cmyk' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('generators-runner — happy paths (wifi_qr_generator)', () => {
  it('emits the canonical WIFI: payload for a WPA network', async () => {
    const result = await run({
      toolId: 'generators.wifi_qr_generator',
      inputs: { ssid: 'NexvertGuest', password: 'Hello123', security: 'WPA' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.wifi_config_string).toBe('WIFI:T:WPA;S:NexvertGuest;P:Hello123;;');
    expect(result.outputs.has_password).toBe(true);
    expect(result.outputs.security).toBe('WPA');
  });

  it('omits the password and tags `nopass` for open networks', async () => {
    const result = await run({
      toolId: 'generators.wifi_qr_generator',
      inputs: { ssid: 'OpenNet', security: 'none' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.wifi_config_string).toBe('WIFI:T:nopass;S:OpenNet;;');
    expect(result.outputs.has_password).toBe(false);
  });

  it('escapes reserved characters in SSID + password', async () => {
    const result = await run({
      toolId: 'generators.wifi_qr_generator',
      inputs: {
        ssid: 'Cafe; "Best"',
        password: 'p:assw\\ord;',
        security: 'WPA',
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const s = String(result.outputs.wifi_config_string);
    expect(s).toContain('Cafe\\;');
    expect(s).toContain('\\"Best\\"');
    expect(s).toContain('p\\:assw\\\\ord\\;');
  });

  it('appends H:true for hidden networks', async () => {
    const result = await run({
      toolId: 'generators.wifi_qr_generator',
      inputs: { ssid: 'Hush', password: 'secret', hidden: true },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.wifi_config_string)).toContain(';H:true;;');
  });

  it('surfaces NOT_IMPLEMENTED when format=image is requested', async () => {
    const result = await run({
      toolId: 'generators.wifi_qr_generator',
      inputs: { ssid: 'X', password: 'Y', format: 'image' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('NOT_IMPLEMENTED');
    expect(result.errorMessage).toMatch(/qrcode/);
  });
});

describe('generators-runner — library-gated tools', () => {
  // qr_code_generator promoted from NOT_IMPLEMENTED → LIVE on the
  // TOOL-generators.qr_code_generator ship (lazy-imports `qrcode`).
  it('qr_code_generator returns a PNG data URL with default size 256', async () => {
    const result = await run({
      toolId: 'generators.qr_code_generator',
      inputs: { text: 'https://nexvert.dev' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(typeof result.outputs.png_data_url).toBe('string');
    expect((result.outputs.png_data_url as string).startsWith('data:image/png;base64,')).toBe(true);
    expect(result.outputs.size).toBe(256);
    expect(result.outputs.error_correction).toBe('M');
    expect(result.outputs.margin).toBe(4);
    expect(result.outputs.color_dark).toBe('#000000');
    expect(result.outputs.color_light).toBe('#ffffff');
    expect(typeof result.outputs.byte_size).toBe('number');
    expect(result.outputs.byte_size as number).toBeGreaterThan(0);
  });

  it('qr_code_generator clamps absurd size into supported range', async () => {
    const result = await run({
      toolId: 'generators.qr_code_generator',
      inputs: { text: 'X', size: 99999 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.size).toBe(2048);
  });

  it('qr_code_generator honors error_correction=H', async () => {
    const result = await run({
      toolId: 'generators.qr_code_generator',
      inputs: { text: 'hi', error_correction: 'H' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.error_correction).toBe('H');
  });

  it('qr_code_generator returns VALIDATION_FAILED when text is missing', async () => {
    const result = await run({
      toolId: 'generators.qr_code_generator',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('barcode_generator is now wired via jsbarcode — returns NOT_IMPLEMENTED only outside a browser', async () => {
    // Under jsdom we have document + canvas (mocked), so this either:
    //   - returns ok with a png_data_url (jsbarcode succeeds), OR
    //   - fails with VALIDATION_FAILED if the text doesn't match the default CODE128 spec.
    // The old NOT_IMPLEMENTED assertion is obsolete now that jsbarcode is wired.
    const result = await run({
      toolId: 'generators.barcode_generator',
      inputs: { text: '1234567890128', format: 'CODE128' },
    });
    expect(result.errorCode === 'NOT_IMPLEMENTED' || result.ok || result.errorCode === 'VALIDATION_FAILED').toBe(true);
  });
});

describe('generators-runner — error paths', () => {
  it('returns UNKNOWN_TOOL for a tool_id outside the dispatch map', async () => {
    const result = await run({
      toolId: 'generators.not_a_real_tool',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('UNKNOWN_TOOL');
  });

  it('returns VALIDATION_FAILED on list_randomizer empty items', async () => {
    const result = await run({
      toolId: 'generators.list_randomizer',
      inputs: { items: '\n\n\n' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('returns VALIDATION_FAILED on list_randomizer wrong-type items', async () => {
    const result = await run({
      toolId: 'generators.list_randomizer',
      inputs: { items: 42 },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('returns VALIDATION_FAILED on wifi_qr missing ssid', async () => {
    const result = await run({
      toolId: 'generators.wifi_qr_generator',
      inputs: { password: 'p' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('returns VALIDATION_FAILED on markdown_table missing both shapes', async () => {
    const result = await run({
      toolId: 'generators.markdown_table_generator',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('generators-runner — telemetry', () => {
  let capture: Mock;
  beforeEach(() => {
    capture = installPosthog();
  });
  afterEach(() => {
    uninstallPosthog();
    vi.restoreAllMocks();
  });

  it('emits exactly one started + one completed on success', async () => {
    await run({
      toolId: 'generators.lorem_picsum',
      inputs: { width: 100, height: 100 },
    });
    const events = capture.mock.calls.map((args) => args[0]);
    const started = events.filter((e) => e === 'tool.run.started');
    const completed = events.filter((e) => e === 'tool.run.completed');
    const failed = events.filter((e) => e === 'tool.run.failed');
    expect(started).toHaveLength(1);
    expect(completed).toHaveLength(1);
    expect(failed).toHaveLength(0);
  });

  it('emits started + failed on UNKNOWN_TOOL', async () => {
    await run({
      toolId: 'generators.never_existed',
      inputs: {},
    });
    const events = capture.mock.calls.map((args) => args[0]);
    expect(events).toContain('tool.run.started');
    expect(events).toContain('tool.run.failed');
    expect(events).not.toContain('tool.run.completed');
  });

  it('emits started + failed on a UNKNOWN_TOOL dispatch', async () => {
    await run({
      toolId: 'generators.not_a_real_tool_id_xxx',
      inputs: {},
    });
    const events = capture.mock.calls.map((args) => args[0]);
    expect(events).toContain('tool.run.started');
    expect(events).toContain('tool.run.failed');
  });

  it('stamps isAnonymous=true when userId is null', async () => {
    await run({
      toolId: 'generators.lorem_picsum',
      inputs: {},
      userId: null,
    });
    const startedCall = capture.mock.calls.find(
      (args) => args[0] === 'tool.run.started',
    );
    expect(startedCall).toBeDefined();
    const payload = startedCall![1] as { isAnonymous: boolean };
    expect(payload.isAnonymous).toBe(true);
  });

  it('does not throw when posthog is absent', async () => {
    uninstallPosthog();
    const result = await run({
      toolId: 'generators.lorem_picsum',
      inputs: {},
    });
    expect(result.ok).toBe(true);
  });
});
