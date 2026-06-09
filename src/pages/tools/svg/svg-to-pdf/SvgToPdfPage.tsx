// SVG to PDF (svg.svg_to_pdf).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { pdfRunner } from '@/lib/runners/pdf-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SAMPLE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" width="400" height="200">
  <rect width="400" height="200" fill="#3b82f6"/>
  <text x="200" y="110" text-anchor="middle" fill="white" font-size="36" font-family="sans-serif">Hello SVG → PDF</text>
</svg>`;

export interface SvgToPdfPageProps { category: PublicCategory; tool: PublicTool; }
export default function SvgToPdfPage({ category, tool }: SvgToPdfPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; w: number | null; h: number | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, w: null, h: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [svg, setSvg] = useState(SAMPLE);
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await pdfRunner.run({ toolId: 'svg.svg_to_pdf', toolSlug: slug, inputs: { svg } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', dataUrl: typeof o.data_url === 'string' ? o.data_url : null, w: typeof o.width === 'number' ? o.width : null, h: typeof o.height === 'number' ? o.height : null, ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label htmlFor="s2pdf-svg">{t('svg_to_pdf.svg_label')}</Label>
            <Textarea id="s2pdf-svg" data-testid="s2pdf-svg" rows={10} value={svg} onChange={(e) => setSvg(e.target.value)} spellCheck={false} className="resize-y font-mono text-sm" />
            <p className="text-xs text-muted-foreground">{t('svg_to_pdf.help')}</p>
          </div>
          <Button onClick={run} disabled={!svg || state.status === 'running'} size="lg" className="gap-2" data-testid="s2pdf-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="s2pdf-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download="svg.pdf" data-testid="s2pdf-download"><Download className="h-4 w-4" />{t('svg_to_pdf.download_cta')}</a></Button>
              <div className="flex gap-3 text-xs text-muted-foreground">
                {state.w !== null ? <span data-testid="s2pdf-dims">{state.w}×{state.h}</span> : null}
                {state.ms !== null ? <span data-testid="s2pdf-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
              </div>
            </div>
          ) : <p className="text-sm text-muted-foreground" data-testid="s2pdf-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
