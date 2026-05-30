// Smoke tests for the `hash-generator` runner (RUNNER-hash-generator —
// phase-5-tool-runners).
//
// What this suite pins
// ────────────────────────────────────────────────────────────────────────
//   - Registry round-trip via `getRunner('hash-generator')`.
//   - Happy path per LIVE tool (md5/sha1/sha256/sha512) using RFC reference
//     vectors so a regression on the pure-TS MD5 impl OR the Web Crypto
//     subtleDigest wiring fails fast.
//   - Error path per error code (`UNKNOWN_TOOL`, `VALIDATION_FAILED`).
//   - Telemetry pair emission per PRD-09 §6.
//   - MD5 conformance vectors from RFC 1321 Appendix A.5 — direct exercise
//     of the exported `__md5ForTests` to catch impl bugs without the
//     dispatch + telemetry overhead.
//
// Mirrors generators-runner.test.ts / svg-client-runner.test.ts structure.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import {
  HASH_GENERATOR_TOOL_IDS,
  __md5ForTests,
  run,
} from '@/lib/runners/hash-generator';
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

function utf8(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

function hex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += bytes[i]!.toString(16).padStart(2, '0');
  return out;
}

describe('hash-generator — registry round-trip', () => {
  it('is reachable via getRunner("hash-generator")', () => {
    const runner = getRunner('hash-generator');
    expect(runner).toBeDefined();
    expect(runner?.key).toBe('hash-generator');
    expect(runner?.categories).toEqual(['encoding_security']);
  });

  it('handles all 4 inventory hash-generator tools (drift floor)', () => {
    // 4 tools have `runner_key: hash-generator` in TOOLS_INVENTORY.json:
    // md5_hash, sha1_hash, sha256_hash, sha512_hash. Floor at 4 catches
    // any accidental removal.
    expect(HASH_GENERATOR_TOOL_IDS.length).toBeGreaterThanOrEqual(4);
  });

  it('exposes every dispatch key as an `encoding_security.*`-prefixed tool_id', () => {
    for (const id of HASH_GENERATOR_TOOL_IDS) {
      expect(id.startsWith('encoding_security.')).toBe(true);
    }
  });

  it('does NOT also register the encoding_security.hash_generator hub tool', () => {
    // Hub tool's runner_key is currently absent in the inventory; routing
    // it here without inventory backing would be precedence drift. When
    // hub-tools-spec.md §2 wires the P2 hub, this test guards against
    // accidental dual-registration during the transition.
    expect(HASH_GENERATOR_TOOL_IDS).not.toContain('encoding_security.hash_generator');
  });
});

describe('hash-generator — MD5 RFC 1321 Appendix A.5 vectors', () => {
  // Direct exercise of the pure-TS MD5 impl. These seven vectors are
  // verbatim from RFC 1321 §A.5 (MDDriver), which every md5sum
  // implementation has cross-validated against.
  const VECTORS: Array<[string, string]> = [
    ['', 'd41d8cd98f00b204e9800998ecf8427e'],
    ['a', '0cc175b9c0f1b6a831c399e269772661'],
    ['abc', '900150983cd24fb0d6963f7d28e17f72'],
    ['message digest', 'f96b697d7cb7938d525a2f31aaf161d0'],
    ['abcdefghijklmnopqrstuvwxyz', 'c3fcd3d76192e4007dfb496cca67e13b'],
    [
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
      'd174ab98d277d9f5a5611c2c9f419d9f',
    ],
    [
      '12345678901234567890123456789012345678901234567890123456789012345678901234567890',
      '57edf4a22be3c955ac49da2e2107b67a',
    ],
  ];

  for (const [input, expected] of VECTORS) {
    it(`MD5("${input.length > 20 ? input.slice(0, 20) + '…' : input}") === ${expected}`, () => {
      expect(hex(__md5ForTests(utf8(input)))).toBe(expected);
    });
  }

  it('handles a multi-block input (64+ bytes) that spans a chunk boundary', () => {
    // 65 bytes of `a` — forces two 64-byte blocks. Reference from
    // Python `hashlib.md5(b'a'*65).hexdigest()`.
    const input = 'a'.repeat(65);
    expect(hex(__md5ForTests(utf8(input)))).toBe('c743a45e0d2e6a95cb859adae0248435');
  });
});

