// proxy-stub-coming-soon — the set of proxy-runner tool ids whose backend
// route does not exist, so every Run is a guaranteed 404.
//
// Why this exists (audit 2026-07-04 §1 — "17 catalog-active tools are dead
// stubs"; updated 2026-07-11 — Task E unstub batch)
// ─────────────────────────────────────────────────────────────────────────
// `proxy-runner.ts` composes `POST /api/tools/{category}/{tool}/run` for
// every entry in `PROXY_TOOLS`. When the Fyxel backend exposes no such
// route, calls 404 and the ProxyToolShell renders a "Backend service
// required" alert. The ids below are the subset that ship catalog-active
// (is_active=true), plan_gate=free, with NO coming-soon flag — i.e. they'd
// otherwise render as ordinary clickable sidebar links + live Run buttons
// that fail 100% of the time.
//
// This module is the code-level, reversible mitigation: the catalog
// normalizer (`useToolsCatalog#normalizeCatalog`) force-flags these tools
// `metadata.comingSoon = true`, and the per-tool dispatcher
// (`pages/tools/category/slug/index.tsx#renderShipped`) presents them as
// coming-soon instead of mounting their live-but-broken runner. Both read
// from this ONE set so there's a single source of truth.
//
// The durable fix flips `metadata.comingSoon` in the live `tools` table
// (see planning/audits/2026-07-04-fixes/flip-17-tools-comingsoon.sql for
// the original 17, and planning/audits/2026-07-11-fixes/
// activate-13-proxy-tools.sql for this batch's flip). This guard ships
// with the frontend and does NOT depend on that DB change.
//
// 2026-07-11 (Task E): 8 of the original 17 now have live backend routes
// (`/api/tools/<cat>/<tool>/run`) + validated FE pages, so they were
// REMOVED from this set: seo.http_header_viewer, seo.redirect_checker,
// seo.page_size_checker, seo.lighthouse_lite, networking.port_checker,
// networking.traceroute_simulator, india.hsn_code_search,
// india.inr_currency_converter. Two tools have no free data source and
// can never get a real backend route, so they were ADDED as honest
// coming-soon: seo.serp_rank, seo.backlink_checker (see the SEO block
// below). The remaining 9 (6 file_conversion.*, image.image_blur_faces,
// media.video_subtitles, pdf.url_to_pdf) stay stubbed — out of scope /
// not built.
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
    // Media — Whisper-driven subtitles.
    'media.video_subtitles',
    // PDF — headless Chrome render.
    'pdf.url_to_pdf',
    // SEO — no free data source; can't be honestly built (2026-07-11).
    'seo.serp_rank',
    'seo.backlink_checker',
    // 2026-07-24 reachability audit: 4 more live-rendered tools with NO backend
    // route anywhere (the backend has no `pdf` proxy category at all, and
    // media.ts explicitly scopes animated_convert OUT of the proxy family while
    // the FE still dispatches it through ProxyToolShell). Until real routes
    // ship, present them honestly as coming-soon instead of a 100%-failing Run.
    'pdf.password_add',
    'pdf.password_remove',
    'pdf.to_docx',
    'media.animated_convert',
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
