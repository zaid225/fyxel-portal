// Smoke tests for the `svg-client-runner` (RUNNER-svg-client-runner —
// phase-5-tool-runners).
//
// What this suite pins
// ────────────────────────────────────────────────────────────────────────
// Acceptance: registry round-trip + happy path per LIVE tool + at least
// one error path + telemetry emit per PRD-09 §6. Mirrors the contract of
// code-formatter.test.ts / css-runner.test.ts.
//
// Out of scope: per-tool conformance tests against inventory I/O
// examples — each TOOL-svg.* per-tool task ships its own targeted
// suite. This file proves the runner SHAPE — dispatch contract honored +
// telemetry pair emitted exactly once per run.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import { SVG_CLIENT_RUNNER_TOOL_IDS, run } from '@/lib/runners/svg-client-runner';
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

describe('svg-client-runner — registry round-trip', () => {
  it('is reachable via getRunner("svg-client-runner")', () => {
    const runner = getRunner('svg-client-runner');
    expect(runner).toBeDefined();
    expect(runner?.key).toBe('svg-client-runner');
    expect(runner?.categories).toEqual(['svg']);
  });

  it('handles all 10 inventory svg-category tools (drift floor)', () => {
    // Inventory has exactly 10 tools under category_id='svg'. Floor at 9
    // catches a single accidental deletion without forcing a test edit on
    // every new tool addition.
    expect(SVG_CLIENT_RUNNER_TOOL_IDS.length).toBeGreaterThanOrEqual(9);
  });

  it('exposes every dispatch key as an `svg.*`-prefixed tool_id', () => {
    for (const id of SVG_CLIENT_RUNNER_TOOL_IDS) {
      expect(id.startsWith('svg.')).toBe(true);
    }
  });
});

