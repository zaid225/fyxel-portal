// Unit tests for the sharing.ts pure helpers (SHARING-01 portal slice).
//
// These pin the channel intent URL contract from ui-architecture-prd.md
// §34.5 — every social-platform template has a fixed shape that downstream
// dashboards + future server-side share previews depend on. A regression
// in the URL builder silently breaks `share.opened_on_channel` attribution
// because the channel param looks fine in the event but the user lands on
// a 404 / wrong-content page.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  ALL_SHARE_CHANNELS,
  buildCanonicalShareUrl,
  buildEmbedSnippet,
  buildShareIntentUrl,
  copyToClipboard,
  emitChannelOpened,
} from '@/lib/sharing';
import { telemetry } from '@/lib/telemetry';

describe('ALL_SHARE_CHANNELS', () => {
  it('lists every channel in the ui-arch §34.5 canonical order', () => {
    expect([...ALL_SHARE_CHANNELS]).toEqual([
      'copy_link',
      'twitter',
      'linkedin',
      'whatsapp',
      'facebook',
      'reddit',
      'email',
      'embed_iframe',
    ]);
  });
});

describe('buildShareIntentUrl()', () => {
  const args = { canonicalUrl: 'https://app.fyxel.com/s/abc12345', ogTitle: 'My JSON, formatted' };

  it('returns null for copy_link (clipboard path, no intent)', () => {
    expect(buildShareIntentUrl('copy_link', args)).toBeNull();
  });

  it('returns null for embed_iframe (modal path, no intent)', () => {
    expect(buildShareIntentUrl('embed_iframe', args)).toBeNull();
  });

  it('builds the twitter intent URL with text + url params', () => {
    expect(buildShareIntentUrl('twitter', args)).toBe(
      'https://twitter.com/intent/tweet?text=My%20JSON%2C%20formatted&url=https%3A%2F%2Fapp.fyxel.com%2Fs%2Fabc12345',
    );
  });

  it('builds the linkedin intent URL with mini=true + url + title', () => {
    expect(buildShareIntentUrl('linkedin', args)).toBe(
      'https://www.linkedin.com/shareArticle?mini=true&url=https%3A%2F%2Fapp.fyxel.com%2Fs%2Fabc12345&title=My%20JSON%2C%20formatted',
    );
  });

  it('builds the whatsapp intent URL with %20-separated title and url', () => {
    expect(buildShareIntentUrl('whatsapp', args)).toBe(
      'https://api.whatsapp.com/send?text=My%20JSON%2C%20formatted%20https%3A%2F%2Fapp.fyxel.com%2Fs%2Fabc12345',
    );
  });

  it('builds the facebook intent URL with u= param only', () => {
    expect(buildShareIntentUrl('facebook', args)).toBe(
      'https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fapp.fyxel.com%2Fs%2Fabc12345',
    );
  });

  it('builds the reddit intent URL with url + title', () => {
    expect(buildShareIntentUrl('reddit', args)).toBe(
      'https://www.reddit.com/submit?url=https%3A%2F%2Fapp.fyxel.com%2Fs%2Fabc12345&title=My%20JSON%2C%20formatted',
    );
  });

  it('builds the email mailto URL with subject + body', () => {
    expect(buildShareIntentUrl('email', args)).toBe(
      'mailto:?subject=My%20JSON%2C%20formatted&body=https%3A%2F%2Fapp.fyxel.com%2Fs%2Fabc12345',
    );
  });

  it('URI-encodes titles containing &, ?, # so the intent URL never breaks', () => {
    const trickyArgs = {
      canonicalUrl: 'https://app.fyxel.com/s/xy789012',
      ogTitle: 'Tom & Jerry: who? where #1',
    };
    const url = buildShareIntentUrl('twitter', trickyArgs)!;
    expect(url).toContain('Tom%20%26%20Jerry%3A%20who%3F%20where%20%231');
    // The encoded title must not leak any ampersand to the URL grammar.
    const text = url.split('text=')[1].split('&url=')[0];
    expect(text).not.toContain('&');
  });

  it('URI-encodes unicode (Spanish/Hindi) titles without losing characters', () => {
    const url = buildShareIntentUrl('twitter', {
      canonicalUrl: 'https://app.fyxel.com/s/uni12345',
      ogTitle: 'Resultado en español — परिणाम',
    })!;
    // Decoded round-trip preserves the original characters.
    const text = decodeURIComponent(url.split('text=')[1].split('&url=')[0]);
    expect(text).toBe('Resultado en español — परिणाम');
  });
});

