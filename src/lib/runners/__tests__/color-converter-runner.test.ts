// Smoke tests for the `color-converter-runner` (RUNNER-color-converter-runner — phase-5).
//
// What this suite pins
// ────────────────────────────────────────────────────────────────────────
// Acceptance: happy path + at least one error path + telemetry emit per
// PRD-09 §6. We cover all three categories here plus a registry round-trip
// so the runner is reachable via `getRunner('color-converter-runner')`.
//
// Out of scope: per-tool conformance tests for color-space conversion
// fidelity. Each of the 12 TOOL-color-* tasks ships its own targeted tests
// against the inventory's input/output examples (per-tool acceptance owns
// the deep coverage). This file proves the runner SHAPE, not every
// handler's color-math precision.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import { COLOR_RUNNER_TOOL_IDS, run } from '@/lib/runners/color-converter-runner';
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

describe('color-converter-runner — registry round-trip', () => {
  it('is reachable via getRunner("color-converter-runner")', () => {
    const runner = getRunner('color-converter-runner');
    expect(runner).toBeDefined();
    expect(runner?.key).toBe('color-converter-runner');
    expect(runner?.categories).toEqual(['color']);
  });

  it('handles the color tools that remain on this runner (drift floor)', () => {
    // 2026-05-29: `color.random_color` relocated to the `random-data` runner.
    // Inventory ships ~14 color tools; the runner now hosts ~13. Floor at 11
    // (count - 2) absorbs the move + leaves slack for one more relocation
    // without forcing edits on each addition.
    expect(COLOR_RUNNER_TOOL_IDS.length).toBeGreaterThanOrEqual(11);
  });

  it('exposes every dispatch key as a `color.*`-prefixed tool_id', () => {
    for (const id of COLOR_RUNNER_TOOL_IDS) {
      expect(id.startsWith('color.')).toBe(true);
    }
  });
});

