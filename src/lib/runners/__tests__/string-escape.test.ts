// Smoke tests for the `string-escape` runner (RUNNER-string-escape —
// phase-5-tool-runners).
//
// What this suite pins
// ────────────────────────────────────────────────────────────────────────
//   - Registry round-trip via `getRunner('string-escape')`.
//   - Drift floor on tool count + tool_id namespace.
//   - Happy path per LIVE tool (html_entities_encode, html_entities_decode)
//     — value-exact assertions are safe here since both handlers are
//     deterministic.
//   - Round-trip property: decode(encode(x)) === x for ASCII inputs that
//     contain the dangerous five.
//   - Error path per error code (`UNKNOWN_TOOL`, `VALIDATION_FAILED`).
//   - Telemetry pair emission per PRD-09 §6.
//
// Mirrors random-data.test.ts / hash-generator.test.ts.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import {
  STRING_ESCAPE_TOOL_IDS,
  __htmlEntitiesDecodeForTests,
  __htmlEntitiesEncodeForTests,
  run,
} from '@/lib/runners/string-escape';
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

describe('string-escape — registry round-trip', () => {
  it('is reachable via getRunner("string-escape")', () => {
    const runner = getRunner('string-escape');
    expect(runner).toBeDefined();
    expect(runner?.key).toBe('string-escape');
    expect(runner?.categories).toEqual(['encoding_security']);
  });

  it('handles all 2 inventory string-escape tools (drift floor)', () => {
    // 2 tools have `runner_key: string-escape` in TOOLS_INVENTORY.json:
    // html_entities_encode + html_entities_decode. Floor at 2 catches
    // accidental removal.
    expect(STRING_ESCAPE_TOOL_IDS.length).toBeGreaterThanOrEqual(2);
  });

  it('exposes the 2 expected tool_ids', () => {
    expect(STRING_ESCAPE_TOOL_IDS).toEqual(
      expect.arrayContaining([
        'encoding_security.html_entities_encode',
        'encoding_security.html_entities_decode',
      ]),
    );
  });

  it('exposes every dispatch key as an `encoding_security.*`-prefixed tool_id', () => {
    for (const id of STRING_ESCAPE_TOOL_IDS) {
      expect(id.startsWith('encoding_security.')).toBe(true);
    }
  });
});