describe('hash-generator — happy paths', () => {
  it('md5_hash ships LIVE with hex output (default)', async () => {
    const result = await run({
      toolId: 'encoding_security.md5_hash',
      inputs: { text: 'abc' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({
      hash: '900150983cd24fb0d6963f7d28e17f72',
      algorithm: 'MD5',
      format: 'hex',
      input_byte_length: 3,
    });
  });

  it('md5_hash supports base64 format', async () => {
    const result = await run({
      toolId: 'encoding_security.md5_hash',
      inputs: { text: 'abc', format: 'base64' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({
      // base64 of the MD5 digest of 'abc' — verified against Python
      // `base64.b64encode(hashlib.md5(b'abc').digest())`.
      hash: 'kAFQmDzST7DWlj99KOF/cg==',
      algorithm: 'MD5',
      format: 'base64',
    });
  });

  it('sha1_hash produces the canonical empty-string digest', async () => {
    const result = await run({
      toolId: 'encoding_security.sha1_hash',
      inputs: { text: '' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({
      hash: 'da39a3ee5e6b4b0d3255bfef95601890afd80709',
      algorithm: 'SHA-1',
      format: 'hex',
      input_byte_length: 0,
    });
  });

  it('sha256_hash produces the canonical empty-string digest', async () => {
    const result = await run({
      toolId: 'encoding_security.sha256_hash',
      inputs: { text: '' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({
      hash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      algorithm: 'SHA-256',
      format: 'hex',
      input_byte_length: 0,
    });
  });

  it('sha512_hash produces the canonical empty-string digest', async () => {
    const result = await run({
      toolId: 'encoding_security.sha512_hash',
      inputs: { text: '' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toMatchObject({
      hash:
        'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce' +
        '47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e',
      algorithm: 'SHA-512',
      format: 'hex',
    });
  });

  it('sha256_hash hashes "abc" to the FIPS PUB 180-2 reference', async () => {
    const result = await run({
      toolId: 'encoding_security.sha256_hash',
      inputs: { text: 'abc' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect((result.outputs as { hash: string }).hash).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('reports a stable durationMs ≥ 0 and outputByteSize > 0 on success', async () => {
    const result = await run({
      toolId: 'encoding_security.sha256_hash',
      inputs: { text: 'nexvert' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
    expect(result.outputByteSize).toBeGreaterThan(0);
  });
});

describe('hash-generator — error paths', () => {
  it('returns UNKNOWN_TOOL for an unregistered tool_id', async () => {
    const result = await run({
      toolId: 'encoding_security.nonexistent_hash',
      inputs: { text: 'irrelevant' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('UNKNOWN_TOOL');
    expect(result.errorMessage).toContain('hash-generator');
  });

  it('returns VALIDATION_FAILED when text input is missing', async () => {
    const result = await run({
      toolId: 'encoding_security.sha256_hash',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/text/);
  });

  it('returns VALIDATION_FAILED when text input is not a string', async () => {
    const result = await run({
      toolId: 'encoding_security.md5_hash',
      inputs: { text: 12345 },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('hash-generator — telemetry emit (PRD-09 §6)', () => {
  let captureMock: Mock;

  beforeEach(() => {
    captureMock = installPosthog();
  });

  afterEach(() => {
    uninstallPosthog();
  });

  it('emits one start/completed pair on success with runnerKey=hash-generator', async () => {
    await run({
      toolId: 'encoding_security.sha256_hash',
      inputs: { text: 'abc' },
      toolSlug: '/tools/encoding-security/sha256-hash',
      userId: 'user_xyz',
    });

    expect(captureMock).toHaveBeenCalledTimes(2);
    const [startedName, startedPayload] = captureMock.mock.calls[0]!;
    const [completedName, completedPayload] = captureMock.mock.calls[1]!;

    expect(startedName).toBe('tool.run.started');
    expect(startedPayload).toEqual(
      expect.objectContaining({
        toolId: 'encoding_security.sha256_hash',
        toolSlug: '/tools/encoding-security/sha256-hash',
        userId: 'user_xyz',
        isAnonymous: false,
        runnerKey: 'hash-generator',
        runId: expect.any(String),
      }),
    );
    expect(completedName).toBe('tool.run.completed');
    expect(completedPayload).toEqual(
      expect.objectContaining({
        runId: startedPayload.runId,
        toolId: 'encoding_security.sha256_hash',
        outputStorageStrategy: 'inline',
      }),
    );
  });

  it('emits start + failed (UNKNOWN_TOOL) for an unrecognized tool_id', async () => {
    await run({
      toolId: 'encoding_security.nope_hash',
      inputs: { text: 'abc' },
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
      toolId: 'encoding_security.md5_hash',
      inputs: {},
    });
    expect(captureMock).toHaveBeenCalledTimes(2);
    const [, failedPayload] = captureMock.mock.calls[1]!;
    expect(failedPayload).toEqual(
      expect.objectContaining({ errorCode: 'VALIDATION_FAILED' }),
    );
  });
});
