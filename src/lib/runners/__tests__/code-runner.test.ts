// Smoke tests for the `code-runner` (RUNNER-code-runner — phase-5).
//
// What this suite pins
// ────────────────────────────────────────────────────────────────────────
// Acceptance: happy path + at least one error path + telemetry per PRD-09.
// Mirror of text-runner / json_data-runner / encoding_security-runner
// suites — proves runner SHAPE + dispatch contract, not every handler's
// deep semantics (those live in the per-tool TOOL-code-* iterations).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import { CODE_RUNNER_TOOL_IDS, run } from '@/lib/runners/code-runner';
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

describe('code-runner — registry round-trip', () => {
  it('is reachable via getRunner("code-runner")', () => {
    const runner = getRunner('code-runner');
    expect(runner).toBeDefined();
    expect(runner?.key).toBe('code-runner');
    expect(runner?.categories).toEqual(['code']);
  });

  it('handles all 20 inventory code-runner tools', () => {
    expect(CODE_RUNNER_TOOL_IDS.length).toBeGreaterThanOrEqual(20);
  });

  it('exposes every dispatch key as a `code.*`-prefixed tool_id', () => {
    for (const id of CODE_RUNNER_TOOL_IDS) {
      expect(id.startsWith('code.')).toBe(true);
    }
  });
});

