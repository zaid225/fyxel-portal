// Themed favicon — regenerates the browser-tab icon from the ACTIVE theme's
// tokens so the brand mark follows the selected theme (and light/dark mode)
// instead of the static brand pink baked into public/favicon.svg.
//
// The static public/favicon.svg (rect #DB4A99 + white pinwheel) still ships as
// the pre-JS / no-JS fallback and for surfaces that can't read app CSS vars
// (manifest theme_color, apple-touch-icon PNG). Once the theme store applies a
// theme on boot, applyThemedFavicon() swaps the <link rel="icon"> to an inline
// SVG using --primary (tile) + --primary-foreground (pinwheel).

// Same pinwheel geometry as public/favicon.svg / components/layout/Logo.tsx.
const PINWHEEL =
  '<path d="M24 24 C24 15.2 29.8 9.4 38.6 9.4 C38.6 18.2 32.8 24 24 24 Z"/>' +
  '<path d="M24 24 C24 15.2 29.8 9.4 38.6 9.4 C38.6 18.2 32.8 24 24 24 Z" transform="rotate(90 24 24)"/>' +
  '<path d="M24 24 C24 15.2 29.8 9.4 38.6 9.4 C38.6 18.2 32.8 24 24 24 Z" transform="rotate(180 24 24)"/>' +
  '<path d="M24 24 C24 15.2 29.8 9.4 38.6 9.4 C38.6 18.2 32.8 24 24 24 Z" transform="rotate(270 24 24)"/>';

function readVar(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

/**
 * Rebuild the SVG favicon from the current theme's primary tokens and swap it
 * onto the document's <link rel="icon" type="image/svg+xml">. Call after the
 * theme + mode (dark class) have been applied to the root element, so the
 * computed --primary reflects the active theme. Safe no-op outside the browser.
 */
export function applyThemedFavicon(): void {
  if (typeof document === 'undefined') return;
  // Fallbacks mirror the :root defaults in index.css (the __fyxel_seed__ theme).
  const tile = readVar('--primary', 'oklch(0.55 0.18 250)');
  const mark = readVar('--primary-foreground', 'oklch(0.98 0 0)');

  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" role="img" aria-label="Fyxel">' +
    `<rect width="48" height="48" rx="7" fill="${tile}"/>` +
    `<g fill="${mark}">${PINWHEEL}</g>` +
    '</svg>';
  const href = `data:image/svg+xml,${encodeURIComponent(svg)}`;

  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"][type="image/svg+xml"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    link.type = 'image/svg+xml';
    document.head.appendChild(link);
  }
  link.href = href;
}
