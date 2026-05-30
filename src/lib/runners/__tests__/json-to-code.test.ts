// Smoke tests for the `json-to-code` runner (RUNNER-json-to-code —
// phase-5-tool-runners).
//
// What this suite pins
// ────────────────────────────────────────────────────────────────────────
//   - Registry round-trip via `getRunner('json-to-code')`.
//   - Drift floor on tool count + tool_id namespace.
//   - Happy path per LIVE tool (json_to_typescript, json_to_go,
//     json_to_python) — covers primitives, nested objects, arrays, the
//     null handling, and root-is-primitive type-alias fallback.
//   - Error paths per error code (`UNKNOWN_TOOL`, `VALIDATION_FAILED`).
//   - Telemetry pair emission per PRD-09 §6.
//
// Mirrors string-escape.test.ts / random-data.test.ts.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import {
  JSON_TO_CODE_TOOL_IDS,
  __jsonToGoForTests,
  __jsonToPythonForTests,
  __jsonToTypeScriptForTests,
  run,
} from '@/lib/runners/json-to-code';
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

describe('json-to-code — registry round-trip', () => {
  it('is reachable via getRunner("json-to-code")', () => {
    const runner = getRunner('json-to-code');
    expect(runner).toBeDefined();
    expect(runner?.key).toBe('json-to-code');
    expect(runner?.categories).toEqual(['code']);
  });

  it('handles all 3 inventory json-to-code tools (drift floor)', () => {
    // 3 tools have `runner_key: json-to-code` in TOOLS_INVENTORY.json:
    // json_to_typescript + json_to_go + json_to_python. Floor at 3 catches
    // accidental removal.
    expect(JSON_TO_CODE_TOOL_IDS.length).toBeGreaterThanOrEqual(3);
  });

  it('exposes the 3 expected tool_ids', () => {
    expect(JSON_TO_CODE_TOOL_IDS).toEqual(
      expect.arrayContaining([
        'code.json_to_typescript',
        'code.json_to_go',
        'code.json_to_python',
      ]),
    );
  });

  it('exposes every dispatch key as a `code.*`-prefixed tool_id', () => {
    for (const id of JSON_TO_CODE_TOOL_IDS) {
      expect(id.startsWith('code.')).toBe(true);
    }
  });
});

// ────────────────────────────────────────────────────────────────────────
// TypeScript emitter
// ────────────────────────────────────────────────────────────────────────

