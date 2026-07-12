// proxy-runner — error envelope regression tests (Task F, final-review fix 1).
//
// Batch E preserved real backend error codes (UPSTREAM_UNAVAILABLE,
// TRANSCRIPT_UNAVAILABLE) as `errorCode` via `BackendCodedError` instead of
// collapsing them into VALIDATION_FAILED. The final review found the OTHER
// half of the contract was still broken: `run()`'s catch block built
// `errorMessage` as `${err.name}: ${err.message}` for EVERY error, so the
// shell's AlertDescription showed a leaked `BackendCodedError: <message>` /
// `ValidationError: <message>` prefix. These tests pin:
//   1. errorCode still carries the real backend code through unchanged.
//   2. errorMessage is the raw, clean message — no `Name:` prefix — for the
//      runner's own typed errors (BackendCodedError, ValidationError,
//      NotImplementedError).

import { describe, it, expect, vi, beforeEach } from 'vitest';

const { backendFetchMock } = vi.hoisted(() => ({ backendFetchMock: vi.fn() }));
vi.mock('@/lib/runners/backend-fetch', () => ({
  backendFetch: backendFetchMock,
  backendUrl: (p: string) => p,
}));

import { run } from '../proxy-runner';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

beforeEach(() => {
  backendFetchMock.mockReset();
});

describe('proxy-runner — error envelope (preserved backend codes)', () => {
  it('preserves UPSTREAM_UNAVAILABLE as errorCode with a clean errorMessage (no "BackendCodedError:" prefix)', async () => {
    backendFetchMock.mockResolvedValue(
      jsonResponse({
        success: false,
        error: 'UPSTREAM_UNAVAILABLE',
        message: 'The upstream service is unavailable right now. Please try again later.',
      }),
    );
    const result = await run({
      toolId: 'seo.http_header_viewer',
      toolSlug: '/tools/seo/http-header-viewer',
      inputs: { url: 'https://example.com' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.errorCode).toBe('UPSTREAM_UNAVAILABLE');
    expect(result.errorMessage).toBe('The upstream service is unavailable right now. Please try again later.');
    expect(result.errorMessage).not.toMatch(/^\w+Error:/);
  });

  it('preserves TRANSCRIPT_UNAVAILABLE as errorCode with a clean errorMessage', async () => {
    backendFetchMock.mockResolvedValue(
      jsonResponse({
        success: false,
        error: 'TRANSCRIPT_UNAVAILABLE',
        message: 'No transcript is available for this content.',
      }),
    );
    const result = await run({
      toolId: 'media.youtube_transcript',
      toolSlug: '/tools/media/youtube-transcript',
      inputs: { url: 'https://youtube.com/watch?v=x' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.errorCode).toBe('TRANSCRIPT_UNAVAILABLE');
    expect(result.errorMessage).toBe('No transcript is available for this content.');
    expect(result.errorMessage).not.toMatch(/^\w+Error:/);
  });

  it('still collapses an undistinguished backend code into VALIDATION_FAILED with a clean errorMessage (no "ValidationError:" prefix)', async () => {
    backendFetchMock.mockResolvedValue(
      jsonResponse({ success: false, error: 'SOME_OTHER_CODE', message: 'Backend error: SOME_OTHER_CODE' }),
    );
    const result = await run({
      toolId: 'seo.http_header_viewer',
      toolSlug: '/tools/seo/http-header-viewer',
      inputs: { url: 'https://example.com' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toBe('Backend error: SOME_OTHER_CODE');
    expect(result.errorMessage).not.toMatch(/^\w+Error:/);
  });

  it('surfaces a 404 as NOT_IMPLEMENTED with a clean errorMessage (no "NotImplementedError:" prefix)', async () => {
    backendFetchMock.mockResolvedValue(new Response(null, { status: 404 }));
    const result = await run({
      toolId: 'seo.http_header_viewer',
      toolSlug: '/tools/seo/http-header-viewer',
      inputs: { url: 'https://example.com' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.errorCode).toBe('NOT_IMPLEMENTED');
    expect(result.errorMessage).not.toMatch(/^\w+Error:/);
    expect(result.errorMessage).toContain('not deployed yet');
  });
});