describe('code-runner — happy path', () => {
  it('http_status_reference returns the canonical 404 entry', async () => {
    const result = await run({
      toolId: 'code.http_status_reference',
      inputs: { code: '404' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as { code: string; name: string; category: string };
    expect(out.code).toBe('404');
    expect(out.name).toBe('Not Found');
    expect(out.category).toBe('4xx');
  });

  it('http_method_reference flags GET as safe + idempotent + cacheable', async () => {
    const result = await run({
      toolId: 'code.http_method_reference',
      inputs: { method: 'get' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs as Record<string, unknown>).toMatchObject({
      method: 'GET',
      safe: true,
      idempotent: true,
      cacheable: true,
    });
  });

  it('regex_tester returns capture groups for a global match', async () => {
    const result = await run({
      toolId: 'code.regex_tester',
      inputs: { regex: '(\\w+)=(\\d+)', flags: 'g', text: 'a=1 b=22 c=333' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as { count: number; matches: { match: string }[] };
    expect(out.count).toBe(3);
    expect(out.matches[0]!.match).toBe('a=1');
    expect(out.matches[2]!.match).toBe('c=333');
  });

  it('chmod_calculator converts 755 → rwxr-xr-x', async () => {
    const result = await run({
      toolId: 'code.chmod_calculator',
      inputs: { mode: '755' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect((result.outputs as { symbolic: string }).symbolic).toBe('rwxr-xr-x');
  });

  it('chmod_calculator converts symbolic rw-r--r-- → 644', async () => {
    const result = await run({
      toolId: 'code.chmod_calculator',
      inputs: { mode: 'rw-r--r--' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect((result.outputs as { numeric: string }).numeric).toBe('644');
  });

  it('cron_generator parses a 5-field expression', async () => {
    const result = await run({
      toolId: 'code.cron_generator',
      inputs: { expression: '*/15 9-17 * * 1-5' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as { fields: { minute: string; hour: string }; description: string };
    expect(out.fields.minute).toBe('*/15');
    expect(out.fields.hour).toBe('9-17');
    expect(out.description).toContain('15 minutes');
  });

  it('gitignore_generator emits node + python presets', async () => {
    const result = await run({
      toolId: 'code.gitignore_generator',
      inputs: { languages: ['node', 'python'] },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const content = (result.outputs as { content: string }).content;
    expect(content).toMatch(/node_modules\//);
    expect(content).toMatch(/__pycache__\//);
  });

  it('html_validate flags mismatched tags', async () => {
    const result = await run({
      toolId: 'code.html_validate',
      inputs: { html: '<div><span></div>' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as { valid: boolean; errors: { message: string }[] };
    expect(out.valid).toBe(false);
    expect(out.errors.length).toBeGreaterThan(0);
  });

  it('html_validate accepts void tags self-closing', async () => {
    const result = await run({
      toolId: 'code.html_validate',
      inputs: { html: '<p>hi<br>there<img src="x" /></p>' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect((result.outputs as { valid: boolean }).valid).toBe(true);
  });

  it('html_to_jsx rewrites class → className', async () => {
    const result = await run({
      toolId: 'code.html_to_jsx',
      inputs: { html: '<div class="foo" for="bar">hi</div>' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const jsx = (result.outputs as { jsx: string }).jsx;
    expect(jsx).toContain('className="foo"');
    expect(jsx).toContain('htmlFor="bar"');
  });

  it('jsx_to_html rewrites className → class', async () => {
    const result = await run({
      toolId: 'code.jsx_to_html',
      inputs: { jsx: '<div className="foo" htmlFor="bar">hi</div>' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const html = (result.outputs as { html: string }).html;
    expect(html).toContain('class="foo"');
    expect(html).toContain('for="bar"');
  });

  it('css_to_tailwind maps display + padding', async () => {
    const result = await run({
      toolId: 'code.css_to_tailwind',
      inputs: { css: 'display: flex; padding: 16px; justify-content: center;' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const classes = (result.outputs as { classes: string }).classes;
    expect(classes).toContain('flex');
    expect(classes).toContain('p-4');
    expect(classes).toContain('justify-center');
  });

  it('json_to_zod infers an object schema', async () => {
    const result = await run({
      toolId: 'code.json_to_zod',
      inputs: { json: JSON.stringify({ id: 1, name: 'foo', active: true }) },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const code = (result.outputs as { code: string }).code;
    expect(code).toContain('import { z } from');
    expect(code).toContain('id: z.number().int()');
    expect(code).toContain('name: z.string()');
    expect(code).toContain('active: z.boolean()');
  });

  it('code_diff produces hunks with adds + removes', async () => {
    const result = await run({
      toolId: 'code.code_diff',
      inputs: { left: 'a\nb\nc', right: 'a\nx\nc' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as { stats: { added: number; removed: number } };
    expect(out.stats.added).toBe(1);
    expect(out.stats.removed).toBe(1);
  });

  it('curl_converter emits a fetch snippet for GET', async () => {
    const result = await run({
      toolId: 'code.curl_converter',
      inputs: { curl: "curl -H 'Accept: application/json' https://api.example.com/items", target: 'fetch' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as { url: string; method: string; code: string };
    expect(out.url).toBe('https://api.example.com/items');
    expect(out.method).toBe('GET');
    expect(out.code).toContain('fetch(');
  });

  it('docker_run_to_compose maps ports + env', async () => {
    const result = await run({
      toolId: 'code.docker_run_to_compose',
      inputs: { command: 'docker run -d -p 80:80 -e FOO=bar --name web nginx:alpine' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const yaml = (result.outputs as { yaml: string }).yaml;
    expect(yaml).toContain('image: nginx:alpine');
    expect(yaml).toContain('container_name: web');
    expect(yaml).toContain('80:80');
    expect(yaml).toContain('FOO: "bar"');
  });
});

describe('code-runner — error paths', () => {
  it('returns UNKNOWN_TOOL for an unregistered tool_id', async () => {
    const result = await run({
      toolId: 'code.nonexistent',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('UNKNOWN_TOOL');
    expect(result.errorMessage).toContain('code-runner');
  });

  it('returns VALIDATION_FAILED on bad regex input', async () => {
    const result = await run({
      toolId: 'code.regex_tester',
      inputs: { regex: '(abc', flags: 'g', text: 'abc' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/regex/i);
  });

  it('returns VALIDATION_FAILED on malformed JSON for json_to_zod', async () => {
    const result = await run({
      toolId: 'code.json_to_zod',
      inputs: { json: '{ not: valid }' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('returns VALIDATION_FAILED when chmod mode is neither numeric nor symbolic', async () => {
    const result = await run({
      toolId: 'code.chmod_calculator',
      inputs: { mode: 'nope' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('returns VALIDATION_FAILED when cron expression has wrong field count', async () => {
    const result = await run({
      toolId: 'code.cron_generator',
      inputs: { expression: '* * *' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  // markdown_preview promoted from NOT_IMPLEMENTED -> LIVE on 2026-05-30
  // (TOOL-code.markdown_preview lazy-imports marked + dompurify). The
  // remaining NOT_IMPLEMENTED sentinel handler is `code_to_image`
  // (html2canvas) — its assertion is the next block in this file.
  it('renders a markdown # heading via marked + dompurify (LIVE)', async () => {
    const result = await run({
      toolId: 'code.markdown_preview',
      inputs: { markdown: '# Hello' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(typeof result.outputs.html).toBe('string');
    expect(result.outputs.html as string).toContain('<h1');
    expect(result.outputs.html as string).toContain('Hello');
  });

  // code_to_image promoted from NOT_IMPLEMENTED → LIVE on 2026-05-30 via
  // TOOL-code.code_to_image (lazy-imports html2canvas). The remaining
  // NOT_IMPLEMENTED handler in code-runner is `code_formatter` (prettier
  // hub) and `json_to_code_hub` (quicktype hub) — both covered by separate
  // hub-runner tasks.
  //
  // Direct runner test for code_to_image is impractical here because
  // html2canvas requires a real browser canvas API that jsdom doesn't
  // implement. The per-page test (`CodeToImagePage.test.tsx`) mocks the
  // html2canvas module with vi.mock to exercise the runner's dispatch +
  // output-shape path without depending on a real rasterizer.
  // (Replacement-for-code_to_image NOT_IMPLEMENTED spec deleted — the
  // existing `code_formatter with prettier sentinel` block immediately
  // below already covers the same telemetry path with the same hub
  // sentinel, so no new spec is needed here.)
  it('returns NOT_IMPLEMENTED for code_formatter with prettier sentinel', async () => {
    const result = await run({
      toolId: 'code.code_formatter',
      inputs: { language: 'js', action: 'format', code: 'const a=1' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('NOT_IMPLEMENTED');
    expect(result.errorMessage).toMatch(/prettier/);
  });

  it('returns NOT_IMPLEMENTED for json_to_code_hub with quicktype-core sentinel', async () => {
    const result = await run({
      toolId: 'code.json_to_code_hub',
      inputs: { json: '{}', language: 'typescript' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('NOT_IMPLEMENTED');
    expect(result.errorMessage).toMatch(/quicktype-core/);
  });
});

describe('code-runner — telemetry emit', () => {
  let captureMock: Mock;

  beforeEach(() => {
    captureMock = installPosthog();
  });

  afterEach(() => {
    uninstallPosthog();
  });

  it('emits tool.run.started followed by tool.run.completed on success', async () => {
    await run({
      toolId: 'code.http_status_reference',
      inputs: { code: '200' },
      toolSlug: '/tools/code/http-status-reference',
      userId: 'user_abc',
    });

    expect(captureMock).toHaveBeenCalledTimes(2);
    const [startedName, startedPayload] = captureMock.mock.calls[0]!;
    const [completedName, completedPayload] = captureMock.mock.calls[1]!;

    expect(startedName).toBe('tool.run.started');
    expect(startedPayload).toEqual(
      expect.objectContaining({
        toolId: 'code.http_status_reference',
        toolSlug: '/tools/code/http-status-reference',
        userId: 'user_abc',
        isAnonymous: false,
        runnerKey: 'code-runner',
        runId: expect.any(String),
      }),
    );
    expect(completedName).toBe('tool.run.completed');
    expect(completedPayload).toEqual(
      expect.objectContaining({
        runId: startedPayload.runId,
        toolId: 'code.http_status_reference',
        outputStorageStrategy: 'inline',
      }),
    );
  });

  it('emits tool.run.failed when the tool is unknown', async () => {
    await run({
      toolId: 'code.nope',
      inputs: {},
    });
    expect(captureMock).toHaveBeenCalledTimes(2);
    const [startedName] = captureMock.mock.calls[0]!;
    const [failedName, failedPayload] = captureMock.mock.calls[1]!;
    expect(startedName).toBe('tool.run.started');
    expect(failedName).toBe('tool.run.failed');
    expect(failedPayload).toEqual(
      expect.objectContaining({
        errorCode: 'UNKNOWN_TOOL',
      }),
    );
  });

  it('stamps errorCode=NOT_IMPLEMENTED on the failed telemetry payload', async () => {
    // Sentinel swap: code_to_image promoted 2026-05-30 (lazy-imports
    // html2canvas); `code_formatter` (prettier hub) is the remaining
    // NOT_IMPLEMENTED handler in this runner.
    await run({
      toolId: 'code.code_formatter',
      inputs: { code: 'x', language: 'typescript' },
    });
    expect(captureMock).toHaveBeenCalledTimes(2);
    const [failedName, failedPayload] = captureMock.mock.calls[1]!;
    expect(failedName).toBe('tool.run.failed');
    expect(failedPayload).toEqual(
      expect.objectContaining({
        errorCode: 'NOT_IMPLEMENTED',
      }),
    );
  });

  it('treats userId=null as isAnonymous=true', async () => {
    await run({
      toolId: 'code.http_method_reference',
      inputs: { method: 'GET' },
      userId: null,
    });
    const [, startedPayload] = captureMock.mock.calls[0]!;
    expect(startedPayload.isAnonymous).toBe(true);
    expect(startedPayload.userId).toBe(null);
  });

  it('does not throw when posthog is absent', async () => {
    uninstallPosthog();
    await expect(
      run({
        toolId: 'code.http_status_reference',
        inputs: { code: '200' },
      }),
    ).resolves.toMatchObject({ ok: true });
  });
});