describe('color-converter-runner — happy path', () => {
  it('color_converter parses #ff0000 and returns all formats', async () => {
    const result = await run({
      toolId: 'color.color_converter',
      inputs: { color: '#ff0000' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toEqual(
      expect.objectContaining({
        hex: '#ff0000',
        rgb: 'rgb(255, 0, 0)',
        hsl: 'hsl(0, 100%, 50%)',
      }),
    );
    expect(result.outputs.hsv_object).toEqual(
      expect.objectContaining({ h: 0, s: 100, v: 100 }),
    );
  });

  it('hex_to_rgb on #00ff00 returns r=0 g=255 b=0', async () => {
    const result = await run({ toolId: 'color.hex_to_rgb', inputs: { hex: '#00ff00' } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({ r: 0, g: 255, b: 0, rgb: 'rgb(0, 255, 0)' });
  });

  it('rgb_to_hex accepts {r, g, b}', async () => {
    const result = await run({ toolId: 'color.rgb_to_hex', inputs: { r: 18, g: 52, b: 86 } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({ hex: '#123456' });
  });

  it('hsl_to_hex on hsl(120, 100%, 50%) returns lime green', async () => {
    const result = await run({
      toolId: 'color.hsl_to_hex',
      inputs: { h: 120, s: 100, l: 50 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({ hex: '#00ff00' });
  });

  it('hex_to_hsl on #0000ff returns h=240 s=100 l=50', async () => {
    const result = await run({ toolId: 'color.hex_to_hsl', inputs: { hex: '#0000ff' } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({ h: 240, s: 100, l: 50 });
  });

  it('contrast_checker on black-on-white returns 21:1 ratio (AAA pass)', async () => {
    const result = await run({
      toolId: 'color.contrast_checker',
      inputs: { foreground: '#000000', background: '#ffffff' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toEqual(
      expect.objectContaining({
        ratio: 21,
        wcag_aa_normal: true,
        wcag_aaa_normal: true,
      }),
    );
  });

  it('color_palette generates a triadic 3-color scheme', async () => {
    const result = await run({
      toolId: 'color.color_palette',
      inputs: { color: '#ff0000', scheme: 'triadic', count: 3 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const palette = (result.outputs as { palette: string[] }).palette;
    expect(palette).toHaveLength(3);
    expect(palette[0]).toBe('#ff0000');
    // Hue rotated 120° from red is green; rotated 240° is blue.
    expect(palette[1]).toBe('#00ff00');
    expect(palette[2]).toBe('#0000ff');
  });

  it('color_shade_generator emits the requested number of shades', async () => {
    const result = await run({
      toolId: 'color.color_shade_generator',
      inputs: { color: '#3b82f6', mode: 'shades', steps: 5 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const colors = (result.outputs as { colors: string[] }).colors;
    expect(colors).toHaveLength(5);
    // Shade 0 should be the base; final shade should be black (l → 0).
    expect(colors[0]).toBe('#3b82f6');
    expect(colors[colors.length - 1]).toBe('#000000');
  });

  it('color_mixer blends red and blue at 0.5 to purple-ish gray', async () => {
    const result = await run({
      toolId: 'color.color_mixer',
      inputs: { color1: '#ff0000', color2: '#0000ff', ratio: 0.5, mode: 'rgb' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // 255*0.5 + 0*0.5 = 127.5 → 128 (banker's would tie 0/1; Math.round rounds 0.5 up).
    expect(result.outputs).toMatchObject({ hex: '#800080' });
  });

  it('color_blindness_sim with type=deuteranopia transforms the color', async () => {
    const result = await run({
      toolId: 'color.color_blindness_sim',
      inputs: { color: '#ff0000', type: 'deuteranopia' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toEqual(
      expect.objectContaining({ type: 'deuteranopia', original: '#ff0000' }),
    );
    // Simulated should differ from original (red shifts toward yellow/olive
    // under deuteranopia simulation).
    const sim = (result.outputs as { simulated: string }).simulated;
    expect(sim).not.toBe('#ff0000');
  });

  it('tailwind_color_picker with name+shade returns the canonical hex', async () => {
    const result = await run({
      toolId: 'color.tailwind_color_picker',
      inputs: { name: 'blue', shade: 500 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({ name: 'blue', shade: 500, hex: '#3b82f6' });
  });

  it('tailwind_color_picker finds nearest for an arbitrary color', async () => {
    const result = await run({
      toolId: 'color.tailwind_color_picker',
      inputs: { color: '#3b82f6' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const nearest = (result.outputs as { nearest: { name: string; shade: number; hex: string } }).nearest;
    // Exact match for blue/500.
    expect(nearest.name).toBe('blue');
    expect(nearest.shade).toBe(500);
    expect(nearest.hex).toBe('#3b82f6');
  });

  it('font_pair_finder returns curated pairs filtered by style', async () => {
    const result = await run({
      toolId: 'color.font_pair_finder',
      inputs: { style: 'serif' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const pairs = (result.outputs as { pairs: { style: string }[] }).pairs;
    expect(pairs.length).toBeGreaterThan(0);
    for (const p of pairs) expect(p.style).toBe('serif');
  });

  // `random_color generates count random hex strings` moved to
  // `__tests__/random-data.test.ts` (2026-05-29 — runner relocation).

  it('color_picker uses default color when none supplied', async () => {
    const result = await run({ toolId: 'color.color_picker', inputs: {} });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({ hex: '#3b82f6' });
  });
});

describe('color-converter-runner — error paths', () => {
  it('returns UNKNOWN_TOOL for an unregistered tool_id', async () => {
    const result = await run({ toolId: 'color.nonexistent_tool', inputs: {} });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('UNKNOWN_TOOL');
    expect(result.errorMessage).toContain('color-converter-runner');
  });

  it('returns VALIDATION_FAILED when required input is missing', async () => {
    const result = await run({ toolId: 'color.color_converter', inputs: {} });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/color/);
  });

  it('returns VALIDATION_FAILED for an unparseable color', async () => {
    const result = await run({ toolId: 'color.color_converter', inputs: { color: 'not-a-color' } });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('returns VALIDATION_FAILED for an unknown palette scheme', async () => {
    const result = await run({
      toolId: 'color.color_palette',
      inputs: { color: '#ff0000', scheme: 'martian' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/martian/);
  });

  it('returns VALIDATION_FAILED for an unknown CVD type', async () => {
    const result = await run({
      toolId: 'color.color_blindness_sim',
      inputs: { color: '#ff0000', type: 'martian-vision' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('returns VALIDATION_FAILED for an unknown Tailwind shade', async () => {
    const result = await run({
      toolId: 'color.tailwind_color_picker',
      inputs: { name: 'blue', shade: 1234 },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('color-converter-runner — telemetry emit', () => {
  let captureMock: Mock;

  beforeEach(() => {
    captureMock = installPosthog();
  });

  afterEach(() => {
    uninstallPosthog();
  });

  it('emits tool.run.started followed by tool.run.completed on success', async () => {
    await run({
      toolId: 'color.hex_to_rgb',
      inputs: { hex: '#ff0000' },
      toolSlug: '/tools/color/hex-to-rgb',
      userId: 'user_123',
    });

    expect(captureMock).toHaveBeenCalledTimes(2);
    const [startedName, startedPayload] = captureMock.mock.calls[0]!;
    const [completedName, completedPayload] = captureMock.mock.calls[1]!;

    expect(startedName).toBe('tool.run.started');
    expect(startedPayload).toEqual(
      expect.objectContaining({
        toolId: 'color.hex_to_rgb',
        toolSlug: '/tools/color/hex-to-rgb',
        userId: 'user_123',
        isAnonymous: false,
        runnerKey: 'color-converter-runner',
        inputByteSize: expect.any(Number),
        runId: expect.any(String),
      }),
    );

    expect(completedName).toBe('tool.run.completed');
    expect(completedPayload).toEqual(
      expect.objectContaining({
        toolId: 'color.hex_to_rgb',
        toolSlug: '/tools/color/hex-to-rgb',
        userId: 'user_123',
        durationMs: expect.any(Number),
        outputByteSize: expect.any(Number),
        outputStorageStrategy: 'inline',
      }),
    );

    expect((completedPayload as { runId: string }).runId).toBe((startedPayload as { runId: string }).runId);
  });

  it('emits tool.run.started followed by tool.run.failed on UNKNOWN_TOOL', async () => {
    await run({ toolId: 'color.nope', inputs: {} });

    expect(captureMock).toHaveBeenCalledTimes(2);
    expect(captureMock.mock.calls[0]![0]).toBe('tool.run.started');
    expect(captureMock.mock.calls[1]![0]).toBe('tool.run.failed');
    expect(captureMock.mock.calls[1]![1]).toEqual(
      expect.objectContaining({
        errorCode: 'UNKNOWN_TOOL',
        errorMessage: expect.stringContaining('color-converter-runner'),
        durationMs: expect.any(Number),
      }),
    );
  });

  it('stamps VALIDATION_FAILED on the failure payload', async () => {
    await run({ toolId: 'color.color_converter', inputs: { color: 'garbage' } });

    expect(captureMock).toHaveBeenCalledTimes(2);
    expect(captureMock.mock.calls[1]![0]).toBe('tool.run.failed');
    expect(captureMock.mock.calls[1]![1]).toEqual(
      expect.objectContaining({ errorCode: 'VALIDATION_FAILED' }),
    );
  });

  it('treats null userId as anonymous and emits isAnonymous=true', async () => {
    await run({
      toolId: 'color.color_picker',
      inputs: { color: '#abcdef' },
      userId: null,
    });

    const startedPayload = captureMock.mock.calls[0]![1] as { isAnonymous: boolean; userId: string | null };
    expect(startedPayload.isAnonymous).toBe(true);
    expect(startedPayload.userId).toBeNull();
  });

  it('never throws when posthog is absent (no-op telemetry)', async () => {
    uninstallPosthog();
    await expect(
      run({ toolId: 'color.color_picker', inputs: { color: '#000' } }),
    ).resolves.toEqual(expect.objectContaining({ ok: true }));
  });
});
