// SuitesNav — SUITES-01 (ui-architecture-prd.md §33).
//
// Renders the 4 MVP suites (AI / PDF / Image / Video) as a compact discovery
// strip of accent-coloured cards. Suites are curated cross-category groupings
// that sit ABOVE the 21-category catalog as higher-level entry points (§33.1).
//
// Placement decision (§33.2 lists several surfaces — sidebar pinned section,
// header mega-menu, homepage hero rotator, `/suites/<id>` landing pages):
// SUITES-01 is the *navigation UI* slice, and the least-invasive correct spot
// that disturbs no existing chrome is a section at the top of the public tool
// catalog landing (`/tools`). The sidebar pinned section + header mega-menu +
// hero rotator are richer surfaces that warrant their own tasks; this card
// strip is the shared primitive they can later reuse.
//
// Routing decision: each suite's `slug` is a full path like `/suites/ai`, but
// the per-suite landing route is NOT built yet (separate from SUITES-01). To
// avoid shipping links that 404, each card navigates to the suite's
// `primary_category_id` category page (`/tools/<category>`) — the closest
// correct destination that exists today. When `/suites/<id>` lands, swap the
// `to` target to `suite.slug` (one-line change, marked below).
//
// Color decision (§33.3 — per-suite color_token IS allowed, unlike the
// "no category colors" rule): the backend emits `color_token` values
// (`primary_teal` / `accent_red` / `accent_purple` / `accent_orange`). The
// portal theme (index.css) does NOT yet define matching CSS custom
// properties, so we map each token to a self-contained Tailwind accent class
// set here. When the theme adds `--suite-*` tokens, replace SUITE_ACCENT with
// a `@theme inline` mapping (§33 acceptance item: "no hard-coded hex"). These
// classes use Tailwind's built-in palette (not raw hex) so dark mode + the
// design-token pipeline still apply.
//
// All chrome strings flow through the `catalog` namespace (PRD-19). Suite
// titles / taglines come from the API (data, not chrome) and render as-is.

import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';

import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { resolveIcon } from '@/lib/lucide-icons';
import { normalizeCategorySlug } from '@/hooks/useToolsCatalog';
import { useSuites, type Suite } from '@/hooks/useSuites';
import { telemetry } from '@/lib/telemetry';

// Suite icon names from the backend are kebab/lowercase
// (`sparkles`, `file-text`, `image`, `video`); the shared resolver keys are
// PascalCase. Normalise the four known suite icons; unknown names fall back
// to the resolver's `Box`.
const SUITE_ICON_ALIAS: Record<string, string> = {
  sparkles: 'Sparkles',
  'file-text': 'FileText',
  image: 'Image',
  video: 'Video',
};

// color_token → Tailwind accent class set. Uses palette tokens (not hex) so
// theming + dark mode keep working. See file header for the migration path.
interface SuiteAccent {
  iconWrap: string;
  ring: string;
  cta: string;
}
const SUITE_ACCENT: Record<string, SuiteAccent> = {
  primary_teal: {
    iconWrap: 'bg-teal-500/10 text-teal-600 dark:text-teal-400',
    ring: 'hover:border-teal-500/50',
    cta: 'text-teal-600 dark:text-teal-400',
  },
  accent_red: {
    iconWrap: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
    ring: 'hover:border-rose-500/50',
    cta: 'text-rose-600 dark:text-rose-400',
  },
  accent_purple: {
    iconWrap: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
    ring: 'hover:border-violet-500/50',
    cta: 'text-violet-600 dark:text-violet-400',
  },
  accent_orange: {
    iconWrap: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
    ring: 'hover:border-amber-500/50',
    cta: 'text-amber-600 dark:text-amber-400',
  },
};
const FALLBACK_ACCENT: SuiteAccent = {
  iconWrap: 'bg-primary/10 text-primary',
  ring: 'hover:border-primary/50',
  cta: 'text-primary',
};

export function SuitesNav() {
  const { t } = useTranslation('catalog');
  const query = useSuites();

  // Error / empty are non-blocking — the suites strip is an enhancement on
  // top of the catalog. On failure we render nothing so the category grid
  // below is unaffected (no error banner steals attention from the catalog).
  if (query.isError) return null;
  if (!query.isPending && (!query.data || query.data.length === 0)) return null;

  return (
    <section
      aria-labelledby="suites-nav-heading"
      data-testid="suites-nav"
      className="mb-8 md:mb-10"
    >
      <h2 id="suites-nav-heading" className="text-sm font-semibold tracking-tight text-muted-foreground">
        {t('suites.heading', { defaultValue: 'Explore by suite' })}
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {t('suites.subheading', { defaultValue: 'Curated collections of related tools.' })}
      </p>

      {query.isPending ? (
        <SuitesNavSkeleton />
      ) : (
        <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {query.data!.map((suite) => (
            <li key={suite.id}>
              <SuiteCard suite={suite} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SuiteCard({ suite }: { suite: Suite }) {
  const { t } = useTranslation('catalog');
  const Icon = resolveIcon(SUITE_ICON_ALIAS[suite.icon] ?? suite.icon);
  const accent = SUITE_ACCENT[suite.color_token] ?? FALLBACK_ACCENT;

  // See file header: route to the primary category until /suites/<id> ships.
  const to = `/tools/${normalizeCategorySlug(suite.primary_category_id)}`;
  const toolCount = suite.featured_tool_ids.length;

  function handleClick() {
    // Telemetry is best-effort + consent-gated (lib/telemetry). No-ops until
    // PostHog is wired (PRD-09). Matches §33 acceptance: suite.tool_clicked.
    telemetry.suiteViewed({ suite_id: suite.id, surface: 'catalog' });
  }

  return (
    <Link
      to={to}
      onClick={handleClick}
      data-testid="suite-card"
      data-suite-id={suite.id}
      className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      aria-label={t('suites.card_aria', {
        defaultValue: 'Explore the {suite} suite',
        suite: suite.title,
      })}
    >
      <Card className={cn('h-full transition-colors', accent.ring)}>
        <CardContent className="flex flex-col gap-2 p-4">
          <div className="flex items-center gap-2.5">
            <span
              className={cn('inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', accent.iconWrap)}
              aria-hidden="true"
            >
              <Icon className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{suite.title}</p>
              <p className="truncate text-xs text-muted-foreground">{suite.tagline}</p>
            </div>
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-[11px] font-medium text-muted-foreground">
              {t('suites.tool_count', {
                defaultValue: '{count, plural, one {# tool} other {# tools}}',
                count: toolCount,
              })}
            </span>
            <span className={cn('inline-flex items-center gap-1 text-xs font-medium', accent.cta)}>
              {t('suites.explore', { defaultValue: 'Explore' })}
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </span>
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}

function SuitesNavSkeleton() {
  return (
    <ul aria-hidden="true" className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <li key={i}>
          <Card className="h-full">
            <CardContent className="flex flex-col gap-3 p-4">
              <div className="flex items-center gap-2.5">
                <Skeleton className="h-9 w-9 rounded-lg" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-2/3" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
              <Skeleton className="h-3 w-1/3" />
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}

export default SuitesNav;
