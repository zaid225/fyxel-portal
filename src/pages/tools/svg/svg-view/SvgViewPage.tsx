// SVG Viewer page (svg.svg_view).
//
// Pastes SVG → renders a live preview + a stats card (width, height,
// viewBox, byte size, per-tag counts).

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';
import DOMPurify from 'dompurify';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { svgClientRunner } from '@/lib/runners/svg-client-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface SvgViewPageProps { category: PublicCategory; tool: PublicTool; }
export default function SvgViewPage({ category, tool }: SvgViewPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  code: string | null;
  width: number | null;
  height: number | null;
  viewBox: string | null;
  tagCounts: Readonly<Record<string, number>> | null;
  byteSize: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', code: null, width: null, height: null, viewBox: null,
  tagCounts: null, byteSize: null, errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [svg, setSvg] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await svgClientRunner.run({
      toolId: 'svg.svg_view',
      toolSlug: toolFullSlug,
      inputs: { svg },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      const tc = o.tag_counts && typeof o.tag_counts === 'object'
        ? (o.tag_counts as Readonly<Record<string, number>>)
        : null;
      setState({
        status: 'success',
        code: typeof o.code === 'string' ? o.code : null,
        width: typeof o.width === 'number' ? o.width : null,
        height: typeof o.height === 'number' ? o.height : null,
        viewBox: typeof o.view_box === 'string' ? o.view_box : null,
        tagCounts: tc,
        byteSize: typeof o.byte_size === 'number' ? o.byte_size : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const tagEntries = state.tagCounts ? Object.entries(state.tagCounts).sort(([a], [b]) => a.localeCompare(b)) : [];
  // User-pasted SVG → sanitize before rendering. Strips scripts, event
  // handlers, javascript:/data: hrefs while preserving the SVG tree.
  const safeSvg = useMemo(
    () => (state.code === null ? '' : DOMPurify.sanitize(state.code, { USE_PROFILES: { svg: true, svgFilters: true } })),
    [state.code],
  );

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="sv-svg">{t('svg_view.svg_label')}</Label>
            <Textarea id="sv-svg" data-testid="sv-svg" rows={10} value={svg}
              onChange={(e) => setSvg(e.target.value)} placeholder={t('svg_view.svg_placeholder')}
              spellCheck={false} className="resize-y font-mono text-sm" />
          </div>
          <div>
            <Button data-testid="sv-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="sv-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.code !== null ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('svg_view.preview_heading')}</CardTitle></CardHeader>
            <CardContent>
              <div className="flex items-center justify-center rounded-md bg-muted/20 p-8 border min-h-48">
                {/* eslint-disable-next-line react/no-danger -- preview of DOMPurify-sanitized SVG (svg/svgFilters profile) */}
                <div data-testid="sv-preview" dangerouslySetInnerHTML={{ __html: safeSvg }} />
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('svg_view.stats_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="sv-stats">
                <div className="rounded-md border bg-muted/20 px-3 py-2">
                  <dt className="text-xs text-muted-foreground">{t('svg_view.width_label')}</dt>
                  <dd className="font-mono text-base tabular-nums" data-testid="sv-width">{state.width !== null ? state.width : '—'}</dd>
                </div>
                <div className="rounded-md border bg-muted/20 px-3 py-2">
                  <dt className="text-xs text-muted-foreground">{t('svg_view.height_label')}</dt>
                  <dd className="font-mono text-base tabular-nums" data-testid="sv-height">{state.height !== null ? state.height : '—'}</dd>
                </div>
                <div className="rounded-md border bg-muted/20 px-3 py-2 col-span-2">
                  <dt className="text-xs text-muted-foreground">{t('svg_view.viewbox_label')}</dt>
                  <dd className="font-mono text-sm tabular-nums" data-testid="sv-viewbox">{state.viewBox ?? '—'}</dd>
                </div>
              </dl>
              {tagEntries.length > 0 ? (
                <div>
                  <div className="text-xs text-muted-foreground mb-2">{t('svg_view.tag_counts_label')}</div>
                  <div className="flex flex-wrap gap-2" data-testid="sv-tag-counts">
                    {tagEntries.map(([tag, count]) => (
                      <span key={tag} className="rounded-md border bg-muted/30 px-2 py-1 text-xs font-mono">
                        {tag} × {count}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
              <div className="flex gap-3 text-xs text-muted-foreground">
                {state.byteSize !== null ? <span data-testid="sv-bytes">{t('svg_view.bytes_chip', { bytes: state.byteSize })}</span> : null}
                {state.durationMs !== null ? <span data-testid="sv-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="sv-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
