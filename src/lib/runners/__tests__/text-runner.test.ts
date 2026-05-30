// Smoke tests for the `text-runner` (RUNNER-text-runner — phase-5).
//
// What this suite pins
// ────────────────────────────────────────────────────────────────────────
// The acceptance criteria require: happy path + at least one error path
// + telemetry emit per PRD-09 §6. We cover all three categories in this
// file, plus a registry round-trip so the runner is reachable via
// `getRunner('text-runner')`.
//
// Out of scope: per-tool conformance tests. The 33 per-tool
// TOOL-text-* tasks each ship their own targeted tests against the
// inventory's input/output examples (per-tool acceptance criteria own
// the deep coverage). This file proves the runner SHAPE, not every
// handler's domain logic.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import { TEXT_RUNNER_TOOL_IDS, run } from '@/lib/runners/text-runner';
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

describe('text-runner — registry round-trip', () => {
  it('is reachable via getRunner("text-runner")', () => {
    const runner = getRunner('text-runner');
    expect(runner).toBeDefined();
    expect(runner?.key).toBe('text-runner');
    expect(runner?.categories).toEqual(['text']);
  });

  it('handles a non-trivial number of text tools', () => {
    // Sanity floor — the inventory has 33 text tools. If this drops below
    // 30 something has been silently deleted from the dispatch map.
    expect(TEXT_RUNNER_TOOL_IDS.length).toBeGreaterThanOrEqual(30);
  });

  it('exposes every dispatch key as a `text.*`-prefixed tool_id', () => {
    for (const id of TEXT_RUNNER_TOOL_IDS) {
      expect(id.startsWith('text.')).toBe(true);
    }
  });
});

