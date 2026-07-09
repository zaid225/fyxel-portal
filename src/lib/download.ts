// Shared client-side file download helper.
//
// Promoted out of FaqGeneratorPage (UIUX-PORTAL-83, audit row ~34) so the
// several tool pages that hand-roll the same Blob → object-URL → anchor-click
// dance (FaqGeneratorPage, TextHumanizerPage, PdfHighlighterPage, …) can share
// one implementation. Behaviour-identical to the original inline helper.

/**
 * Trigger a browser download of in-memory string content.
 *
 * Creates a Blob, wires it to a transient object URL on a synthetic anchor,
 * clicks it, then revokes the URL to avoid leaking the blob. No-op-safe to
 * call from an event handler; the anchor is never attached to the DOM.
 *
 * @param filename Suggested download filename (the anchor's `download` attr).
 * @param content  The file body.
 * @param mime     MIME type for the Blob (e.g. `application/json`).
 */
export function download(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
