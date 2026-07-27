// Domain Valuation hub — the user-facing surface for `domains.valuation`
// (4-tools program). Tab shell over five surfaces:
//   Lookup      — single/multi (≤10) domain search, refresh, deep report.
//   Bulk        — CSV-scale (≤5,000) background valuation export.
//   Portfolios  — group domains, track combined value, revalue, share.
//   Alerts      — price-move notifications on a portfolio's combined value.
//   History     — recent valuation runs.
//
// Tab state mirrors `?tab=lookup|bulk|portfolios|alerts|history` via
// react-router's `useSearchParams`, following the exact controlled-tabs
// pattern `src/pages/settings/Account.tsx` established: unknown/missing
// values normalize to the default tab with `replace: true` (no dead entry
// in history), and switching tabs is a normal history push (back button
// walks tab history).
//
// Mounted two ways (both render this same component):
//   - `/tools/domains` — a dedicated top-level route (App.tsx), reachable
//     even before the tool is seeded in the public catalog.
//   - `/tools/<category>/domain-valuation` — the generic per-tool dispatcher,
//     via `SHIPPED_TOOL_PAGES['domains.valuation']`
//     (`DomainsHubShippedPage.tsx`), once the catalog carries the seeded row.
//
// Auth posture: EVERY `/api/domains/*` route requires a Clerk session —
// `requireUserId` throws FORBIDDEN unconditionally when signed out
// (routes/domains/shared.ts), unlike the AI shells' anonymous-with-IP-quota
// path. The Lookup tab pre-emptively gates its form behind `isAuthenticated`;
// the other tabs assume a session (reachable in practice only after sign-in,
// since nothing links to them for anonymous visitors) and simply no-op their
// fetches when no token is available.
import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

import { DomainsLookupTab } from './DomainsLookupTab';
import { DomainsBulkTab } from './DomainsBulkTab';
import { DomainsPortfoliosTab } from './DomainsPortfoliosTab';
import { DomainsAlertsTab } from './DomainsAlertsTab';
import { DomainsHistoryTab } from './DomainsHistoryTab';
import { DomainsReportsTab } from './DomainsReportsTab';

/** `tools.slug` for this program (mirrors fyxel-backend's DOMAIN_TOOL_SLUG). Rendered as a slug chip per PRD-19 §25. */
export const DOMAIN_TOOL_SLUG = 'domain-valuation';
const CANONICAL_PATH = '/tools/domains';

const DOMAIN_TABS = ['lookup', 'bulk', 'portfolios', 'alerts', 'history', 'reports'] as const;
type DomainTab = (typeof DOMAIN_TABS)[number];
const DEFAULT_TAB: DomainTab = 'lookup';

function isDomainTab(value: string | null): value is DomainTab {
  return value !== null && (DOMAIN_TABS as readonly string[]).includes(value);
}

export default function DomainsHubPage() {
  const { t } = useTranslation('domains');
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: DomainTab = useMemo(() => (isDomainTab(rawTab) ? rawTab : DEFAULT_TAB), [rawTab]);

  // Normalise unknown / missing `?tab=` to the default — keeps deep-links
  // copy-pasteable and prevents the Tabs primitive from a "no active tab"
  // flash on first paint when the URL is bare `/tools/domains`.
  useEffect(() => {
    if (rawTab === null || isDomainTab(rawTab)) return;
    const next = new URLSearchParams(searchParams);
    next.set('tab', DEFAULT_TAB);
    setSearchParams(next, { replace: true });
  }, [rawTab, searchParams, setSearchParams]);

  function handleTabChange(value: string) {
    if (!isDomainTab(value)) return;
    const next = new URLSearchParams(searchParams);
    next.set('tab', value);
    setSearchParams(next);
  }

  async function copyLink() {
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      await navigator.clipboard.writeText(`${origin}${CANONICAL_PATH}`);
      toast.success(t('link_copied'));
    } catch {
      toast.error(t('link_copy_failed'));
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 md:py-14">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{t('title')}</h1>
          {/* Slug chip + copy-link — PRD-19 §25: every tool page must render its slug somewhere accessible. */}
          <Badge variant="outline" className="gap-1 font-mono text-[11px]" data-testid="domains-slug-chip">
            {t('tool_slug_label')}: {DOMAIN_TOOL_SLUG}
          </Badge>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            onClick={() => void copyLink()}
            aria-label={t('copy_link')}
            title={t('copy_link')}
            data-testid="domains-copy-link"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
        <p className="text-muted-foreground">{t('subtitle')}</p>
      </header>

      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="lookup" data-testid="domains-tab-lookup">
            {t('tabs.lookup')}
          </TabsTrigger>
          <TabsTrigger value="bulk" data-testid="domains-tab-bulk">
            {t('tabs.bulk')}
          </TabsTrigger>
          <TabsTrigger value="portfolios" data-testid="domains-tab-portfolios">
            {t('tabs.portfolios')}
          </TabsTrigger>
          <TabsTrigger value="alerts" data-testid="domains-tab-alerts">
            {t('tabs.alerts')}
          </TabsTrigger>
          <TabsTrigger value="history" data-testid="domains-tab-history">
            {t('tabs.history')}
          </TabsTrigger>
          <TabsTrigger value="reports" data-testid="domains-tab-reports">
            {t('tabs.reports')}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="lookup" className="mt-4">
          <DomainsLookupTab />
        </TabsContent>
        <TabsContent value="bulk" className="mt-4">
          <DomainsBulkTab />
        </TabsContent>
        <TabsContent value="portfolios" className="mt-4">
          <DomainsPortfoliosTab />
        </TabsContent>
        <TabsContent value="alerts" className="mt-4">
          <DomainsAlertsTab />
        </TabsContent>
        <TabsContent value="history" className="mt-4">
          <DomainsHistoryTab />
        </TabsContent>
        <TabsContent value="reports" className="mt-4">
          <DomainsReportsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
