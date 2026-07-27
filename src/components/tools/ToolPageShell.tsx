// <ToolPageShell> — phase-5 per-tool runner shell.
//
// Lifted from the placeholder page at `src/pages/tools/[category]/[slug]/index.tsx`
// (T-69) and generalised so the 41 P0 + 107 P1 client-side TOOL-* iterations
// can each ship a "thin UI page" without re-implementing breadcrumb /
// header / related-tools / SEO plumbing.
//
// Scope owned by this shell
// ─────────────────────────────────────────────────────────────────────────
//   - Breadcrumb (Tools → Category → Tool).
//   - Tool header (icon, name, badges, description, I/O types).
//   - <main> region wrapping the per-tool children (input + controls +
//     output cards — the per-tool page owns the body shape).
//   - Related-tools footer (3-4 sibling cards from the same category).
//   - Back-to-category link.
//   - SEO: document.title swap + meta-description tag mutation +
//     canonical link tag + JSON-LD `SoftwareApplication` structured-data
//     injection. All mutations are cleaned up on unmount so the per-tool
//     shell never leaks state into the rest of the SPA.
//
// NOT owned by this shell (Batch 04 + later)
// ─────────────────────────────────────────────────────────────────────────
//   - Action bar (Save Draft / History dropdown / Favorite / Share /
//     Embed / Bulk) — ui-architecture-prd §10.2; lands with PRD-08 drafts
//     wiring, sharing UI, and bulk plan-gate.
//   - Output action bar (Copy / Download / Explain / Re-run / Open in…)
//     — per-tool body owns Copy today via `<ToolPageShell>`'s
//     `outputActions` slot; the rest land with PRD-12 runner SDK.
//   - Platform deep-link contract (`?draft=`, `?history=`) — Batch 04.
//   - Keyboard shortcuts (Ctrl+Enter run, Ctrl+S save) — §30 PRD-15
//     follow-up.
//
// Why a shell + body split (not a single page-component pattern)
// ─────────────────────────────────────────────────────────────────────────
// Each P0/P1 tool needs the same chrome but a different input/output
// shape (textarea vs file upload vs JSON editor vs color picker). Pulling
// the shell out lets every per-tool page focus on the runner body alone;
// the dispatcher in `[category]/[slug]/index.tsx` mounts the matching
// `<ToolPageShell>` based on the inventory entry it already loaded. When
// the platform action bar (drafts / history / favorites / share) lands it
// wires into the shell once and every tool inherits it for free.

import { useEffect, useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ChevronRight } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { resolveCategoryIcon } from '@/lib/category-icons';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import { ToolEnrichmentSections } from '@/components/tools/ToolEnrichmentSections';
import { toFaqPageJsonLd } from '@/lib/faq/faq-export';
import { AiBadge } from '@/components/layout/sidebar/Badges';
import { isAiTool } from '@/lib/tools/is-ai-tool';

/**
 * Props accepted by the shell. `children` is the per-tool body (input
 * card, controls card, run button, output card). `seoTitleOverride` and
 * `seoDescriptionOverride` let a shipped tool page customise the SEO
 * surface beyond the inventory-driven defaults (the inventory's
 * `short_description` is what the public catalog uses — a per-tool page
 * may want a richer description).
 */
export interface ToolPageShellProps {
  category: PublicCategory;
  tool: PublicTool;
  children: ReactNode;
  /** Optional override for the `<title>` tag. Default: `${tool.name} · Fyxel`. */
  seoTitleOverride?: string;
  /** Optional override for `<meta name="description">`. Default: inventory description. */
  seoDescriptionOverride?: string;
  /**
   * Optional action bar slot rendered in the header next to the tool title
   * (T-245 / PRD-14 §10.2). The dispatcher injects the FavoriteButton here
   * because it sits inside the ClerkProvider tree; the shell itself stays
   * Clerk-free so per-tool unit tests don't need to mount a ClerkProvider.
   */
  actionBar?: ReactNode;
}

/**
 * The shell. Renders breadcrumb + header + children + related tools +
 * back link, and mutates `<head>` for SEO during the page's lifetime.
 */
