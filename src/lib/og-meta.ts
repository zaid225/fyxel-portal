// og-meta.ts — imperative OpenGraph / Twitter-card meta-tag management for
// the Vite SPA (SHARE-LINK social-preview slice).
//
// Why this exists
// ---------------
// Nexvert is a client-rendered SPA (CLAUDE.md stack-lock: Vite + React, NO
// SSR/RSC). There is no server render pass that can emit per-share OG tags
// into the initial HTML. So when a `/s/:shortCode` share resolves at runtime
// we mutate `document.head` directly, creating/updating the small set of
// OpenGraph + Twitter meta tags that drive the link-unfurl card.
//
// LIMITATION (called out deliberately, mirrored in the PR/report)
// ---------------------------------------------------------------
// Most production crawlers that build unfurl cards — Slack, Twitter/X,
// Facebook, LinkedIn, iMessage, Discord's server-side fetcher — request the
// raw HTML and do NOT execute JavaScript. They will therefore see whatever
// static `<meta>` tags ship in index.html, NOT the values this helper sets at
// runtime. True crawler previews require either SSR or a dedicated
// server-rendered OG route (e.g. `GET /og/s/:code` returning HTML with the
// tags inlined, or an `/og/s/:code.png` image endpoint) — both are OUT OF
// SCOPE here and tracked as backend follow-ups (see shares route header
// comment "GET /og/s/:code.png — server-rendered OG image").
//
// This helper still earns its place: it covers (a) clients that DO execute JS
// before snapshotting (some chat embeds, in-app browsers, preview bots that
// run a headless browser), (b) the document `<title>`-adjacent social state
// for users who "view source" or use JS-aware share extensions, and (c) it is
// the natural seam to swap for SSR-injected tags later without touching the
// page component. It is the right incremental step, not the whole story.
//
// Design: every export is pure-ish and side-effect-scoped to `document.head`,
// and `applyOgMeta` returns a cleanup function (so callers — typically a React
// effect — can restore the prior head state on unmount). SSR-safe: a missing
// `document` makes every function a no-op returning a no-op cleanup.

/** Marks a tag this helper created so cleanup only removes what it added
 *  (never a tag that shipped in index.html). */
const MANAGED_ATTR = 'data-og-managed';

export interface OgMetaInput {
  /** OG + Twitter title. Falls back to a generic Nexvert title when empty. */
  title?: string | null;
  /** OG + Twitter description. Falls back to a generic Nexvert blurb. */
  description?: string | null;
  /** Canonical absolute URL for `og:url`. Omitted tag when empty. */
  url?: string | null;
  /** `og:type` — defaults to 'website'. */
  type?: string;
}

/** Fallbacks used when a share has no title/summary. Kept here (not in a
 *  locale file) on purpose: OG/Twitter card copy is consumed by external
 *  crawlers, not rendered in-app, so it is not user-facing display text in
 *  the i18n sense — it has no `t()` scope and no per-viewer locale (the
 *  unfurling client picks the locale, not Nexvert). English is correct here. */
// i18n-allow: OG/Twitter card metadata is consumed by external crawlers, not rendered in-app.
export const OG_FALLBACK_TITLE = 'Shared on Nexvert';
// i18n-allow: OG/Twitter card metadata is consumed by external crawlers, not rendered in-app.
export const OG_FALLBACK_DESCRIPTION =
  'A shared tool result on Nexvert — the all-in-one converter and tools workspace.';

/** The exact tag set this helper manages, expressed as selector + how to set
 *  its content. `property` tags are OpenGraph; `name` tags are Twitter. */
interface ManagedTag {
  /** Attribute that identifies the tag (`property` or `name`). */
  attr: 'property' | 'name';
  /** The attribute value, e.g. 'og:title' or 'twitter:card'. */
  key: string;
}

const MANAGED_TAGS: ManagedTag[] = [
  { attr: 'property', key: 'og:title' },
  { attr: 'property', key: 'og:description' },
  { attr: 'property', key: 'og:type' },
  { attr: 'property', key: 'og:url' },
  { attr: 'name', key: 'twitter:card' },
  { attr: 'name', key: 'twitter:title' },
  { attr: 'name', key: 'twitter:description' },
];

