// Smoke tests for the `json_data-runner` (RUNNER-json_data-runner — phase-5).
//
// What this suite pins
// ────────────────────────────────────────────────────────────────────────
// Acceptance: happy path + at least one error path + telemetry per PRD-09 §6.
// Mirror of the text-runner suite — proves runner SHAPE + dispatch contract,
// not every handler's deep domain logic (those tests live in the per-tool
// TOOL-json_data-* iterations).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import { JSON_DATA_RUNNER_TOOL_IDS, run } from '@/lib/runners/json_data-runner';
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

describe('json_data-runner — registry round-trip', () => {
  it('is reachable via getRunner("json_data-runner")', () => {
    const runner = getRunner('json_data-runner');
    expect(runner).toBeDefined();
    expect(runner?.key).toBe('json_data-runner');
    expect(runner?.categories).toEqual(['json_data']);
  });

  it('handles all 30 inventory json_data tools', () => {
    // Inventory floor — the inventory has 30 json_data tools. If this drops
    // below 28 something has been silently deleted from the dispatch map.
    expect(JSON_DATA_RUNNER_TOOL_IDS.length).toBeGreaterThanOrEqual(28);
  });

  it('exposes every dispatch key as a `json_data.*`-prefixed tool_id', () => {
    for (const id of JSON_DATA_RUNNER_TOOL_IDS) {
      expect(id.startsWith('json_data.')).toBe(true);
    }
  });
});