export function ToolPageShell({
  category,
  tool,
  children,
  seoTitleOverride,
  seoDescriptionOverride,
  actionBar,
}: ToolPageShellProps) {
  const { t } = useTranslation('tool-runner');
  const CategoryIcon = resolveCategoryIcon(category.icon);
  const meta = tool.metadata as
    | { comingSoon?: boolean; beta?: boolean; new?: boolean }
    | null;
  const parentComingSoon = !category.is_active;
  const isComingSoon = parentComingSoon || !tool.is_active || meta?.comingSoon === true;
  const isPro = tool.plan_gate !== 'free';
  const isBeta = meta?.beta === true;
  const isNew = meta?.new === true;

  const related = useMemo(
    () =>
      category.tools
        .filter(
          (t) =>
            t.id !== tool.id &&
            t.is_active &&
            (t.metadata as { comingSoon?: boolean } | null)?.comingSoon !== true,
        )
        .slice(0, 4),
    [category.tools, tool.id],
  );

  const enrichTitle = (tool.metadata?.seo_title as string | undefined) || undefined;
  const enrichDesc = (tool.metadata?.seo_description as string | undefined) || undefined;
  // Explicit per-tool page override wins; enrichment metadata is the next
  // fallback; inventory description is the final fallback.
  const effectiveSeoTitle = seoTitleOverride ?? enrichTitle;
  const effectiveSeoDescription = seoDescriptionOverride ?? enrichDesc;

  const description =
    effectiveSeoDescription ?? tool.description_md ?? `${tool.name} — Fyxel tool.`;
  const title = effectiveSeoTitle ?? `${tool.name} · Fyxel`;
  const canonicalPath = `/tools/${category.slug}/${tool.slug}`;

  // Compute FAQPage JSON-LD payload once so the effect below can depend on it.
  const faqRaw = tool.metadata?.faq;
  const faqLd = useMemo(
    () =>
      Array.isArray(faqRaw) && faqRaw.length > 0
        ? toFaqPageJsonLd(
            (faqRaw as { q: string; a: string }[]).map((f, i) => ({
              id: String(i),
              question: f.q,
              answer: f.a,
              source: 'ai' as const,
            })),
          )
        : null,
    [faqRaw],
  );

  useSeoHead({
    title,
    description,
    canonicalPath,
    toolName: tool.name,
    isFree: !isPro,
    faqLd,
  });

  return (
    // Width: max-w-7xl matches the catalog (`/tools/index.tsx`), category
    // (`/tools/[category]/index.tsx`), and global Layout wrapper — keeps the
    // page from visibly shrinking when navigating from list → detail. The
    // per-tool body inside `<main>` is still responsible for laying its own
    // input/output cards on a wide canvas (use `sm:grid-cols-2` or
    // `lg:grid-cols-3` inside the body when the tool benefits from it).
    <div className="mx-auto max-w-7xl px-4 py-10 md:py-14">
      <nav aria-label={t('breadcrumb.aria_label', { defaultValue: 'Breadcrumb' })} className="mb-4">
        <ol className="flex items-center gap-1 text-sm text-muted-foreground">
          <li>
            <Link to="/tools" className="hover:text-foreground transition-colors">
              {t('breadcrumb.tools', { defaultValue: 'Tools' })}
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="h-4 w-4" />
          </li>
          <li>
            <Link
              to={`/tools/${category.slug}`}
              className="hover:text-foreground transition-colors"
            >
              {category.name}
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="h-4 w-4" />
          </li>
          <li className="font-medium text-foreground" aria-current="page">
            {tool.name}
          </li>
        </ol>
      </nav>

      <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start">
        <span
          className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
          aria-hidden="true"
        >
          <CategoryIcon className="h-6 w-6" />
        </span>
        <div className="flex-1 min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-2xl md:text-3xl font-semibold tracking-tight">
            <span>{tool.name}</span>
            {isAiTool(tool) ? <AiBadge /> : null}
            {isNew ? (
              <Badge className="text-xs">{t('badge.new', { defaultValue: 'New' })}</Badge>
            ) : null}
            {isBeta ? (
              <Badge variant="secondary" className="text-xs">
                {t('badge.beta', { defaultValue: 'Beta' })}
              </Badge>
            ) : null}
            {isPro && !isComingSoon ? (
              <Badge
                variant="outline"
                className="text-xs border-amber-500/40 text-amber-700 dark:text-amber-300"
              >
                {t('badge.pro', { defaultValue: 'Pro' })}
              </Badge>
            ) : null}
            {isComingSoon ? (
              <Badge variant="secondary" className="text-xs">
                {t('badge.coming_soon', { defaultValue: 'Coming soon' })}
              </Badge>
            ) : null}
          </h1>
          {tool.description_md ? (
            <p className="mt-1 text-muted-foreground">{tool.description_md}</p>
          ) : null}
          <p className="mt-2 text-xs text-muted-foreground">
            {t('io.input', { defaultValue: 'Input:' })}{' '}
            <span className="font-medium text-foreground">{tool.input_type}</span> ·{' '}
            {t('io.output', { defaultValue: 'Output:' })}{' '}
            <span className="font-medium text-foreground">{tool.output_type}</span>
          </p>
        </div>
        {actionBar ? <div className="shrink-0 self-start">{actionBar}</div> : null}
      </header>

      <main data-testid="tool-runner-body" className="mb-10">
        {children}
      </main>

      <div className="mb-10">
        <ToolEnrichmentSections tool={tool} />
      </div>

      {related.length > 0 ? (
        <section aria-labelledby="related-heading">
          <h2 id="related-heading" className="mb-3 text-sm font-semibold text-muted-foreground">
            {t('related.heading', { category: category.name, defaultValue: 'More in {category}' })}
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {related.map((r) => (
              <li key={r.id}>
                <Link
                  to={`/tools/${category.slug}/${r.slug}`}
                  className="block rounded-lg border bg-card p-3 transition-colors hover:border-primary/50 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <p className="text-sm font-medium">{r.name}</p>
                  {r.description_md ? (
                    <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                      {r.description_md}
                    </p>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="mt-10">
        <Button asChild variant="ghost" size="sm">
          <Link to={`/tools/${category.slug}`} className="inline-flex items-center gap-1.5">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t('back', { category: category.name, defaultValue: 'Back to {category}' })}
          </Link>
        </Button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// SEO head mutation.
// ─────────────────────────────────────────────────────────────────────────
//
// Why we mutate `<head>` directly instead of pulling react-helmet-async:
//   - One install + provider + Suspense seam for ~6 mutations per page is
//     a heavy dep for a Vite SPA with no SSR. The tags we need (title,
//     meta description, link canonical, JSON-LD) are 4 standard slots
//     that document.head can host with a small useEffect.
//   - The crawler that matters (Googlebot) waits for the JS to settle
//     before reading <head>, so client-side mutation is sufficient for
//     index discovery. The OG/Twitter cards (which need server-side
//     rendering to be respected by social scrapers) ride on the public
//     /og/* preview routes per ui-architecture-prd §34 — not this shell.
//   - JSON-LD is injected as a single <script type="application/ld+json">
//     element that we own end-to-end so the cleanup is a single removeChild.

interface SeoInputs {
  title: string;
  description: string;
  canonicalPath: string;
  toolName: string;
  isFree: boolean;
  /** Pre-serialised FAQPage JSON-LD string, or null when the tool has no FAQ. */
  faqLd: string | null;
}

const JSONLD_SCRIPT_ID = 'tool-page-jsonld';
const FAQLD_SCRIPT_MARKER = 'faqpage';

function useSeoHead({ title, description, canonicalPath, toolName, isFree, faqLd }: SeoInputs) {
  useEffect(() => {
    const prevTitle = document.title;
    document.title = title;

    const meta = ensureMeta('description');
    const prevDescription = meta.getAttribute('content');
    meta.setAttribute('content', description);

    const link = ensureCanonical();
    const prevHref = link.getAttribute('href');
    const origin =
      typeof window !== 'undefined' && window.location ? window.location.origin : '';
    link.setAttribute('href', `${origin}${canonicalPath}`);

    // ── SoftwareApplication JSON-LD (unchanged) ────────────────────────
    const ldNode = document.createElement('script');
    ldNode.id = JSONLD_SCRIPT_ID;
    ldNode.type = 'application/ld+json';
    ldNode.text = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: toolName,
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'Web',
      description,
      url: `${origin}${canonicalPath}`,
      offers: isFree
        ? {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'USD',
          }
        : undefined,
    });
    // De-dupe: remove any prior JSON-LD node from a sibling tool page that
    // may have been swapped without unmounting (defensive — React reuses
    // ToolDetail across slugs).
    const existing = document.getElementById(JSONLD_SCRIPT_ID);
    if (existing) existing.remove();
    document.head.appendChild(ldNode);

    // ── FAQPage JSON-LD (injected only when the tool carries FAQ data) ─
    // Uses dataset.seo = 'faqpage' as a stable marker so re-renders on the
    // same tool find-and-replace rather than duplicate; navigating away
    // cleans up via the cleanup return below.
    const existingFaq = document.head.querySelector<HTMLScriptElement>(
      `script[data-seo="${FAQLD_SCRIPT_MARKER}"]`,
    );
    if (existingFaq) existingFaq.remove();

    let faqNode: HTMLScriptElement | null = null;
    if (faqLd !== null) {
      faqNode = document.createElement('script');
      faqNode.type = 'application/ld+json';
      faqNode.dataset.seo = FAQLD_SCRIPT_MARKER;
      faqNode.text = faqLd;
      document.head.appendChild(faqNode);
    }

    return () => {
      document.title = prevTitle;
      if (prevDescription !== null) meta.setAttribute('content', prevDescription);
      else meta.removeAttribute('content');
      if (prevHref !== null) link.setAttribute('href', prevHref);
      else link.removeAttribute('href');
      ldNode.remove();
      faqNode?.remove();
    };
  }, [title, description, canonicalPath, toolName, isFree, faqLd]);
}

function ensureMeta(name: string): HTMLMetaElement {
  const existing = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (existing) return existing;
  const next = document.createElement('meta');
  next.setAttribute('name', name);
  document.head.appendChild(next);
  return next;
}

function ensureCanonical(): HTMLLinkElement {
  const existing = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (existing) return existing;
  const next = document.createElement('link');
  next.setAttribute('rel', 'canonical');
  document.head.appendChild(next);
  return next;
}