describe('string-escape — html_entities_encode', () => {
  it('escapes the 5 dangerous chars via the dispatcher (verbatim parity with prior encoding_security-runner output)', async () => {
    const result = await run({
      toolId: 'encoding_security.html_entities_encode',
      inputs: { text: `<div class="a">&'</div>` },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect((result.outputs as { text: string }).text).toBe(
      '&lt;div class=&quot;a&quot;&gt;&amp;&#39;&lt;/div&gt;',
    );
  });

  it('leaves non-dangerous ASCII untouched', () => {
    const out = __htmlEntitiesEncodeForTests({
      text: 'Hello, world! 123 abc-xyz_42',
    }) as { text: string };
    expect(out.text).toBe('Hello, world! 123 abc-xyz_42');
  });

  it('handles empty string input', () => {
    const out = __htmlEntitiesEncodeForTests({ text: '' }) as { text: string };
    expect(out.text).toBe('');
  });

  it('escapes every occurrence (not just the first)', () => {
    const out = __htmlEntitiesEncodeForTests({ text: '<<>>&&' }) as { text: string };
    expect(out.text).toBe('&lt;&lt;&gt;&gt;&amp;&amp;');
  });

  it('uses numeric &#39; for single-quote (not &apos;)', () => {
    // &apos; is XML-only; older HTML parsers may not recognize it. Numeric
    // form is universally supported.
    const out = __htmlEntitiesEncodeForTests({ text: "it's" }) as { text: string };
    expect(out.text).toBe('it&#39;s');
    expect(out.text).not.toContain('&apos;');
  });

  it('rejects missing text input with VALIDATION_FAILED', async () => {
    const result = await run({
      toolId: 'encoding_security.html_entities_encode',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/text/);
  });

  it('rejects non-string text input with VALIDATION_FAILED', async () => {
    const result = await run({
      toolId: 'encoding_security.html_entities_encode',
      inputs: { text: 12345 },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('string-escape — html_entities_decode', () => {
  it('decodes named + decimal + hex numeric entities via the dispatcher', async () => {
    const result = await run({
      toolId: 'encoding_security.html_entities_decode',
      inputs: { text: '&amp;&lt;&#65;&#x42;' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect((result.outputs as { text: string }).text).toBe('&<AB');
  });

  it('decodes the full supported named-entity set', () => {
    const out = __htmlEntitiesDecodeForTests({
      text: '&amp;|&lt;|&gt;|&quot;|&apos;|&nbsp;',
    }) as { text: string };
    expect(out.text).toBe('&|<|>|"|\'| ');
  });

  it('leaves unknown named entities untouched (non-destructive)', () => {
    const out = __htmlEntitiesDecodeForTests({
      text: 'foo &copy; bar &mdash; baz',
    }) as { text: string };
    // copy + mdash aren't in our compact set — pass through unchanged.
    expect(out.text).toBe('foo &copy; bar &mdash; baz');
  });

  it('decodes uppercase hex entities (&#xFF; not just &#xff;)', () => {
    const out = __htmlEntitiesDecodeForTests({ text: '&#xFF;' }) as { text: string };
    expect(out.text).toBe(String.fromCodePoint(0xff));
  });

  it('decodes supplementary-plane code points (emoji)', () => {
    const out = __htmlEntitiesDecodeForTests({ text: '&#x1F600;' }) as { text: string };
    expect(out.text).toBe('😀');
  });

  it('leaves out-of-range numeric references unchanged', () => {
    // 0x110000 is one past the Unicode max (0x10FFFF) — should not decode.
    const out = __htmlEntitiesDecodeForTests({ text: '&#x110000;' }) as { text: string };
    expect(out.text).toBe('&#x110000;');
  });

  it('leaves bare ampersands (not entity references) untouched', () => {
    const out = __htmlEntitiesDecodeForTests({ text: 'a & b' }) as { text: string };
    expect(out.text).toBe('a & b');
  });

  it('handles empty string input', () => {
    const out = __htmlEntitiesDecodeForTests({ text: '' }) as { text: string };
    expect(out.text).toBe('');
  });

  it('rejects missing text input with VALIDATION_FAILED', async () => {
    const result = await run({
      toolId: 'encoding_security.html_entities_decode',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('string-escape — round-trip property', () => {
  it('decode(encode(x)) === x for an ASCII string containing all dangerous chars', () => {
    const original = `<a href="/x?b=1&c=2">it's <b>ok</b></a>`;
    const encoded = (__htmlEntitiesEncodeForTests({ text: original }) as { text: string }).text;
    const decoded = (__htmlEntitiesDecodeForTests({ text: encoded }) as { text: string }).text;
    expect(decoded).toBe(original);
  });
});

describe('string-escape — error paths', () => {
  it('returns UNKNOWN_TOOL for an unregistered tool_id', async () => {
    const result = await run({
      toolId: 'encoding_security.never_existed',
      inputs: { text: 'x' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('UNKNOWN_TOOL');
    expect(result.errorMessage).toContain('string-escape');
  });
});

describe('string-escape — telemetry emit (PRD-09 §6)', () => {
  let captureMock: Mock;

  beforeEach(() => {
    captureMock = installPosthog();
  });

  afterEach(() => {
    uninstallPosthog();
  });

  it('emits one start/completed pair on success with runnerKey=string-escape', async () => {
    await run({
      toolId: 'encoding_security.html_entities_encode',
      inputs: { text: '<x>' },
      toolSlug: '/tools/encoding-security/html-entities-encode',
      userId: 'user_xyz',
    });

    expect(captureMock).toHaveBeenCalledTimes(2);
    const [startedName, startedPayload] = captureMock.mock.calls[0]!;
    const [completedName, completedPayload] = captureMock.mock.calls[1]!;

    expect(startedName).toBe('tool.run.started');
    expect(startedPayload).toEqual(
      expect.objectContaining({
        toolId: 'encoding_security.html_entities_encode',
        toolSlug: '/tools/encoding-security/html-entities-encode',
        userId: 'user_xyz',
        isAnonymous: false,
        runnerKey: 'string-escape',
        runId: expect.any(String),
      }),
    );
    expect(completedName).toBe('tool.run.completed');
    expect(completedPayload).toEqual(
      expect.objectContaining({
        runId: startedPayload.runId,
        toolId: 'encoding_security.html_entities_encode',
        outputStorageStrategy: 'inline',
      }),
    );
  });

  it('emits start + failed (UNKNOWN_TOOL) for an unrecognized tool_id', async () => {
    await run({
      toolId: 'encoding_security.no_such_thing',
      inputs: { text: 'x' },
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
      toolId: 'encoding_security.html_entities_encode',
      inputs: {},
    });
    expect(captureMock).toHaveBeenCalledTimes(2);
    const [, failedPayload] = captureMock.mock.calls[1]!;
    expect(failedPayload).toEqual(
      expect.objectContaining({ errorCode: 'VALIDATION_FAILED' }),
    );
  });

  it('emits isAnonymous=true when no userId is provided', async () => {
    await run({
      toolId: 'encoding_security.html_entities_encode',
      inputs: { text: 'plain' },
    });
    const [, startedPayload] = captureMock.mock.calls[0]!;
    expect(startedPayload).toEqual(
      expect.objectContaining({ isAnonymous: true, userId: null }),
    );
  });
});
