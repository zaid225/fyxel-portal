// Smoke tests for the `encoding_security-runner` (RUNNER-encoding_security-runner — phase-5).
//
// What this suite pins
// ────────────────────────────────────────────────────────────────────────
// Acceptance: happy path + at least one error path + telemetry per PRD-09.
// Mirror of text-runner / json_data-runner suites — proves runner SHAPE +
// dispatch contract, not every handler's deep crypto semantics (those tests
// live in the per-tool TOOL-encoding_security-* iterations).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import { ENCODING_SECURITY_RUNNER_TOOL_IDS, run } from '@/lib/runners/encoding_security-runner';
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

describe('encoding_security-runner — registry round-trip', () => {
  it('is reachable via getRunner("encoding_security-runner")', () => {
    const runner = getRunner('encoding_security-runner');
    expect(runner).toBeDefined();
    expect(runner?.key).toBe('encoding_security-runner');
    expect(runner?.categories).toEqual(['encoding_security']);
  });

  it('handles the encoding_security tools that remain on this runner', () => {
    // 2026-05-29: 7 relocations to date — md5/sha1/sha256/sha512 standalones
    // → `hash-generator` runner (RUNNER-hash-generator), `uuid_v4_generator`
    // → `random-data` runner (RUNNER-random-data), and
    // html_entities_encode/decode → `string-escape` runner (RUNNER-string-escape)
    // per inventory `runner_key`. Floor lowered from 30 → 28 to absorb the
    // two latest without forcing edits on each future addition.
    expect(ENCODING_SECURITY_RUNNER_TOOL_IDS.length).toBeGreaterThanOrEqual(28);
  });

  it('exposes every dispatch key as an `encoding_security.*`-prefixed tool_id', () => {
    for (const id of ENCODING_SECURITY_RUNNER_TOOL_IDS) {
      expect(id.startsWith('encoding_security.')).toBe(true);
    }
  });
});

