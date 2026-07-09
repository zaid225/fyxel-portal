// proxy-stub-coming-soon — the set of proxy-runner tool ids whose backend
// route does not exist, so every Run is a guaranteed 404.
//
// Why this exists (audit 2026-07-04 §1 — "17 catalog-active tools are dead
// stubs")
// ─────────────────────────────────────────────────────────────────────────
// `proxy-runner.ts` composes `POST /api/tools/{category}/{tool}/run` for
// every entry in `PROXY_TOOLS`. The Fyxel backend exposes no such route
// family, so these calls 404 and the ProxyToolShell renders a "Backend
// service required" alert. The 17 ids below are the subset that ship
// catalog-active (is_active=true), plan_gate=free, with NO coming-soon
// flag — i.e. they render as ordinary clickable sidebar links + live Run
// buttons that fail 100% of the time.
//
// This module is the code-level, reversible mitigation: the catalog
// normalizer (`useToolsCatalog#normalizeCatalog`) force-flags these tools
// `metadata.comingSoon = true`, and the per-tool dispatcher
// (`pages/tools/category/slug/index.tsx#renderShipped`) presents them as
// coming-soon instead of mounting their live-but-broken runner. Both read
// from this ONE set so there's a single source of truth.
//
// The durable fix flips `metadata.comingSoon` in the live `tools` table
// (see planning/audits/2026-07-04-fixes/flip-17-tools-comingsoon.sql). This
// guard ships with the frontend and does NOT depend on that DB change.
//
// Maintenance: the moment a backend route for one of these tools ships,
// REMOVE its id from this set (and drop the row from the SQL rollback).

/**
 * Inventory tool ids (`<category>.<tool>`) whose proxy backend route is not
 * implemented. Frozen — treated as a single source of truth by the catalog
 * normalizer and the per-tool dispatcher.
 */
export const PROXY_STUB_COMING_SOON: ReadonlySet<string> = Object.freeze(
  new Set<string>([
    // File conversion — ebook / office (pandoc / Calibre / LibreOffice).
    'file_conversion.azw3_to_pdf',
    'file_conversion.epub_to_pdf',
    'file_conversion.mobi_to_pdf',
    'file_conversion.odt_to_docx',
    'file_conversion.pptx_to_pdf',
    'file_conversion.rtf_to_docx',
    // Image ML — heavy server-side model.
    'image.image_blur_faces',
    // India — database / rate lookup.
    'india.hsn_code_search',
    'india.inr_currency_converter',
    // Media — Whisper-driven subtitles.
    'media.video_subtitles',
    // Networking — real network probes (server-only).
    'networking.port_checker',
    'networking.traceroute_simulator',
    // PDF — headless Chrome render.
    'pdf.url_to_pdf',
    // SEO — server-side URL fetch (CORS-blocked for browsers).
    'seo.http_header_viewer',
    'seo.lighthouse_lite',
    'seo.page_size_checker',
    'seo.redirect_checker',
  ]),
);

/**
 * True when the given inventory tool id is a dead proxy stub that should be
 * presented as coming-soon. Null/undefined-safe so callers can pass a
 * best-effort resolved id without guarding first.
 */
export function isProxyStubComingSoon(inventoryToolId: string | null | undefined): boolean {
  return typeof inventoryToolId === 'string' && PROXY_STUB_COMING_SOON.has(inventoryToolId);
}