describe('text-runner — happy path', () => {
  it('case_converter to UPPER returns expected text + ok=true', async () => {
    const result = await run({
      toolId: 'text.case_converter',
      inputs: { text: 'hello world', format: 'upper' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({ text: 'HELLO WORLD' });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
    expect(result.outputByteSize).toBeGreaterThan(0);
  });

  it('word_counter returns counts object', async () => {
    const result = await run({
      toolId: 'text.word_counter',
      inputs: { text: 'one two three four five' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toEqual(
      expect.objectContaining({
        counts: expect.objectContaining({
          words: 5,
          characters: 23,
          sentences: 0,
        }),
      }),
    );
  });

  it('morse_encode converts plain text to dots/dashes', async () => {
    const result = await run({
      toolId: 'text.morse_encode',
      inputs: { text: 'SOS' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({ text: '... --- ...' });
  });

  it('text_to_slug normalises accented input', async () => {
    const result = await run({
      toolId: 'text.text_to_slug',
      inputs: { text: 'Héllo Wörld 2026!' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({ slug: 'hello-world-2026' });
  });
});

describe('text-runner — error paths', () => {
  it('returns UNKNOWN_TOOL for an unregistered tool_id', async () => {
    const result = await run({
      toolId: 'text.nonexistent_tool',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('UNKNOWN_TOOL');
    expect(result.errorMessage).toContain('text-runner');
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('returns VALIDATION_FAILED when required input is missing', async () => {
    const result = await run({
      toolId: 'text.case_converter',
      inputs: { format: 'upper' }, // no `text`
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/text/);
  });

  it('returns VALIDATION_FAILED for an unsupported case_converter format', async () => {
    const result = await run({
      toolId: 'text.case_converter',
      inputs: { text: 'hello', format: 'martian' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('returns NOT_IMPLEMENTED for library-gated tools', async () => {
    // Sentinel history:
    //   - markdown_to_html (until TOOL-text.markdown_to_html shipped marked + dompurify)
    //   - html_to_markdown (until TOOL-text.html_to_markdown shipped turndown — 2026-05-30)
    //   - ascii_art_generator (until TOOL-text.ascii_art_generator shipped a
    //     built-in 5×5 Block font instead of figlet — 2026-05-30)
    //   - text_to_handwriting (current — needs `jspdf`, server-side preferred)
    const result = await run({
      toolId: 'text.text_to_handwriting',
      inputs: { text: 'Hello' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('NOT_IMPLEMENTED');
    expect(result.errorMessage).toMatch(/jspdf/i);
  });
});

describe('text-runner — telemetry emit', () => {
  let captureMock: Mock;

  beforeEach(() => {
    captureMock = installPosthog();
  });

  afterEach(() => {
    uninstallPosthog();
  });

  it('emits tool.run.started followed by tool.run.completed on success', async () => {
    await run({
      toolId: 'text.word_counter',
      inputs: { text: 'hi there' },
      toolSlug: '/tools/text/word-counter',
      userId: 'user_123',
    });

    expect(captureMock).toHaveBeenCalledTimes(2);
    const [startedName, startedPayload] = captureMock.mock.calls[0]!;
    const [completedName, completedPayload] = captureMock.mock.calls[1]!;

    expect(startedName).toBe('tool.run.started');
    expect(startedPayload).toEqual(
      expect.objectContaining({
        toolId: 'text.word_counter',
        toolSlug: '/tools/text/word-counter',
        userId: 'user_123',
        isAnonymous: false,
        runnerKey: 'text-runner',
        inputByteSize: expect.any(Number),
        runId: expect.any(String),
      }),
    );

    expect(completedName).toBe('tool.run.completed');
    expect(completedPayload).toEqual(
      expect.objectContaining({
        toolId: 'text.word_counter',
        toolSlug: '/tools/text/word-counter',
        userId: 'user_123',
        isAnonymous: false,
        durationMs: expect.any(Number),
        outputByteSize: expect.any(Number),
        outputStorageStrategy: 'inline',
      }),
    );

    // Both terminal events share the same runId as the started event.
    expect((completedPayload as { runId: string }).runId).toBe((startedPayload as { runId: string }).runId);
  });

  it('emits tool.run.started followed by tool.run.failed on UNKNOWN_TOOL', async () => {
    await run({ toolId: 'text.nope', inputs: {} });

    expect(captureMock).toHaveBeenCalledTimes(2);
    expect(captureMock.mock.calls[0]![0]).toBe('tool.run.started');
    expect(captureMock.mock.calls[1]![0]).toBe('tool.run.failed');
    expect(captureMock.mock.calls[1]![1]).toEqual(
      expect.objectContaining({
        errorCode: 'UNKNOWN_TOOL',
        errorMessage: expect.stringContaining('text-runner'),
        durationMs: expect.any(Number),
      }),
    );
  });

  it('emits tool.run.failed with NOT_IMPLEMENTED for library-gated tools', async () => {
    // text_to_handwriting is now the LAST NOT_IMPLEMENTED text tool
    // (ascii_art_generator promoted 2026-05-30 with TOOL-text.ascii_art_generator
    // using a built-in 5×5 Block font instead of figlet).
    await run({ toolId: 'text.text_to_handwriting', inputs: { text: 'X' } });

    expect(captureMock).toHaveBeenCalledTimes(2);
    expect(captureMock.mock.calls[1]![0]).toBe('tool.run.failed');
    expect(captureMock.mock.calls[1]![1]).toEqual(
      expect.objectContaining({ errorCode: 'NOT_IMPLEMENTED' }),
    );
  });

  it('treats null userId as anonymous and emits isAnonymous=true', async () => {
    await run({
      toolId: 'text.character_counter',
      inputs: { text: 'abc' },
      userId: null,
    });

    const startedPayload = captureMock.mock.calls[0]![1] as { isAnonymous: boolean; userId: string | null };
    expect(startedPayload.isAnonymous).toBe(true);
    expect(startedPayload.userId).toBeNull();
  });

  it('never throws when posthog is absent (no-op telemetry)', async () => {
    uninstallPosthog();
    await expect(run({ toolId: 'text.character_counter', inputs: { text: 'x' } })).resolves.toEqual(
      expect.objectContaining({ ok: true }),
    );
  });
});
