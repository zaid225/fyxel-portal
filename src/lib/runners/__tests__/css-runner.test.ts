// Smoke tests for the `css-runner` (RUNNER-css-runner — phase-5-tool-runners).
//
// What this suite pins
// ────────────────────────────────────────────────────────────────────────
// Acceptance: happy path + at least one error path + telemetry emit per
// PRD-09 §6. We cover all four categories (registry + happy + error +
// telemetry) plus the NOT_IMPLEMENTED gate on `css.preprocessor_converter`.
//
// Out of scope: per-tool conformance tests for full CSS-rule correctness
// (every TOOL-css-* per-tool task ships its own targeted tests against the
// inventory's input/output examples). This file proves the runner SHAPE,
// not each generator's design fidelity — the goal is that the dispatch
// contract is honored and the telemetry pair is emitted exactly once per
// run.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import { CSS_RUNNER_TOOL_IDS, run } from '@/lib/runners/css-runner';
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

describe('css-runner — registry round-trip', () => {
  it('is reachable via getRunner("css-runner")', () => {
    const runner = getRunner('css-runner');
    expect(runner).toBeDefined();
    expect(runner?.key).toBe('css-runner');
    expect(runner?.categories).toEqual(['css']);
  });

  it('handles all 15 inventory css tools (drift floor)', () => {
    // Sanity floor — the inventory has 15 css tools. If this drops below
    // 14 something has been silently deleted from the dispatch map.
    expect(CSS_RUNNER_TOOL_IDS.length).toBeGreaterThanOrEqual(14);
  });

  it('exposes every dispatch key as a `css.*`-prefixed tool_id', () => {
    for (const id of CSS_RUNNER_TOOL_IDS) {
      expect(id.startsWith('css.')).toBe(true);
    }
  });
});

