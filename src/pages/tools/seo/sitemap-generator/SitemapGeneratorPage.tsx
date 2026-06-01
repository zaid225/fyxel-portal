// Sitemap Generator page (seo.sitemap_generator).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Download, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { seoRunner } from '@/lib/runners/seo-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface SitemapGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function SitemapGeneratorPage({ category, tool }: SitemapGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  sitemap: string | null;
  urlCount: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', sitemap: null, urlCount: null, errorCode: null, errorMessage: null, durationMs: null };

function parseUrlInput(raw: string): Array<Record<string, unknown>> {
  return raw.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    // Allow either plain URL or pipe-delimited: url | last_mod | change_freq | priority
    const parts = line.split('|').map((p) => p.trim());
    const entry: Record<string, unknown> = { url: parts[0] };
    if (parts[1]) entry.last_mod = parts[1];
    if (parts[2]) entry.change_freq = parts[2];
    if (parts[3]) {
      const n = Number(parts[3]);
      if (Number.isFinite(n)) entry.priority = n;
    }
    return entry;
  });
}

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [urls, setUrls] = useState('https://example.com/ | 2026-05-31 | daily | 1.0\nhttps://example.com/about | 2026-05-31 | monthly | 0.7\nhttps://example.com/contact | 2026-05-31 | yearly | 0.5');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const parsed = parseUrlInput(urls);
    const result = await seoRunner.run({
      toolId: 'seo.sitemap_generator',
      toolSlug: toolFullSlug,
      inputs: { urls: parsed },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        sitemap: typeof o.sitemap_xml === 'string' ? o.sitemap_xml : null,
        urlCount: typeof o.url_count === 'number' ? o.url_count : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.sitemap) return;
    try { await navigator.clipboard.writeText(state.sitemap); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const downloadHref = state.sitemap ? `data:application/xml;charset=utf-8,${encodeURIComponent(state.sitemap)}` : '#';
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="sg-urls">{t('sitemap_generator.urls_label')}</Label>
            <Textarea id="sg-urls" data-testid="sg-urls" rows={10} value={urls}
              onChange={(e) => setUrls(e.target.value)} className="resize-y font-mono text-sm" />
            <p className="text-xs text-muted-foreground">{t('sitemap_generator.urls_help')}</p>
          </div>
          <div>
            <Button data-testid="sg-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="sg-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.sitemap ? (
            <>
              <pre data-testid="sg-sitemap" className="max-h-96 overflow-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.sitemap}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={handleCopy} data-testid="sg-copy" className="gap-2">
                    <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                  </Button>
                  <Button asChild variant="outline" size="sm" className="gap-2">
                    <a data-testid="sg-download" href={downloadHref} download="sitemap.xml">
                      <Download className="h-4 w-4" aria-hidden="true" />{t('sitemap_generator.download_cta')}
                    </a>
                  </Button>
                </div>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {state.urlCount !== null ? <span data-testid="sg-count">{t('sitemap_generator.count_chip', { n: state.urlCount })}</span> : null}
                  {state.durationMs !== null ? <span data-testid="sg-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="sg-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