describe('buildEmbedSnippet()', () => {
  it('builds an iframe snippet with default 600x400 dimensions', () => {
    const snippet = buildEmbedSnippet('abc12345', { origin: 'https://app.fyxel.com' });
    expect(snippet).toBe(
      '<iframe src="https://app.fyxel.com/embed/s/abc12345" width="600" height="400" frameborder="0"></iframe>',
    );
  });

  it('honors custom width/height overrides', () => {
    const snippet = buildEmbedSnippet('abc12345', {
      origin: 'https://app.fyxel.com',
      width: 800,
      height: 500,
    });
    expect(snippet).toContain('width="800"');
    expect(snippet).toContain('height="500"');
  });

  it('falls back to window.location.origin when no origin is provided (jsdom)', () => {
    // jsdom defaults to http://localhost:3000 unless reconfigured.
    const snippet = buildEmbedSnippet('xy789012');
    expect(snippet).toMatch(/<iframe src="https?:\/\/[^"]+\/embed\/s\/xy789012"/);
  });
});

describe('buildCanonicalShareUrl()', () => {
  it('builds /s/<shortCode> against the given origin', () => {
    expect(buildCanonicalShareUrl('abc12345', { origin: 'https://app.fyxel.com' })).toBe(
      'https://app.fyxel.com/s/abc12345',
    );
  });

  it('builds a window.location.origin-prefixed URL when no override is given', () => {
    const url = buildCanonicalShareUrl('xy789012');
    expect(url).toMatch(/^https?:\/\/[^/]+\/s\/xy789012$/);
  });
});

describe('copyToClipboard()', () => {
  const originalClipboard = navigator.clipboard;

  beforeEach(() => {
    // restore between tests so each spec controls its own clipboard state.
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: originalClipboard,
    });
  });

  it('returns ok:true when the writeText resolves', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const result = await copyToClipboard('hello');
    expect(result).toEqual({ ok: true });
    expect(writeText).toHaveBeenCalledWith('hello');
  });

  it('returns ok:false / reason:no-clipboard when navigator.clipboard is missing', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    });
    const result = await copyToClipboard('hello');
    expect(result).toEqual({ ok: false, reason: 'no-clipboard' });
  });

  it('returns ok:false / reason:denied on NotAllowedError', async () => {
    const writeText = vi.fn().mockRejectedValue(
      Object.assign(new DOMException('blocked', 'NotAllowedError')),
    );
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const result = await copyToClipboard('hello');
    expect(result).toEqual({ ok: false, reason: 'denied' });
  });

  it('returns ok:false / reason:unknown on any other rejection', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('weird'));
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const result = await copyToClipboard('hello');
    expect(result).toEqual({ ok: false, reason: 'unknown' });
  });
});

describe('emitChannelOpened()', () => {
  it('emits share.opened_on_channel via telemetry for non-copy channels', () => {
    const spy = vi.spyOn(telemetry, 'shareOpenedOnChannel');
    emitChannelOpened('twitter', 'abc12345');
    expect(spy).toHaveBeenCalledWith({ shortCode: 'abc12345', channel: 'twitter' });
    spy.mockRestore();
  });

  it('does NOT emit share.opened_on_channel for copy_link (uses shareCopied instead)', () => {
    const spy = vi.spyOn(telemetry, 'shareOpenedOnChannel');
    emitChannelOpened('copy_link', 'abc12345');
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('emits for embed_iframe (modal-open is a tracked intent open)', () => {
    const spy = vi.spyOn(telemetry, 'shareOpenedOnChannel');
    emitChannelOpened('embed_iframe', 'abc12345');
    expect(spy).toHaveBeenCalledWith({ shortCode: 'abc12345', channel: 'embed_iframe' });
    spy.mockRestore();
  });
});