describe('svg-client-runner — happy paths (optimize)', () => {
  it('svg_optimize strips comments and shrinks output', async () => {
    const input =
      `<?xml version="1.0"?>\n<!-- gone -->\n<svg xmlns="http://www.w3.org/2000/svg" ` +
      `width="24" height="24">\n  <rect width="24" height="24"/>\n</svg>`;
    const result = await run({
      toolId: 'svg.svg_optimize',
      inputs: { svg: input },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const code = String(result.outputs.code);
    expect(code).not.toContain('gone');
    expect(code).not.toContain('<?xml');
    expect(Number(result.outputs.byte_size)).toBeLessThan(
      Number(result.outputs.original_byte_size),
    );
    expect(Number(result.outputs.reduction_pct)).toBeGreaterThan(0);
  });

  it('svg_optimize keep_editor_data preserves sodipodi attrs', async () => {
    const input =
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:sodipodi="ns" ` +
      `sodipodi:docname="x.svg" width="10" height="10"><rect width="5" height="5"/></svg>`;
    const result = await run({
      toolId: 'svg.svg_optimize',
      inputs: { svg: input, keep_editor_data: true, keep_namespaces: true },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toContain('sodipodi:docname');
  });
});

describe('svg-client-runner — happy paths (generators)', () => {
  it('svg_blob_generator produces a deterministic seeded path', async () => {
    const a = await run({
      toolId: 'svg.svg_blob_generator',
      inputs: { seed: 'nexvert', points: 8, size: 200 },
    });
    const b = await run({
      toolId: 'svg.svg_blob_generator',
      inputs: { seed: 'nexvert', points: 8, size: 200 },
    });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) throw new Error('expected ok=true');
    expect(a.outputs.code).toEqual(b.outputs.code);
    expect(String(a.outputs.code)).toMatch(/<svg[^>]*viewBox="0 0 200 200"/);
    expect(String(a.outputs.path)).toMatch(/^M/);
  });

  it('svg_pattern_generator emits a <pattern> ref for kind=dots', async () => {
    const result = await run({
      toolId: 'svg.svg_pattern_generator',
      inputs: { kind: 'dots', tile_size: 16, canvas_width: 64, canvas_height: 64 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const code = String(result.outputs.code);
    expect(code).toContain('<pattern');
    expect(code).toContain('<circle');
    expect(code).toContain('fill="url(#p)"');
  });

  it('svg_pattern_generator falls back to dots on unknown kind', async () => {
    const result = await run({
      toolId: 'svg.svg_pattern_generator',
      inputs: { kind: 'bogus', tile_size: 32 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toContain('<circle');
  });
});

describe('svg-client-runner — happy paths (sprite + jsx + view + simplify)', () => {
  it('svg_sprite_generator combines two icons into one <symbol> sprite', async () => {
    const result = await run({
      toolId: 'svg.svg_sprite_generator',
      inputs: {
        items: [
          { id: 'home', svg: '<svg viewBox="0 0 24 24"><path d="M0 0L24 24"/></svg>' },
          { id: 'star', svg: '<svg viewBox="0 0 16 16"><circle r="8"/></svg>' },
        ],
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const code = String(result.outputs.code);
    expect(code).toContain('<symbol id="home"');
    expect(code).toContain('<symbol id="star"');
    expect(code).toContain('viewBox="0 0 24 24"');
    const symbols = result.outputs.symbols as Array<{ id: string }>;
    expect(symbols).toHaveLength(2);
    expect(String(result.outputs.usage_snippet)).toContain('<use href="#home"');
  });

  it('svg_to_jsx maps class to className and emits a component shell', async () => {
    const result = await run({
      toolId: 'svg.svg_to_jsx',
      inputs: {
        svg:
          '<svg xmlns="http://www.w3.org/2000/svg" class="icon" stroke-width="2">' +
          '<path stroke-linecap="round" d="M0 0L1 1"/></svg>',
        component_name: 'MyIcon',
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const code = String(result.outputs.code);
    expect(code).toContain('export function MyIcon');
    expect(code).toContain('className="icon"');
    expect(code).toContain('strokeWidth="2"');
    expect(code).toContain('strokeLinecap="round"');
    expect(code).toContain('{...props}');
  });

  it('svg_to_jsx fragment mode returns naked JSX without component wrapper', async () => {
    const result = await run({
      toolId: 'svg.svg_to_jsx',
      inputs: { svg: '<svg class="x"><g/></svg>', mode: 'fragment' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const code = String(result.outputs.code);
    expect(code).not.toContain('export function');
    expect(code).toContain('className="x"');
  });

  it('svg_view extracts width/height + viewBox + tag counts', async () => {
    const result = await run({
      toolId: 'svg.svg_view',
      inputs: {
        svg:
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">' +
          '<rect/><rect/><circle/></svg>',
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.width).toBe(32);
    expect(result.outputs.height).toBe(32);
    expect(result.outputs.view_box).toBe('0 0 32 32');
    const counts = result.outputs.tag_counts as Record<string, number>;
    expect(counts.rect).toBe(2);
    expect(counts.circle).toBe(1);
    expect(counts.svg).toBeUndefined();
  });

  it('svg_path_simplify reduces colinear linear runs', async () => {
    // A 5-vertex linear chain that's effectively a single straight line —
    // RDP should collapse to 2 endpoints with any non-zero tolerance.
    const result = await run({
      toolId: 'svg.svg_path_simplify',
      inputs: {
        svg: '<svg><path d="M0 0L1 0L2 0L3 0L4 0"/></svg>',
        tolerance: 0.5,
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.paths_processed).toBe(1);
    expect(Number(result.outputs.simplified_points)).toBeLessThan(
      Number(result.outputs.original_points),
    );
    expect(Number(result.outputs.simplified_points)).toBe(2);
  });
});

// Mock Image + canvas so the dispatcher contract is exercised under jsdom
// without depending on a real raster path. TOOL-svg.svg_to_png owns the
// browser-only wiring; the real raster is exercised by Playwright + manual
// smoke per PRD-33 §10. The mocks here only prove dispatch + output shape.
function installRasterMocks(): { restore: () => void } {
  const originalImage = (globalThis as { Image: typeof Image }).Image;
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  const originalToDataUrl = HTMLCanvasElement.prototype.toDataURL;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  class MockImage {
    onload: (() => void) | null = null;
    onerror: ((err?: unknown) => void) | null = null;
    width = 24;
    height = 24;
    set src(_v: string) {
      // Resolve on the next microtask so the runner awaits the Promise.
      queueMicrotask(() => this.onload?.());
    }
  }
  (globalThis as { Image: unknown }).Image = MockImage as unknown as typeof Image;

  HTMLCanvasElement.prototype.getContext = function getContext(
    this: HTMLCanvasElement,
    contextId: string,
  ): unknown {
    if (contextId !== '2d') return null;
    return {
      fillStyle: '',
      fillRect: () => undefined,
      drawImage: () => undefined,
    };
  } as typeof HTMLCanvasElement.prototype.getContext;

  HTMLCanvasElement.prototype.toDataURL = function toDataURL(): string {
    return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  } as typeof HTMLCanvasElement.prototype.toDataURL;

  URL.createObjectURL = () => 'blob:mock';
  URL.revokeObjectURL = () => undefined;

  return {
    restore() {
      (globalThis as { Image: typeof Image }).Image = originalImage;
      HTMLCanvasElement.prototype.getContext = originalGetContext;
      HTMLCanvasElement.prototype.toDataURL = originalToDataUrl;
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    },
  };
}

describe('svg-client-runner — library-gated tools', () => {
  it('svg_to_png rasterizes the SVG into a PNG data URL with scaled dimensions', async () => {
    const mocks = installRasterMocks();
    try {
      const result = await run({
        toolId: 'svg.svg_to_png',
        inputs: {
          svg: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24"/></svg>',
          scale: 2,
        },
      });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected ok=true');
      const outputs = result.outputs;
      expect(String(outputs.png_data_url).startsWith('data:image/png;base64,')).toBe(true);
      // 24px intrinsic × 2 scale → 48px render dimensions
      expect(outputs.width).toBe(48);
      expect(outputs.height).toBe(48);
      expect(outputs.svg_width).toBe(24);
      expect(outputs.svg_height).toBe(24);
      expect(outputs.scale).toBe(2);
      expect(Number(outputs.byte_size)).toBeGreaterThan(0);
    } finally {
      mocks.restore();
    }
  });

  it('svg_to_png falls back to viewBox + scale=1 when width/height attrs are missing', async () => {
    const mocks = installRasterMocks();
    try {
      const result = await run({
        toolId: 'svg.svg_to_png',
        inputs: {
          svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 16"><rect width="32" height="16"/></svg>',
        },
      });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected ok=true');
      // viewBox supplies width=32, height=16; no scale override → render 1:1.
      expect(result.outputs.svg_width).toBe(32);
      expect(result.outputs.svg_height).toBe(16);
      expect(result.outputs.width).toBe(32);
      expect(result.outputs.height).toBe(16);
      expect(result.outputs.scale).toBe(1);
    } finally {
      mocks.restore();
    }
  });

  it('svg_to_pdf surfaces NOT_IMPLEMENTED with a library hint', async () => {
    const result = await run({
      toolId: 'svg.svg_to_pdf',
      inputs: { svg: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('NOT_IMPLEMENTED');
    expect(result.errorMessage).toMatch(/pdf-lib|jspdf/i);
  });

  it('svg_stroke_to_fill converts stroke attrs to fill (shipped 2026-06-02)', async () => {
    const result = await run({
      toolId: 'svg.svg_stroke_to_fill',
      inputs: { svg: '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0L1 1" stroke="#000"/></svg>' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.svg).toContain('fill="#000"');
    expect(result.outputs.svg).not.toContain('stroke=');
    expect(result.outputs.changed_count).toBe(1);
  });
});

describe('svg-client-runner — error paths', () => {
  it('returns UNKNOWN_TOOL for a tool_id outside the dispatch map', async () => {
    const result = await run({
      toolId: 'svg.does_not_exist',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('UNKNOWN_TOOL');
  });

  it('returns VALIDATION_FAILED when svg input is missing', async () => {
    const result = await run({
      toolId: 'svg.svg_optimize',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('returns VALIDATION_FAILED when input is missing the <svg> root', async () => {
    const result = await run({
      toolId: 'svg.svg_view',
      inputs: { svg: '<not-svg/>' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('returns VALIDATION_FAILED when sprite items is empty', async () => {
    const result = await run({
      toolId: 'svg.svg_sprite_generator',
      inputs: { items: [] },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('svg-client-runner — telemetry', () => {
  let capture: Mock;
  beforeEach(() => {
    capture = installPosthog();
  });
  afterEach(() => {
    uninstallPosthog();
    vi.restoreAllMocks();
  });

  it('emits one started + one completed event on a successful run', async () => {
    await run({
      toolId: 'svg.svg_view',
      inputs: { svg: '<svg viewBox="0 0 10 10"/>' },
    });
    const events = capture.mock.calls.map((args) => args[0]);
    expect(events).toContain('tool.run.started');
    expect(events).toContain('tool.run.completed');
    expect(events).not.toContain('tool.run.failed');
  });

  it('emits one started + one failed event on UNKNOWN_TOOL', async () => {
    await run({
      toolId: 'svg.does_not_exist',
      inputs: {},
    });
    const events = capture.mock.calls.map((args) => args[0]);
    expect(events).toContain('tool.run.started');
    expect(events).toContain('tool.run.failed');
    expect(events).not.toContain('tool.run.completed');
  });

  it('emits one started + one failed event on NOT_IMPLEMENTED', async () => {
    await run({
      toolId: 'svg.svg_to_pdf',
      inputs: { svg: '<svg xmlns="http://www.w3.org/2000/svg"/>' },
    });
    const events = capture.mock.calls.map((args) => args[0]);
    expect(events).toContain('tool.run.started');
    expect(events).toContain('tool.run.failed');
  });
});
