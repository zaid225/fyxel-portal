// sharing.ts — pure helpers for the universal sharing primitive (SHARING-01
// portal slice; ui-architecture-prd.md §34.1 / §34.5).
//
// This module is the FE half of the sharing-primitive contract defined by
// `TOOLS_INVENTORY.json` meta.platform_capabilities.sharing + ui-arch §34.
// It is intentionally side-effect-free: every export is either a const,
// a type, or a pure function. The companion `<SharingActions>` component
// (`src/components/sharing/SharingActions.tsx`) is the only consumer
// today; future tool runner pages will reuse the same helpers to build
// canonical share URLs when they create a new share.
//
// Backend-coupled pieces NOT owned here:
//   - Creating a share (POST to a yet-to-be-spec'd `/api/shares` —
//     waiting on `prd-NN-shareable-runs.md` per ui-arch §34.8 acceptance).
//   - Loading a share (GET `/api/shares/:shortCode` — same gate).
//   - Rendering the OG image (`/og/s/<code>.png` — backend route per
//     ui-arch §34.3, lands when backend PRD ships).
//   - Revoking a share (admin `/admin/sharing/revoke?code=` — admin repo).
//
// Why this lives in lib/ rather than co-located with the component
// ----------------------------------------------------------------
// PRD §34.1 promises FOUR distinct URL shapes (canonical `/s/<code>`,
// OG image `/og/s/<code>.png`, embed `/embed/s/<code>`, tool-anchored
// `/tools/<cat>/<slug>?share=<code>`). The future `useShareableRun`
// hook (when backend lands) needs to build the canonical URL too, and
// the future tool runner pages will use the tool-anchored variant for
// in-app "open this share" deep-linking. Keeping the builders pure and
// in one place stops drift between the component + hook + page layers.

import { telemetry } from '@/lib/telemetry';

// ──────────────────────────────────────────────────────────────────────
// Channel registry
// ──────────────────────────────────────────────────────────────────────

/**
 * The eight channels supported by `<SharingActions>`. Mirrors
 * `TOOLS_INVENTORY.json` meta.platform_capabilities.sharing.social_buttons
 * + PRD-09 §144 `share.opened_on_channel` payload union. Per-tool
 * inventory entries pick a subset (e.g. an AI image tool may only enable
 * `['copy_link', 'twitter', 'embed_iframe']`).
 */
export type ShareChannel =
  | 'copy_link'
  | 'twitter'
  | 'linkedin'
  | 'whatsapp'
  | 'facebook'
  | 'reddit'
  | 'email'
  | 'embed_iframe';

/**
 * All eight channels in a stable order. Used as the default `channels`
 * prop when a caller does not pass one in — matches the order in which
 * ui-arch §34.5 documents them, which dictates left-to-right rendering.
 */
export const ALL_SHARE_CHANNELS: readonly ShareChannel[] = [
  'copy_link',
  'twitter',
  'linkedin',
  'whatsapp',
  'facebook',
  'reddit',
  'email',
  'embed_iframe',
] as const;

// ──────────────────────────────────────────────────────────────────────
// Intent URL builders
// ──────────────────────────────────────────────────────────────────────

/**
 * Build the social share intent URL for a given channel. Returns `null`
 * for `copy_link` (no intent — clipboard write) and `embed_iframe` (no
 * intent — modal with copyable snippet). Both of those code paths are
 * handled inside the `<SharingActions>` component directly.
 *
 * URL templates pinned to ui-architecture-prd.md §34.5:
 *   twitter:  https://twitter.com/intent/tweet?text=<ogTitle>&url=<canonical>
 *   linkedin: https://www.linkedin.com/shareArticle?mini=true&url=<canonical>&title=<ogTitle>
 *   whatsapp: https://api.whatsapp.com/send?text=<ogTitle>%20<canonical>
 *   facebook: https://www.facebook.com/sharer/sharer.php?u=<canonical>
 *   reddit:   https://www.reddit.com/submit?url=<canonical>&title=<ogTitle>
 *   email:    mailto:?subject=<ogTitle>&body=<canonical>
 *
 * Every URL parameter is URI-encoded so og titles containing `&`, `?`,
 * `#`, or non-ASCII chars survive the round-trip to the target site.
 */