describe('encoding_security-runner — happy path', () => {
  it('base64_encode round-trips with base64_decode', async () => {
    const enc = await run({
      toolId: 'encoding_security.base64_encode',
      inputs: { text: 'hello world' },
    });
    expect(enc.ok).toBe(true);
    if (!enc.ok) throw new Error('expected ok=true');
    const encText = (enc.outputs as { text: string }).text;
    expect(encText).toBe('aGVsbG8gd29ybGQ=');

    const dec = await run({
      toolId: 'encoding_security.base64_decode',
      inputs: { text: encText },
    });
    expect(dec.ok).toBe(true);
    if (!dec.ok) throw new Error('expected ok=true');
    expect((dec.outputs as { text: string }).text).toBe('hello world');
  });

  it('url_encode and url_decode round-trip', async () => {
    const enc = await run({
      toolId: 'encoding_security.url_encode',
      inputs: { text: 'a b/c?d=e' },
    });
    expect(enc.ok).toBe(true);
    if (!enc.ok) throw new Error('expected ok=true');
    const encText = (enc.outputs as { text: string }).text;
    expect(encText).toBe('a%20b%2Fc%3Fd%3De');

    const dec = await run({
      toolId: 'encoding_security.url_decode',
      inputs: { text: encText },
    });
    expect(dec.ok).toBe(true);
    if (!dec.ok) throw new Error('expected ok=true');
    expect((dec.outputs as { text: string }).text).toBe('a b/c?d=e');
  });

  // html_entities_encode / html_entities_decode happy paths moved to
  // `__tests__/string-escape.test.ts` (2026-05-29 — runner relocation).

  // sha256_hash / sha1_hash / sha512_hash / md5_hash happy paths moved
  // to `__tests__/hash-generator.test.ts` (2026-05-29 — runner relocation).

  // `uuid_v4_generator returns a valid UUID v4 string` moved to
  // `__tests__/random-data.test.ts` (2026-05-29 — runner relocation).

  it('ulid_generator produces a 26-char Crockford base32 id', async () => {
    const result = await run({
      toolId: 'encoding_security.ulid_generator',
      inputs: { count: 1 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const { ulid } = result.outputs as { ulid: string };
    expect(ulid).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  });

  it('password_generator returns a string of the requested length', async () => {
    const result = await run({
      toolId: 'encoding_security.password_generator',
      inputs: { length: 24, uppercase: true, numbers: true, symbols: true },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect((result.outputs as { password: string }).password).toHaveLength(24);
  });

  it('rot13_cipher is its own inverse', async () => {
    const enc = await run({
      toolId: 'encoding_security.rot13_cipher',
      inputs: { text: 'Hello, ROT13!' },
    });
    expect(enc.ok).toBe(true);
    if (!enc.ok) throw new Error('expected ok=true');
    const out = (enc.outputs as { text: string }).text;
    expect(out).toBe('Uryyb, EBG13!');
    const dec = await run({
      toolId: 'encoding_security.rot13_cipher',
      inputs: { text: out },
    });
    expect(dec.ok).toBe(true);
    if (!dec.ok) throw new Error('expected ok=true');
    expect((dec.outputs as { text: string }).text).toBe('Hello, ROT13!');
  });

  it('hex_encode and hex_decode round-trip', async () => {
    const enc = await run({
      toolId: 'encoding_security.hex_encode',
      inputs: { text: 'ABC' },
    });
    expect(enc.ok).toBe(true);
    if (!enc.ok) throw new Error('expected ok=true');
    expect((enc.outputs as { text: string }).text).toBe('414243');
    const dec = await run({
      toolId: 'encoding_security.hex_decode',
      inputs: { text: '414243' },
    });
    expect(dec.ok).toBe(true);
    if (!dec.ok) throw new Error('expected ok=true');
    expect((dec.outputs as { text: string }).text).toBe('ABC');
  });

  it('jwt_decode parses header + payload without verifying signature', async () => {
    // Hand-crafted JWT: header={alg:HS256}, payload={sub:"42",name:"Alice"}.
    const token =
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiI0MiIsIm5hbWUiOiJBbGljZSJ9.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
    const result = await run({
      toolId: 'encoding_security.jwt_decode',
      inputs: { token },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as { header: unknown; payload: { sub: string; name: string }; verified: boolean };
    expect(out.payload).toMatchObject({ sub: '42', name: 'Alice' });
    expect(out.verified).toBe(false);
  });

  it('credit_card_validator detects a valid Luhn number', async () => {
    // 4111 1111 1111 1111 — canonical Visa Luhn-valid test number.
    const result = await run({
      toolId: 'encoding_security.credit_card_validator',
      inputs: { number: '4111 1111 1111 1111' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as { valid: boolean; brand: string };
    expect(out.valid).toBe(true);
    expect(out.brand).toBe('Visa');
  });

  it('aes_encrypt and aes_decrypt round-trip through Web Crypto', async () => {
    const enc = await run({
      toolId: 'encoding_security.aes_encrypt',
      inputs: { text: 'top-secret payload', key: 'correct horse battery staple' },
    });
    expect(enc.ok).toBe(true);
    if (!enc.ok) throw new Error('expected ok=true');
    const cipher = (enc.outputs as { ciphertext: string }).ciphertext;
    expect(typeof cipher).toBe('string');

    const dec = await run({
      toolId: 'encoding_security.aes_decrypt',
      inputs: { ciphertext: cipher, key: 'correct horse battery staple' },
    });
    expect(dec.ok).toBe(true);
    if (!dec.ok) throw new Error('expected ok=true');
    expect((dec.outputs as { text: string }).text).toBe('top-secret payload');
  });
});

describe('encoding_security-runner — error paths', () => {
  it('returns UNKNOWN_TOOL for an unregistered tool_id', async () => {
    const result = await run({
      toolId: 'encoding_security.nonexistent_tool',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('UNKNOWN_TOOL');
    expect(result.errorMessage).toContain('encoding_security-runner');
  });

  it('returns VALIDATION_FAILED when required input is missing', async () => {
    const result = await run({
      toolId: 'encoding_security.base64_encode',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/text/);
  });

  it('returns VALIDATION_FAILED on malformed JWT structure', async () => {
    const result = await run({
      toolId: 'encoding_security.jwt_decode',
      inputs: { token: 'not.a.jwt.token' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('returns VALIDATION_FAILED on hex input with odd length', async () => {
    const result = await run({
      toolId: 'encoding_security.hex_decode',
      inputs: { text: 'abc' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  // md5_hash NOT_IMPLEMENTED expectation removed 2026-05-29 — md5_hash
  // now ships LIVE on the `hash-generator` runner with a pure-TS RFC 1321
  // implementation; this runner no longer registers the handler at all.
  // See `__tests__/hash-generator.test.ts` for the live-MD5 conformance vectors.

  // bcrypt_hash + uuid_v5_generator + bip39_passphrase all promoted from
  // NOT_IMPLEMENTED → LIVE on 2026-05-30 (lazy-import bcryptjs / uuid / bip39
  // respectively). The remaining NOT_IMPLEMENTED handler in this runner is
  // `pdf_signature_check` (gated until a pdf-signing library wire-in).
  it('bcrypt_hash returns a $2a$ bcrypt hash with the right cost prefix', async () => {
    const result = await run({
      toolId: 'encoding_security.bcrypt_hash',
      inputs: { password: 'hunter2', cost: 4 }, // cost=4 keeps the test fast
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.hash as string).toMatch(/^\$2[axyb]\$04\$/);
    expect(result.outputs.cost).toBe(4);
    expect(result.outputs.rounds).toBe(16);
  });

  it('uuid_v5_generator emits a deterministic v5 UUID for URL namespace', async () => {
    const result = await run({
      toolId: 'encoding_security.uuid_v5_generator',
      inputs: { namespace: 'URL', name: 'https://nexvert.dev' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.uuid as string).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(result.outputs.count).toBe(1);
  });
});

describe('encoding_security-runner — telemetry emit', () => {
  let captureMock: Mock;

  beforeEach(() => {
    captureMock = installPosthog();
  });

  afterEach(() => {
    uninstallPosthog();
  });

  it('emits tool.run.started followed by tool.run.completed on success', async () => {
    await run({
      toolId: 'encoding_security.base64_encode',
      inputs: { text: 'abc' },
      toolSlug: '/tools/encoding-security/base64-encode',
      userId: 'user_abc',
    });

    expect(captureMock).toHaveBeenCalledTimes(2);
    const [startedName, startedPayload] = captureMock.mock.calls[0]!;
    const [completedName, completedPayload] = captureMock.mock.calls[1]!;

    expect(startedName).toBe('tool.run.started');
    expect(startedPayload).toEqual(
      expect.objectContaining({
        toolId: 'encoding_security.base64_encode',
        toolSlug: '/tools/encoding-security/base64-encode',
        userId: 'user_abc',
        isAnonymous: false,
        runnerKey: 'encoding_security-runner',
        runId: expect.any(String),
      }),
    );
    expect(completedName).toBe('tool.run.completed');
    expect(completedPayload).toEqual(
      expect.objectContaining({
        runId: startedPayload.runId,
        toolId: 'encoding_security.base64_encode',
        outputStorageStrategy: 'inline',
      }),
    );
  });

  it('emits tool.run.failed when the tool is unknown', async () => {
    await run({
      toolId: 'encoding_security.nope',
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

  it('stamps errorCode=UNKNOWN_TOOL on the failed telemetry payload', async () => {
    // History: pdf_signature_check was the last NOT_IMPLEMENTED gate;
    // shipped client-side via magic-byte check on 2026-06-02. No
    // NOT_IMPLEMENTED handlers remain in this runner — UNKNOWN_TOOL is
    // now the canonical failure path.
    await run({ toolId: 'encoding_security.does_not_exist', inputs: {} });
    expect(captureMock).toHaveBeenCalledTimes(2);
    const [failedName, failedPayload] = captureMock.mock.calls[1]!;
    expect(failedName).toBe('tool.run.failed');
    expect(failedPayload).toEqual(
      expect.objectContaining({
        errorCode: 'UNKNOWN_TOOL',
      }),
    );
  });

  it('treats userId=null as isAnonymous=true', async () => {
    await run({
      toolId: 'encoding_security.url_encode',
      inputs: { text: 'a b' },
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
        toolId: 'encoding_security.hex_encode',
        inputs: { text: 'ABC' },
      }),
    ).resolves.toMatchObject({ ok: true });
  });
});