describe('css-runner — happy path', () => {
  it('gradient_generator (linear) emits a CSS background-image declaration', async () => {
    const result = await run({
      toolId: 'css.gradient_generator',
      inputs: {
        type: 'linear',
        angle: 90,
        colors: ['#ff0000', '#0000ff'],
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.css).toContain('linear-gradient(90deg');
    expect(result.outputs.css).toContain('#ff0000');
    expect(result.outputs.css).toContain('#0000ff');
    expect(result.outputs).toMatchObject({ type: 'linear', stop_count: 2 });
  });

  it('gradient_generator (radial) and (conic) produce valid `*-gradient()` strings', async () => {
    const radial = await run({
      toolId: 'css.gradient_generator',
      inputs: { type: 'radial', shape: 'circle', colors: [{ color: '#000', stop: 0 }, { color: '#fff', stop: 100 }] },
    });
    expect(radial.ok).toBe(true);
    if (!radial.ok) throw new Error('expected ok=true');
    expect(radial.outputs.value).toContain('radial-gradient(circle at center');
    expect(radial.outputs.value).toContain('#000 0%');

    const conic = await run({
      toolId: 'css.gradient_generator',
      inputs: { type: 'conic', angle: 45, position: '50% 50%', colors: ['red', 'blue'] },
    });
    expect(conic.ok).toBe(true);
    if (!conic.ok) throw new Error('expected ok=true');
    expect(conic.outputs.value).toContain('conic-gradient(from 45deg at 50% 50%');
  });

  it('box_shadow_generator stacks multiple shadow layers', async () => {
    const result = await run({
      toolId: 'css.box_shadow_generator',
      inputs: {
        shadows: [
          { x: 0, y: 4, blur: 8, spread: 0, color: 'rgba(0, 0, 0, 0.25)' },
          { x: 0, y: 1, blur: 2, spread: 0, color: 'rgba(0, 0, 0, 0.1)', inset: true },
        ],
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({ layer_count: 2 });
    expect(result.outputs.value).toContain('0px 4px 8px 0px rgba(0, 0, 0, 0.25)');
    expect(result.outputs.value).toContain('inset 0px 1px 2px 0px rgba(0, 0, 0, 0.1)');
  });

  it('box_shadow_generator accepts single-shadow shorthand inputs', async () => {
    const result = await run({
      toolId: 'css.box_shadow_generator',
      inputs: { x: 2, y: 6, blur: 12, spread: 1, color: '#000000' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({ layer_count: 1 });
    expect(result.outputs.css).toBe('box-shadow: 2px 6px 12px 1px #000000;');
  });

  it('border_radius_playground (corners) emits 4-value border-radius', async () => {
    const result = await run({
      toolId: 'css.border_radius_playground',
      inputs: {
        mode: 'corners',
        top_left: 8,
        top_right: 4,
        bottom_right: 16,
        bottom_left: 2,
        unit: 'px',
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.value).toBe('8px 4px 16px 2px');
  });

  it('border_radius_playground (elliptical) emits `/`-separated radii', async () => {
    const result = await run({
      toolId: 'css.border_radius_playground',
      inputs: {
        mode: 'elliptical',
        h_top_left: 10, h_top_right: 20, h_bottom_right: 30, h_bottom_left: 40,
        v_top_left: 5, v_top_right: 6, v_bottom_right: 7, v_bottom_left: 8,
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.value).toBe('10px 20px 30px 40px / 5px 6px 7px 8px');
  });

  it('glassmorphism with hex tint converts to rgba()', async () => {
    const result = await run({
      toolId: 'css.glassmorphism',
      inputs: { tint: '#ffffff', opacity: 0.25, blur: 12 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.background).toBe('rgba(255, 255, 255, 0.25)');
    expect(result.outputs.backdrop_filter).toBe('blur(12px)');
    expect(result.outputs.css).toContain('backdrop-filter: blur(12px);');
  });

  it('triangle_generator (up) emits the border-trick CSS', async () => {
    const result = await run({
      toolId: 'css.triangle_generator',
      inputs: { direction: 'up', size: 24, color: '#3b82f6' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.css).toContain('width: 0;');
    expect(result.outputs.css).toContain('border-bottom: 24px solid #3b82f6;');
    expect(result.outputs).toMatchObject({ direction: 'up', size: 24 });
  });

  it('clippath_generator (preset=triangle) returns polygon points', async () => {
    const result = await run({
      toolId: 'css.clippath_generator',
      inputs: { preset: 'triangle' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.value).toBe('polygon(50% 0%, 0% 100%, 100% 100%)');
    expect((result.outputs.points as number[][])).toHaveLength(3);
  });

  it('clippath_generator (custom points) clamps coords to [0,100]', async () => {
    const result = await run({
      toolId: 'css.clippath_generator',
      inputs: { points: [[0, 0], [120, 50], [50, -10]] },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.value).toBe('polygon(0% 0%, 100% 50%, 50% 0%)');
  });

  it('cubic_bezier (preset=ease-in-out) returns the cubic-bezier() string', async () => {
    const result = await run({
      toolId: 'css.cubic_bezier',
      inputs: { preset: 'ease-in-out', sample_count: 4 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.value).toBe('cubic-bezier(0.42, 0, 0.58, 1)');
    expect((result.outputs.samples as unknown[])).toHaveLength(5); // sample_count + 1
  });

  it('cubic_bezier (custom control points) produces monotonic samples for linear curve', async () => {
    const result = await run({
      toolId: 'css.cubic_bezier',
      inputs: { p1x: 0, p1y: 0, p2x: 1, p2y: 1, sample_count: 4 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // For y=x curve all samples lie on the diagonal so x==y at every sample.
    const samples = result.outputs.samples as [number, number][];
    for (const [x, y] of samples) {
      expect(Math.abs(x - y)).toBeLessThan(1e-9);
    }
  });

  it('loader_generator (spinner) emits a CSS @keyframes block', async () => {
    const result = await run({
      toolId: 'css.loader_generator',
      inputs: { variant: 'spinner', size: 32, color: '#3b82f6', duration: 1 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.css).toContain('@keyframes loader-spin');
    expect(result.outputs.css).toContain('animation: loader-spin 1s linear infinite;');
  });

  it('checkbox_generator emits an appearance:none custom checkbox', async () => {
    const result = await run({
      toolId: 'css.checkbox_generator',
      inputs: { size: 18, color: '#10b981', radius: 6 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.css).toContain('.custom-checkbox');
    expect(result.outputs.css).toContain('appearance: none;');
    expect(result.outputs.css).toContain('background: #10b981;');
  });

  it('switch_generator computes knob travel from width-height', async () => {
    const result = await run({
      toolId: 'css.switch_generator',
      inputs: { width: 44, height: 24, color_on: '#3b82f6', color_off: '#d1d5db' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.css).toContain('translateX(20px)'); // 44 - 24
  });

  it('glitch_generator escapes single-quotes in the text', async () => {
    const result = await run({
      toolId: 'css.glitch_generator',
      inputs: { text: "Mike's glitch" },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // The CSS content uses single-quote delimiters so apostrophes must be escaped.
    expect(result.outputs.css).toContain("content: 'Mike\\'s glitch';");
    expect(result.outputs.html).toContain("Mike\\'s glitch");
  });

  it('pattern_generator (stripes) emits repeating-linear-gradient', async () => {
    const result = await run({
      toolId: 'css.pattern_generator',
      inputs: { pattern: 'stripes', color_a: '#f3f4f6', color_b: '#9ca3af', size: 20 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.css).toContain('repeating-linear-gradient');
    expect(result.outputs.css).toContain('#f3f4f6');
    expect(result.outputs.css).toContain('#9ca3af');
  });

  it('pattern_generator (grid) emits 2-axis line gradients', async () => {
    const result = await run({
      toolId: 'css.pattern_generator',
      inputs: { pattern: 'grid' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.css).toContain('linear-gradient(90deg');
    expect(result.outputs.css).toContain('background-image');
  });

  it('flexbox_generator emits all six flex container properties', async () => {
    const result = await run({
      toolId: 'css.flexbox_generator',
      inputs: {
        direction: 'row',
        wrap: 'wrap',
        justify_content: 'space-between',
        align_items: 'center',
        align_content: 'stretch',
        gap: 12,
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const css = result.outputs.css as string;
    expect(css).toContain('display: flex;');
    expect(css).toContain('flex-direction: row;');
    expect(css).toContain('flex-wrap: wrap;');
    expect(css).toContain('justify-content: space-between;');
    expect(css).toContain('align-items: center;');
    expect(css).toContain('gap: 12px;');
  });

  it('grid_generator emits repeat(N, minmax(0, 1fr)) template by default', async () => {
    const result = await run({
      toolId: 'css.grid_generator',
      inputs: { columns: 4, rows: 2, column_gap: 8, row_gap: 10 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const css = result.outputs.css as string;
    expect(css).toContain('display: grid;');
    expect(css).toContain('grid-template-columns: repeat(4, minmax(0, 1fr));');
    expect(css).toContain('grid-template-rows: repeat(2, minmax(0, 1fr));');
    expect(css).toContain('column-gap: 8px;');
    expect(css).toContain('row-gap: 10px;');
  });

  it('grid_generator honors template_columns override over `columns` count', async () => {
    const result = await run({
      toolId: 'css.grid_generator',
      inputs: { template_columns: '200px 1fr 1fr' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.css).toContain('grid-template-columns: 200px 1fr 1fr;');
  });

  it('preprocessor_converter (css → css) passes through unchanged', async () => {
    const code = '.x { color: red; }';
    const result = await run({
      toolId: 'css.preprocessor_converter',
      inputs: { from: 'css', to: 'css', code },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({ code, from: 'css', to: 'css' });
  });
});

describe('css-runner — error paths', () => {
  it('returns UNKNOWN_TOOL for an unregistered tool_id', async () => {
    const result = await run({ toolId: 'css.nonexistent_tool', inputs: {} });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('UNKNOWN_TOOL');
    expect(result.errorMessage).toContain('css-runner');
  });

  it('gradient_generator: VALIDATION_FAILED when colors array is empty', async () => {
    const result = await run({
      toolId: 'css.gradient_generator',
      inputs: { type: 'linear', colors: [] },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/non-empty/);
  });

  it('gradient_generator: VALIDATION_FAILED on unparseable color', async () => {
    const result = await run({
      toolId: 'css.gradient_generator',
      inputs: { type: 'linear', colors: ['totally-not-a-color'] },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('gradient_generator: VALIDATION_FAILED on bad gradient type', async () => {
    const result = await run({
      toolId: 'css.gradient_generator',
      inputs: { type: 'helical', colors: ['#000', '#fff'] },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/helical/);
  });

  it('triangle_generator: VALIDATION_FAILED on bad direction', async () => {
    const result = await run({
      toolId: 'css.triangle_generator',
      inputs: { direction: 'northeast', size: 20 },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('clippath_generator: VALIDATION_FAILED on unknown preset', async () => {
    const result = await run({
      toolId: 'css.clippath_generator',
      inputs: { preset: 'octagon' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/octagon/);
  });

  it('clippath_generator: VALIDATION_FAILED with < 3 points', async () => {
    const result = await run({
      toolId: 'css.clippath_generator',
      inputs: { points: [[0, 0], [50, 50]] },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('cubic_bezier: VALIDATION_FAILED on unknown preset', async () => {
    const result = await run({
      toolId: 'css.cubic_bezier',
      inputs: { preset: 'ease-in-shadow' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('loader_generator: VALIDATION_FAILED on unknown variant', async () => {
    const result = await run({
      toolId: 'css.loader_generator',
      inputs: { variant: 'martian-spinner' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('flexbox_generator: VALIDATION_FAILED on bad justify-content', async () => {
    const result = await run({
      toolId: 'css.flexbox_generator',
      inputs: { justify_content: 'space-galactic' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('preprocessor_converter: NOT_IMPLEMENTED on real conversion (scss → css)', async () => {
    const result = await run({
      toolId: 'css.preprocessor_converter',
      inputs: { from: 'scss', to: 'css', code: '$a: red; .x { color: $a; }' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('NOT_IMPLEMENTED');
    expect(result.errorMessage).toMatch(/sass/);
  });

  it('preprocessor_converter: VALIDATION_FAILED on unknown source language', async () => {
    const result = await run({
      toolId: 'css.preprocessor_converter',
      inputs: { from: 'martian', to: 'css', code: '' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('css-runner — telemetry emit', () => {
  let captureMock: Mock;

  beforeEach(() => {
    captureMock = installPosthog();
  });

  afterEach(() => {
    uninstallPosthog();
  });

  it('emits tool.run.started followed by tool.run.completed on success', async () => {
    await run({
      toolId: 'css.triangle_generator',
      inputs: { direction: 'up', size: 20, color: '#000000' },
      toolSlug: '/tools/css-design/css-triangle-generator',
      userId: 'user_123',
    });

    expect(captureMock).toHaveBeenCalledTimes(2);
    const [startedName, startedPayload] = captureMock.mock.calls[0]!;
    const [completedName, completedPayload] = captureMock.mock.calls[1]!;

    expect(startedName).toBe('tool.run.started');
    expect(startedPayload).toEqual(
      expect.objectContaining({
        toolId: 'css.triangle_generator',
        toolSlug: '/tools/css-design/css-triangle-generator',
        userId: 'user_123',
        isAnonymous: false,
        runnerKey: 'css-runner',
        inputByteSize: expect.any(Number),
        runId: expect.any(String),
      }),
    );

    expect(completedName).toBe('tool.run.completed');
    expect(completedPayload).toEqual(
      expect.objectContaining({
        toolId: 'css.triangle_generator',
        toolSlug: '/tools/css-design/css-triangle-generator',
        userId: 'user_123',
        durationMs: expect.any(Number),
        outputByteSize: expect.any(Number),
        outputStorageStrategy: 'inline',
      }),
    );

    expect((completedPayload as { runId: string }).runId).toBe(
      (startedPayload as { runId: string }).runId,
    );
  });

  it('emits tool.run.started followed by tool.run.failed on UNKNOWN_TOOL', async () => {
    await run({ toolId: 'css.does_not_exist', inputs: {} });

    expect(captureMock).toHaveBeenCalledTimes(2);
    expect(captureMock.mock.calls[0]![0]).toBe('tool.run.started');
    expect(captureMock.mock.calls[1]![0]).toBe('tool.run.failed');
    expect(captureMock.mock.calls[1]![1]).toEqual(
      expect.objectContaining({
        errorCode: 'UNKNOWN_TOOL',
        errorMessage: expect.stringContaining('css-runner'),
        durationMs: expect.any(Number),
      }),
    );
  });

  it('stamps VALIDATION_FAILED on the failure payload', async () => {
    await run({
      toolId: 'css.gradient_generator',
      inputs: { type: 'linear', colors: ['nope-not-a-color'] },
    });

    expect(captureMock).toHaveBeenCalledTimes(2);
    expect(captureMock.mock.calls[1]![0]).toBe('tool.run.failed');
    expect(captureMock.mock.calls[1]![1]).toEqual(
      expect.objectContaining({ errorCode: 'VALIDATION_FAILED' }),
    );
  });

  it('stamps NOT_IMPLEMENTED for preprocessor_converter non-passthrough', async () => {
    await run({
      toolId: 'css.preprocessor_converter',
      inputs: { from: 'less', to: 'css', code: '@a: red; .x { color: @a; }' },
    });
    expect(captureMock).toHaveBeenCalledTimes(2);
    expect(captureMock.mock.calls[1]![1]).toEqual(
      expect.objectContaining({ errorCode: 'NOT_IMPLEMENTED' }),
    );
  });

  it('treats null userId as anonymous and emits isAnonymous=true', async () => {
    await run({
      toolId: 'css.border_radius_playground',
      inputs: { mode: 'uniform', radius: 8 },
      userId: null,
    });

    const startedPayload = captureMock.mock.calls[0]![1] as {
      isAnonymous: boolean;
      userId: string | null;
    };
    expect(startedPayload.isAnonymous).toBe(true);
    expect(startedPayload.userId).toBeNull();
  });

  it('never throws when posthog is absent (no-op telemetry)', async () => {
    uninstallPosthog();
    await expect(
      run({ toolId: 'css.checkbox_generator', inputs: { size: 20 } }),
    ).resolves.toEqual(expect.objectContaining({ ok: true }));
  });
});