export function buildShareIntentUrl(
  channel: ShareChannel,
  args: { canonicalUrl: string; ogTitle: string },
): string | null {
  const url = encodeURIComponent(args.canonicalUrl);
  const title = encodeURIComponent(args.ogTitle);
  switch (channel) {
    case 'copy_link':
    case 'embed_iframe':
      return null;
    case 'twitter':
      return `https://twitter.com/intent/tweet?text=${title}&url=${url}`;
    case 'linkedin':
      return `https://www.linkedin.com/shareArticle?mini=true&url=${url}&title=${title}`;
    case 'whatsapp':
      // PRD spec: %20 separator between title and url (not & — it's not a query).
      return `https://api.whatsapp.com/send?text=${title}%20${url}`;
    case 'facebook':
      return `https://www.facebook.com/sharer/sharer.php?u=${url}`;
    case 'reddit':
      return `https://www.reddit.com/submit?url=${url}&title=${title}`;
    case 'email':
      return `mailto:?subject=${title}&body=${url}`;
  }
}

/**
 * Build the embed iframe snippet for the embed-modal copy-to-clipboard
 * action. Pinned to TOOLS_INVENTORY.json meta.platform_capabilities
 * .sharing.embed.iframe shape (origin from env so dev/staging/prod
 * each render with their own origin):
 *
 *   <iframe src='https://app.fyxel.com/embed/s/<shortCode>' width='600'
 *           height='400'></iframe>
 *
 * Width/height match the inventory default. Future per-tool overrides
 * (when inventory grows `embed.default_width` / `default_height`) will
 * pass them in via the second arg.
 */
export function buildEmbedSnippet(
  shortCode: string,
  opts: { origin?: string; width?: number; height?: number } = {},
): string {
  const origin = opts.origin ?? defaultOrigin();
  const width = opts.width ?? 600;
  const height = opts.height ?? 400;
  return `<iframe src="${origin}/embed/s/${shortCode}" width="${width}" height="${height}" frameborder="0"></iframe>`;
}

/**
 * Build the canonical share URL (`/s/<short_code>`) per ui-arch §34.1.
 * This is the URL that goes into the clipboard on `copy_link` and into
 * every intent URL's `?url=` parameter.
 *
 * Origin resolution: caller can override via `opts.origin` (used by
 * tests + by future SSR-rendered email templates). Default resolves
 * to `window.location.origin` in the browser, or `''` (relative URL)
 * outside of one — which is what the test harness sees and what
 * keeps the helper SSR-safe even though the app is SPA-only today.
 */
export function buildCanonicalShareUrl(shortCode: string, opts: { origin?: string } = {}): string {
  const origin = opts.origin ?? defaultOrigin();
  return `${origin}/s/${shortCode}`;
}

function defaultOrigin(): string {
  if (typeof window === 'undefined') return '';
  return window.location.origin;
}

// ──────────────────────────────────────────────────────────────────────
// Clipboard helper
// ──────────────────────────────────────────────────────────────────────

export interface CopyResult {
  ok: boolean;
  /** When `ok === false`, the reason — surfaces to the toast message. */
  reason?: 'no-clipboard' | 'denied' | 'unknown';
}

/**
 * Copy a string to the system clipboard via `navigator.clipboard.writeText`.
 * Returns a `CopyResult` rather than throwing so call sites can pivot to a
 * fallback (e.g. select-and-prompt for non-secure-context browsers) without
 * a try/catch. Used by the `<SharingActions>` copy-link button + by the
 * embed modal copy-snippet button.
 *
 * Why we don't ship a `<input>+document.execCommand('copy')` fallback:
 * every browser Fyxel targets (Chrome / Edge / Firefox / Safari current
 * versions) ships the async Clipboard API in secure contexts. The legacy
 * fallback would inject DOM, race React renders, and only matter for
 * insecure-context (http://) deploys we explicitly do not support.
 */
export async function copyToClipboard(text: string): Promise<CopyResult> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
    return { ok: false, reason: 'no-clipboard' };
  }
  try {
    await navigator.clipboard.writeText(text);
    return { ok: true };
  } catch (err) {
    // DOMException name === 'NotAllowedError' is the permissions-denied
    // shape; everything else maps to 'unknown'. Surfacing the granular
    // reason lets the toast distinguish "we couldn't access your
    // clipboard" from "something weird happened, here's the URL to
    // copy manually".
    const denied = err instanceof DOMException && err.name === 'NotAllowedError';
    return { ok: false, reason: denied ? 'denied' : 'unknown' };
  }
}

// ──────────────────────────────────────────────────────────────────────
// Telemetry adapter
// ──────────────────────────────────────────────────────────────────────

/**
 * Emit the right telemetry event for a non-copy channel intent open.
 * Centralized here (rather than in the component) so a future
 * `useShareableRun` hook or programmatic share-from-keyboard-shortcut
 * helper can reuse the same emission shape without re-implementing the
 * channel-to-event mapping. `copy_link` is excluded — copy emits
 * `share.copied` directly via `telemetry.shareCopied`.
 */
export function emitChannelOpened(channel: ShareChannel, shortCode: string): void {
  if (channel === 'copy_link') return;
  telemetry.shareOpenedOnChannel({ shortCode, channel });
}