function hasDocument(): boolean {
  return typeof document !== 'undefined' && !!document.head;
}

/**
 * Resolve an `OgMetaInput` into the concrete content string for each managed
 * tag. Exported for testing — pure, no DOM. Returns `null` for a tag that
 * should be omitted (e.g. `og:url` when no URL is supplied).
 */
export function resolveOgValues(input: OgMetaInput): Record<string, string | null> {
  const title = input.title?.trim() || OG_FALLBACK_TITLE;
  const description = input.description?.trim() || OG_FALLBACK_DESCRIPTION;
  const url = input.url?.trim() || null;
  const type = input.type?.trim() || 'website';
  return {
    'og:title': title,
    'og:description': description,
    'og:type': type,
    'og:url': url,
    'twitter:card': 'summary',
    'twitter:title': title,
    'twitter:description': description,
  };
}

/** Find an existing meta tag by attr/key, or null. */
function findTag(attr: 'property' | 'name', key: string): HTMLMetaElement | null {
  return document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${CSS.escape(key)}"]`);
}

/**
 * Apply OG + Twitter meta tags to `document.head`, reflecting `input`.
 *
 * For each managed tag:
 *   - content `null`  → the tag is omitted (any managed tag we previously
 *     created for that key is removed; a pre-existing static tag is left
 *     untouched).
 *   - content present → reuse an existing tag if one is there (updating its
 *     `content`), otherwise create one tagged with `data-og-managed`.
 *
 * Returns a cleanup function that restores `document.head` to its prior
 * state: tags this call created are removed; tags it mutated are restored to
 * their previous `content` (or removed if they had none). Idempotent — safe
 * to call the returned cleanup more than once.
 *
 * SSR / non-DOM: no-op that returns a no-op cleanup.
 */
export function applyOgMeta(input: OgMetaInput): () => void {
  if (!hasDocument()) return () => {};

  const values = resolveOgValues(input);

  // Record undo state per tag so cleanup is exact.
  interface Undo {
    attr: 'property' | 'name';
    key: string;
    /** Whether THIS call created the element (cleanup removes it). */
    created: boolean;
    /** The element we touched (may be created or pre-existing). */
    el: HTMLMetaElement | null;
    /** Prior content if we mutated a pre-existing tag (cleanup restores it). */
    prevContent: string | null;
  }
  const undos: Undo[] = [];

  for (const { attr, key } of MANAGED_TAGS) {
    const content = values[key] ?? null;
    const existing = findTag(attr, key);

    if (content === null) {
      // Omit this tag. Only remove it if WE manage it; leave static tags be.
      if (existing && existing.hasAttribute(MANAGED_ATTR)) {
        const prev = existing.getAttribute('content');
        existing.remove();
        undos.push({ attr, key, created: false, el: null, prevContent: prev });
      }
      continue;
    }

    if (existing) {
      const prevContent = existing.getAttribute('content');
      existing.setAttribute('content', content);
      undos.push({ attr, key, created: false, el: existing, prevContent });
    } else {
      const el = document.createElement('meta');
      el.setAttribute(attr, key);
      el.setAttribute('content', content);
      el.setAttribute(MANAGED_ATTR, 'true');
      document.head.appendChild(el);
      undos.push({ attr, key, created: true, el, prevContent: null });
    }
  }

  let cleaned = false;
  return function cleanup(): void {
    if (cleaned || !hasDocument()) return;
    cleaned = true;
    for (const undo of undos) {
      if (undo.created) {
        // We created it → remove it (re-find in case it was already detached).
        const el = undo.el ?? findTag(undo.attr, undo.key);
        if (el && el.hasAttribute(MANAGED_ATTR)) el.remove();
      } else if (undo.el) {
        // We mutated a pre-existing tag → restore its prior content.
        if (undo.prevContent === null) {
          undo.el.removeAttribute('content');
        } else {
          undo.el.setAttribute('content', undo.prevContent);
        }
      }
      // (undo.el === null && !created) means we removed a managed tag for a
      // `null` value; recreating it on cleanup is unnecessary — the head
      // returns to "no such managed tag", which is the pre-apply state.
    }
  };
}