describe('json_data-runner — happy path', () => {
  it('json_format pretty-prints JSON with the given indent', async () => {
    const result = await run({
      toolId: 'json_data.json_format',
      inputs: { json: '{"a":1,"b":2}', indent: '2' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({
      text: '{\n  "a": 1,\n  "b": 2\n}',
      valid: true,
    });
  });

  it('json_minify strips whitespace', async () => {
    const result = await run({
      toolId: 'json_data.json_minify',
      inputs: { json: '{ "a" : 1, "b": [1, 2] }' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({ text: '{"a":1,"b":[1,2]}' });
  });

  it('json_validate returns valid=true on good JSON', async () => {
    const result = await run({
      toolId: 'json_data.json_validate',
      inputs: { json: '{"ok":true}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({ valid: true });
  });

  it('json_validate returns valid=false with location on bad JSON', async () => {
    const result = await run({
      toolId: 'json_data.json_validate',
      inputs: { json: '{"oops": }' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const outputs = result.outputs as { valid: boolean; error: string | null };
    expect(outputs.valid).toBe(false);
    expect(outputs.error).toMatch(/JSON|Unexpected/);
  });

  it('json_sort sorts object keys recursively', async () => {
    const result = await run({
      toolId: 'json_data.json_sort',
      inputs: { json: '{"b":1,"a":{"d":2,"c":3}}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const outputs = result.outputs as { text: string };
    const reparsed = JSON.parse(outputs.text) as Record<string, unknown>;
    expect(Object.keys(reparsed)).toEqual(['a', 'b']);
    expect(Object.keys(reparsed.a as Record<string, unknown>)).toEqual(['c', 'd']);
  });

  it('json_flatten produces dot-notation map', async () => {
    const result = await run({
      toolId: 'json_data.json_flatten',
      inputs: { json: '{"a":{"b":1,"c":[10,20]}}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({
      flat: {
        'a.b': 1,
        'a.c[0]': 10,
        'a.c[1]': 20,
      },
    });
  });

  it('json_to_csv converts an array of objects', async () => {
    const result = await run({
      toolId: 'json_data.json_to_csv',
      inputs: { json: '[{"a":1,"b":2},{"a":3,"b":4}]' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({
      text: 'a,b\n1,2\n3,4',
      row_count: 2,
    });
  });

  it('csv_to_json parses CSV with headers', async () => {
    const result = await run({
      toolId: 'json_data.csv_to_json',
      inputs: { csv: 'a,b\n1,2\n3,4', has_header: true },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({
      json: [
        { a: '1', b: '2' },
        { a: '3', b: '4' },
      ],
      row_count: 2,
    });
  });

  it('csv_to_json handles quoted fields with embedded delimiters', async () => {
    const result = await run({
      toolId: 'json_data.csv_to_json',
      inputs: { csv: 'name,desc\n"Alice","She said ""hi"""\n"Bob","one, two"', has_header: true },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({
      json: [
        { name: 'Alice', desc: 'She said "hi"' },
        { name: 'Bob', desc: 'one, two' },
      ],
    });
  });

  it('json_diff reports adds / removes / replaces', async () => {
    const result = await run({
      toolId: 'json_data.json_diff',
      inputs: {
        json_a: '{"a":1,"b":2,"c":3}',
        json_b: '{"a":1,"b":99,"d":4}',
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({
      additions: 1, // d
      deletions: 1, // c
      changes: 1, // b
      identical: false,
    });
  });

  it('json_repair fixes trailing commas + single quotes + unquoted keys', async () => {
    const result = await run({
      toolId: 'json_data.json_repair',
      inputs: { broken_json: "{ name: 'Alice', age: 30, }" },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const outputs = result.outputs as { repaired: boolean; text: string };
    expect(outputs.repaired).toBe(true);
    expect(JSON.parse(outputs.text)).toEqual({ name: 'Alice', age: 30 });
  });

  it('jsonc_to_json strips comments and trailing commas', async () => {
    const result = await run({
      toolId: 'json_data.jsonc_to_json',
      inputs: { jsonc: '{\n  // a comment\n  "a": 1, /* block */\n  "b": [1, 2,]\n}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const outputs = result.outputs as { text: string };
    expect(JSON.parse(outputs.text)).toEqual({ a: 1, b: [1, 2] });
  });

  it('json_search finds matches by key', async () => {
    const result = await run({
      toolId: 'json_data.json_search',
      inputs: {
        json: '{"name":"Alice","tags":["dev","jsoner"]}',
        query: 'name',
        search_in: 'keys',
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const outputs = result.outputs as { count: number; matches: { matched: string }[] };
    expect(outputs.count).toBeGreaterThan(0);
    expect(outputs.matches[0]!.matched).toBe('key');
  });

  it('json_schema_generator produces a draft-07 schema', async () => {
    const result = await run({
      toolId: 'json_data.json_schema_generator',
      inputs: { json: '{"name":"Alice","age":30,"tags":["a"]}', schema_version: 'draft-07' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const outputs = result.outputs as { schema: Record<string, unknown> };
    expect(outputs.schema).toMatchObject({
      $schema: 'http://json-schema.org/draft-07/schema#',
      type: 'object',
      properties: {
        name: { type: 'string' },
        age: { type: 'integer' },
        tags: { type: 'array', items: { type: 'string' } },
      },
    });
  });
});

describe('json_data-runner — error paths', () => {
  it('returns UNKNOWN_TOOL for an unregistered tool_id', async () => {
    const result = await run({
      toolId: 'json_data.nonexistent_tool',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('UNKNOWN_TOOL');
    expect(result.errorMessage).toContain('json_data-runner');
  });

  it('returns VALIDATION_FAILED when required input is missing', async () => {
    const result = await run({
      toolId: 'json_data.json_format',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/json/);
  });

  it('returns VALIDATION_FAILED on invalid JSON input', async () => {
    const result = await run({
      toolId: 'json_data.json_format',
      inputs: { json: '{not json' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('returns VALIDATION_FAILED when json_to_csv input is not an array', async () => {
    const result = await run({
      toolId: 'json_data.json_to_csv',
      inputs: { json: '{"a":1}' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/array/);
  });

  // `json_data.yaml_to_json` was NOT_IMPLEMENTED until the TOOL-yaml_to_json
  // iteration wired js-yaml. The dedicated page test
  // (`pages/tools/json-data/yaml-to-json/__tests__/YamlToJsonPage.test.tsx`)
  // pins the wired runner contract end-to-end (happy path, nested map,
  // top-level sequence, malformed-YAML VALIDATION_FAILED, !!js/function
  // safe-load rejection). Keeping a single sanity check here so the
  // runner module test still exercises the success branch.
  it('returns ok=true with pretty JSON for wired YAML→JSON tool', async () => {
    const result = await run({
      toolId: 'json_data.yaml_to_json',
      inputs: { yaml: 'a: 1' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect((result.outputs as { text: string }).text).toBe('{\n  "a": 1\n}');
  });

  it('xml_to_json now wired via fast-xml-parser — returns ok with JSON text', async () => {
    const result = await run({
      toolId: 'json_data.xml_to_json',
      inputs: { text: '<root><a>1</a></root>' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(typeof (result.outputs as { text: string }).text).toBe('string');
    expect((result.outputs as { text: string }).text).toContain('"root"');
  });
});

describe('json_data-runner — telemetry emit', () => {
  let captureMock: Mock;

  beforeEach(() => {
    captureMock = installPosthog();
  });

  afterEach(() => {
    uninstallPosthog();
  });

  it('emits tool.run.started followed by tool.run.completed on success', async () => {
    await run({
      toolId: 'json_data.json_minify',
      inputs: { json: '{"a":1}' },
      toolSlug: '/tools/json-data/json-minifier',
      userId: 'user_abc',
    });

    expect(captureMock).toHaveBeenCalledTimes(2);
    const [startedName, startedPayload] = captureMock.mock.calls[0]!;
    const [completedName, completedPayload] = captureMock.mock.calls[1]!;

    expect(startedName).toBe('tool.run.started');
    expect(startedPayload).toEqual(
      expect.objectContaining({
        toolId: 'json_data.json_minify',
        toolSlug: '/tools/json-data/json-minifier',
        userId: 'user_abc',
        isAnonymous: false,
        runnerKey: 'json_data-runner',
        inputByteSize: expect.any(Number),
        runId: expect.any(String),
      }),
    );

    expect(completedName).toBe('tool.run.completed');
    expect(completedPayload).toEqual(
      expect.objectContaining({
        toolId: 'json_data.json_minify',
        toolSlug: '/tools/json-data/json-minifier',
        userId: 'user_abc',
        isAnonymous: false,
        durationMs: expect.any(Number),
        outputByteSize: expect.any(Number),
        outputStorageStrategy: 'inline',
      }),
    );

    expect((completedPayload as { runId: string }).runId).toBe((startedPayload as { runId: string }).runId);
  });

  it('emits tool.run.started followed by tool.run.failed on UNKNOWN_TOOL', async () => {
    await run({ toolId: 'json_data.nope', inputs: {} });

    expect(captureMock).toHaveBeenCalledTimes(2);
    expect(captureMock.mock.calls[0]![0]).toBe('tool.run.started');
    expect(captureMock.mock.calls[1]![0]).toBe('tool.run.failed');
    expect(captureMock.mock.calls[1]![1]).toEqual(
      expect.objectContaining({
        errorCode: 'UNKNOWN_TOOL',
        errorMessage: expect.stringContaining('json_data-runner'),
      }),
    );
  });

  it('toml_to_json now wired via smol-toml — emits success telemetry', async () => {
    await run({ toolId: 'json_data.toml_to_json', inputs: { text: 'a = 1' } });
    expect(captureMock.mock.calls[1]![0]).toBe('tool.run.completed');
  });

  it('treats null userId as anonymous', async () => {
    await run({
      toolId: 'json_data.json_validate',
      inputs: { json: '{}' },
      userId: null,
    });

    const startedPayload = captureMock.mock.calls[0]![1] as { isAnonymous: boolean; userId: string | null };
    expect(startedPayload.isAnonymous).toBe(true);
    expect(startedPayload.userId).toBeNull();
  });

  it('never throws when posthog is absent (no-op telemetry)', async () => {
    uninstallPosthog();
    await expect(run({ toolId: 'json_data.json_validate', inputs: { json: '{}' } })).resolves.toEqual(
      expect.objectContaining({ ok: true }),
    );
  });
});