describe('json-to-code — json_to_typescript', () => {
  it('emits a single interface for a flat object via the dispatcher', async () => {
    const result = await run({
      toolId: 'code.json_to_typescript',
      inputs: { json: '{"name":"Alice","age":30,"isAdmin":false}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const code = (result.outputs as { code: string }).code;
    expect(code).toContain('export interface Root {');
    expect(code).toMatch(/name: string;/);
    expect(code).toMatch(/age: number;/);
    expect(code).toMatch(/isAdmin: boolean;/);
  });

  it('extracts nested objects as named interfaces (quicktype-style)', () => {
    const out = __jsonToTypeScriptForTests({
      json: '{"user":{"profile":{"city":"NYC"}}}',
    }) as { code: string };
    expect(out.code).toContain('export interface Root');
    expect(out.code).toContain('export interface RootUser');
    expect(out.code).toContain('export interface RootUserProfile');
    // Root references RootUser (the field type is the extracted name)
    expect(out.code).toMatch(/user: RootUser;/);
    expect(out.code).toMatch(/profile: RootUserProfile;/);
    expect(out.code).toMatch(/city: string;/);
  });

  it('infers element type for arrays of primitives', () => {
    const out = __jsonToTypeScriptForTests({
      json: '{"tags":["a","b","c"],"counts":[1,2,3]}',
    }) as { code: string };
    expect(out.code).toMatch(/tags: string\[\];/);
    expect(out.code).toMatch(/counts: number\[\];/);
  });

  it('uses unknown[] for empty arrays', () => {
    const out = __jsonToTypeScriptForTests({
      json: '{"items":[]}',
    }) as { code: string };
    expect(out.code).toMatch(/items: unknown\[\];/);
  });

  it('infers null fields as `null`', () => {
    const out = __jsonToTypeScriptForTests({
      json: '{"missing":null}',
    }) as { code: string };
    expect(out.code).toMatch(/missing: null;/);
  });

  it('quotes non-identifier keys', () => {
    const out = __jsonToTypeScriptForTests({
      json: '{"first-name":"Ada","data":1}',
    }) as { code: string };
    expect(out.code).toContain('"first-name": string;');
    expect(out.code).toContain('data: number;');
  });

  it('respects custom root_name', () => {
    const out = __jsonToTypeScriptForTests({
      json: '{"x":1}',
      root_name: 'ApiResponse',
    }) as { code: string };
    expect(out.code).toContain('export interface ApiResponse');
  });

  it('falls back to a type alias for a non-object root', () => {
    const out = __jsonToTypeScriptForTests({
      json: '[1,2,3]',
    }) as { code: string };
    expect(out.code).toContain('export type Root = number[];');
  });

  it('rejects malformed JSON with VALIDATION_FAILED', async () => {
    const result = await run({
      toolId: 'code.json_to_typescript',
      inputs: { json: '{not valid' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/Invalid JSON/);
  });

  it('rejects missing json input with VALIDATION_FAILED', async () => {
    const result = await run({
      toolId: 'code.json_to_typescript',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

// ────────────────────────────────────────────────────────────────────────
// Go emitter
// ────────────────────────────────────────────────────────────────────────

describe('json-to-code — json_to_go', () => {
  it('emits a struct with json tags via the dispatcher', async () => {
    const result = await run({
      toolId: 'code.json_to_go',
      inputs: { json: '{"name":"Alice","age":30}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const code = (result.outputs as { code: string }).code;
    expect(code).toContain('type Root struct {');
    expect(code).toMatch(/Name\s+string\s+`json:"name"`/);
    expect(code).toMatch(/Age\s+int64\s+`json:"age"`/);
  });

  it('distinguishes int64 from float64', () => {
    const out = __jsonToGoForTests({
      json: '{"count":42,"ratio":0.5}',
    }) as { code: string };
    expect(out.code).toMatch(/Count\s+int64\s+`json:"count"`/);
    expect(out.code).toMatch(/Ratio\s+float64\s+`json:"ratio"`/);
  });

  it('extracts nested structs', () => {
    const out = __jsonToGoForTests({
      json: '{"user":{"city":"NYC"}}',
    }) as { code: string };
    expect(out.code).toContain('type Root struct {');
    expect(out.code).toContain('type RootUser struct {');
    expect(out.code).toMatch(/User\s+RootUser\s+`json:"user"`/);
    expect(out.code).toMatch(/City\s+string\s+`json:"city"`/);
  });

  it('uses []T for arrays', () => {
    const out = __jsonToGoForTests({
      json: '{"tags":["a","b"]}',
    }) as { code: string };
    expect(out.code).toMatch(/Tags\s+\[\]string\s+`json:"tags"`/);
  });

  it('uses []interface{} for empty arrays and interface{} for null', () => {
    const out = __jsonToGoForTests({
      json: '{"items":[],"deleted":null}',
    }) as { code: string };
    expect(out.code).toMatch(/Items\s+\[\]interface\{\}\s+`json:"items"`/);
    expect(out.code).toMatch(/Deleted\s+interface\{\}\s+`json:"deleted"`/);
  });

  it('pascal-cases the field name but preserves the original JSON key in the tag', () => {
    const out = __jsonToGoForTests({
      json: '{"first_name":"Ada","is-admin":true}',
    }) as { code: string };
    expect(out.code).toMatch(/FirstName\s+string\s+`json:"first_name"`/);
    expect(out.code).toMatch(/IsAdmin\s+bool\s+`json:"is-admin"`/);
  });

  it('respects custom root_name', () => {
    const out = __jsonToGoForTests({
      json: '{"x":1}',
      root_name: 'UserPayload',
    }) as { code: string };
    expect(out.code).toContain('type UserPayload struct {');
  });
});

// ────────────────────────────────────────────────────────────────────────
// Python emitter
// ────────────────────────────────────────────────────────────────────────

describe('json-to-code — json_to_python', () => {
  it('emits a TypedDict class for a flat object via the dispatcher', async () => {
    const result = await run({
      toolId: 'code.json_to_python',
      inputs: { json: '{"name":"Alice","age":30}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const code = (result.outputs as { code: string }).code;
    expect(code).toContain('from typing import');
    expect(code).toContain('TypedDict');
    expect(code).toContain('class Root(TypedDict):');
    expect(code).toMatch(/\n {4}name: str/);
    expect(code).toMatch(/\n {4}age: int/);
  });

  it('declares nested classes BEFORE the class that references them', () => {
    const out = __jsonToPythonForTests({
      json: '{"user":{"city":"NYC"}}',
    }) as { code: string };
    expect(out.code).toContain('class RootUser(TypedDict):');
    expect(out.code).toContain('class Root(TypedDict):');
    expect(out.code).toMatch(/ {4}user: RootUser/);
    // RootUser must come BEFORE Root in the output (forward-ref-safe)
    const rootUserIdx = out.code.indexOf('class RootUser(TypedDict):');
    const rootIdx = out.code.indexOf('class Root(TypedDict):');
    expect(rootUserIdx).toBeGreaterThan(-1);
    expect(rootIdx).toBeGreaterThan(rootUserIdx);
  });

  it('uses List[T] for arrays and adds the List import', () => {
    const out = __jsonToPythonForTests({
      json: '{"tags":["a","b"],"counts":[1,2]}',
    }) as { code: string };
    expect(out.code).toContain('List');
    expect(out.code).toMatch(/\n {4}tags: List\[str\]/);
    expect(out.code).toMatch(/\n {4}counts: List\[int\]/);
  });

  it('maps integer vs float separately', () => {
    const out = __jsonToPythonForTests({
      json: '{"n":1,"r":1.5}',
    }) as { code: string };
    expect(out.code).toMatch(/\n {4}n: int/);
    expect(out.code).toMatch(/\n {4}r: float/);
  });

  it('uses Optional[Any] for null fields and adds the Optional + Any imports', () => {
    const out = __jsonToPythonForTests({
      json: '{"missing":null}',
    }) as { code: string };
    expect(out.code).toContain('Optional');
    expect(out.code).toContain('Any');
    expect(out.code).toMatch(/\n {4}missing: Optional\[Any\]/);
  });

  it('falls back to functional TypedDict for keys with hyphens', () => {
    const out = __jsonToPythonForTests({
      json: '{"first-name":"Ada"}',
    }) as { code: string };
    // The functional form: Root = TypedDict('Root', {...})
    expect(out.code).toContain('Root = TypedDict(');
    expect(out.code).toContain('"first-name": str');
  });

  it('falls back to functional TypedDict for Python-reserved keyword keys', () => {
    const out = __jsonToPythonForTests({
      json: '{"class":"physics","name":"Bob"}',
    }) as { code: string };
    expect(out.code).toContain('Root = TypedDict(');
    expect(out.code).toContain('"class": str');
  });

  it('imports are sorted alphabetically', () => {
    const out = __jsonToPythonForTests({
      json: '{"x":null,"items":[]}',
    }) as { code: string };
    // Expect: Any, List, Optional, TypedDict (alphabetical) — note `Any`
    // sorts before `List`/`Optional`/`TypedDict`. The exact order:
    // Any, List, Optional, TypedDict.
    expect(out.code).toMatch(/from typing import Any, List, Optional, TypedDict/);
  });

  it('respects custom root_name', () => {
    const out = __jsonToPythonForTests({
      json: '{"x":1}',
      root_name: 'ApiResponse',
    }) as { code: string };
    expect(out.code).toContain('class ApiResponse(TypedDict):');
  });
});

// ────────────────────────────────────────────────────────────────────────
// Error paths
// ────────────────────────────────────────────────────────────────────────

describe('json-to-code — error paths', () => {
  it('returns UNKNOWN_TOOL for an unregistered tool_id', async () => {
    const result = await run({
      toolId: 'code.never_existed',
      inputs: { json: '{}' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('UNKNOWN_TOOL');
    expect(result.errorMessage).toContain('json-to-code');
  });

  it('returns VALIDATION_FAILED for invalid JSON in any emitter', async () => {
    for (const toolId of [
      'code.json_to_typescript',
      'code.json_to_go',
      'code.json_to_python',
    ]) {
      const result = await run({ toolId, inputs: { json: 'not json' } });
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error('expected ok=false');
      expect(result.errorCode).toBe('VALIDATION_FAILED');
    }
  });
});

// ────────────────────────────────────────────────────────────────────────
// Telemetry (PRD-09 §6)
// ────────────────────────────────────────────────────────────────────────

describe('json-to-code — telemetry emit (PRD-09 §6)', () => {
  let captureMock: Mock;

  beforeEach(() => {
    captureMock = installPosthog();
  });

  afterEach(() => {
    uninstallPosthog();
  });

  it('emits one start/completed pair on success with runnerKey=json-to-code', async () => {
    await run({
      toolId: 'code.json_to_typescript',
      inputs: { json: '{"a":1}' },
      toolSlug: '/tools/code-dev/json-to-typescript',
      userId: 'user_xyz',
    });

    expect(captureMock).toHaveBeenCalledTimes(2);
    const [startedName, startedPayload] = captureMock.mock.calls[0]!;
    const [completedName, completedPayload] = captureMock.mock.calls[1]!;

    expect(startedName).toBe('tool.run.started');
    expect(startedPayload).toEqual(
      expect.objectContaining({
        toolId: 'code.json_to_typescript',
        toolSlug: '/tools/code-dev/json-to-typescript',
        userId: 'user_xyz',
        isAnonymous: false,
        runnerKey: 'json-to-code',
        runId: expect.any(String),
      }),
    );
    expect(completedName).toBe('tool.run.completed');
    expect(completedPayload).toEqual(
      expect.objectContaining({
        runId: startedPayload.runId,
        toolId: 'code.json_to_typescript',
        outputStorageStrategy: 'inline',
      }),
    );
  });

  it('emits start + failed (UNKNOWN_TOOL) for an unrecognized tool_id', async () => {
    await run({
      toolId: 'code.no_such_thing',
      inputs: { json: '{}' },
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
      toolId: 'code.json_to_typescript',
      inputs: { json: 'not json' },
    });
    expect(captureMock).toHaveBeenCalledTimes(2);
    const [, failedPayload] = captureMock.mock.calls[1]!;
    expect(failedPayload).toEqual(
      expect.objectContaining({ errorCode: 'VALIDATION_FAILED' }),
    );
  });

  it('emits isAnonymous=true when no userId is provided', async () => {
    await run({
      toolId: 'code.json_to_go',
      inputs: { json: '{"a":1}' },
    });
    const [, startedPayload] = captureMock.mock.calls[0]!;
    expect(startedPayload).toEqual(
      expect.objectContaining({ isAnonymous: true, userId: null }),
    );
  });
});
