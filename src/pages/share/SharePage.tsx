// /s/:shortCode — public share viewer page (SHARING-01).
//
// Renders a snapshot of a tool run that was shared. Read path is fully
// anonymous — no auth required. Routes 410/404 to tailored error states
// so viewers know whether a share was revoked vs never existed.

import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ExternalLink, AlertCircle } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { SharingActions } from '@/components/sharing/SharingActions';
import { buildCanonicalShareUrl } from '@/lib/sharing';
import { applyOgMeta } from '@/lib/og-meta';
import { useShare } from '@/hooks/useShare';
import { useToolsCatalog } from '@/hooks/useToolsCatalog';
import { SnapshotView, hasSnapshotContent } from '@/components/tools/SnapshotView';

export default function SharePage() {
  const { shortCode } = useParams<{ shortCode: string }>();
  const { t } = useTranslation('sharing');
  const share = useShare(shortCode);
  const catalog = useToolsCatalog();

  // SEO + social preview: once the share resolves, set the document title
  // AND the OpenGraph / Twitter-card meta tags so JS-aware unfurl clients
  // render a card. NOTE: most crawlers (Slack/Twitter/Facebook) don't run JS
  // and will only see index.html's static tags — true crawler previews need
  // an SSR/OG route (out of scope; see lib/og-meta.ts header). Effect depends
  // on the three primitive fields (not the object identity) so it re-runs only
  // when the displayed content actually changes.
  const ogTitle = share.data?.title ?? null;
  const ogSummary = share.data?.summary ?? null;
  const ogShortCode = share.data?.short_code ?? null;
  useEffect(() => {
    if (!ogTitle || !ogShortCode) return;
    const prevTitle = document.title;
    document.title = `${ogTitle} · Nexvert`;
    const cleanupOg = applyOgMeta({
      title: ogTitle,
      description: ogSummary,
      url: buildCanonicalShareUrl(ogShortCode),
      type: 'article',
    });
    return () => {
      document.title = prevTitle;
      cleanupOg();
    };
  }, [ogTitle, ogSummary, ogShortCode]);

  if (share.isPending) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 md:py-14">
        <Skeleton className="mb-4 h-8 w-2/3" />
        <Skeleton className="mb-2 h-4 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (share.isError) {
    const status = (share.error as { status?: number } | null)?.status;
    const isGone = status === 410;
    const isNotFound = status === 404;
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 md:py-14">
        <Alert variant="destructive" data-testid="share-error">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          <AlertTitle>
            {isGone
              ? t('viewer.revoked_title', { defaultValue: 'This share is no longer available' })
              : isNotFound
                ? t('viewer.notfound_title', { defaultValue: 'Share not found' })
                : t('viewer.error_title', { defaultValue: 'Could not load this share' })}
          </AlertTitle>
          <AlertDescription>
            {isGone
              ? t('viewer.revoked_body', {
                  defaultValue: 'The share owner revoked this link, or it has expired.',
                })
              : isNotFound
                ? t('viewer.notfound_body', {
                    defaultValue: "The short code doesn't match any active share.",
                  })
                : t('viewer.error_body', {
                    defaultValue: 'Please try again shortly.',
                  })}
          </AlertDescription>
        </Alert>
        <Button asChild variant="outline" size="sm" className="mt-4">
          <Link to="/tools">{t('viewer.browse_tools', { defaultValue: 'Browse tools' })}</Link>
        </Button>
      </div>
    );
  }

  const data = share.data;
  const hasInput = hasSnapshotContent(data.input_snapshot);
  const hasOutput = hasSnapshotContent(data.output_snapshot);
  const tool = catalog.data?.flatMap((c) => c.tools).find((t) => t.slug === data.tool_slug);
  const category = tool ? catalog.data?.find((c) => c.tools.some((tt) => tt.id === tool.id)) : null;
  const toolHref = category ? `/tools/${category.slug}/${data.tool_slug}` : `/tools`;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 md:py-14 space-y-6">
      <header>
        <Badge variant="outline" className="mb-2 text-xs">
          {t('viewer.shared_result_chip', { defaultValue: 'Shared tool result' })}
        </Badge>
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight" data-testid="share-title">
          {data.title}
        </h1>
        {data.summary !== null && data.summary.length > 0 ? (
          <p className="mt-1 text-muted-foreground" data-testid="share-summary">{data.summary}</p>
        ) : null}
        <p className="mt-3 text-xs text-muted-foreground">
          {t('viewer.meta', {
            defaultValue: 'Tool: {tool} · Views: {views}',
            tool: tool?.name ?? data.tool_slug,
            views: data.view_count,
          })}
        </p>
      </header>

      {/* Inputs + Result snapshots. Rendered only when they actually carry
          content — a share minted without a recorded run (backend defaults the
          snapshots to `{}`) shows a friendly note instead of a literal "{}". */}
      {hasInput ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {t('viewer.inputs_heading', { defaultValue: 'Inputs' })}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <SnapshotView value={data.input_snapshot} testid="share-inputs" />
          </CardContent>
        </Card>
      ) : null}

      {hasOutput ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {t('viewer.outputs_heading', { defaultValue: 'Result' })}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <SnapshotView value={data.output_snapshot} testid="share-outputs" />
          </CardContent>
        </Card>
      ) : null}

      {!hasInput && !hasOutput ? (
        <Card>
          <CardContent className="py-6">
            <p className="text-sm text-muted-foreground" data-testid="share-no-snapshot">
              {t('viewer.no_snapshot', {
                defaultValue:
                  "This share doesn't include a saved input or result. Open the tool to run it yourself.",
              })}
            </p>
          </CardContent>
        </Card>
      ) : null}

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <Button asChild variant="default" className="gap-2">
          <Link to={toolHref} data-testid="share-open-tool">
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            {t('viewer.open_tool', { defaultValue: 'Open this tool' })}
          </Link>
        </Button>
        <SharingActions
          shortCode={data.short_code}
          toolId={tool?.id ?? data.tool_slug}
          canonicalUrl={buildCanonicalShareUrl(data.short_code)}
          ogTitle={data.title}
        />
      </div>

      {data.expires_at !== null ? (
        <p className="text-[11px] text-muted-foreground" data-testid="share-expires">
          {t('viewer.expires_at', {
            defaultValue: 'Expires on {date}',
            date: new Date(data.expires_at).toLocaleDateString(),
          })}
        </p>
      ) : null}
    </div>
  );
}
