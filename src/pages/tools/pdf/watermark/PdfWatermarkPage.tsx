// PDF Watermark (pdf.watermark).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { PdfInput } from '@/components/tools/PdfInput';
import { pdfRunner } from '@/lib/runners/pdf-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface PdfWatermarkPageProps { category: PublicCategory; tool: PublicTool; }
export default function PdfWatermarkPage({ category, tool }: PdfWatermarkPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [pdf, setPdf] = useState('');
  const [text, setText] = useState('CONFIDENTIAL');
  const [opacity, setOpacity] = useState('0.3');
  const [fontSize, setFontSize] = useState('48');
  const [rotation, setRotation] = useState('45');
  const [state, setState] = useState<S>(I);
  async function run() {
    if (!pdf) return;
    setState({ ...I, status: 'running' });
    const r = await pdfRunner.run({ toolId: 'pdf.watermark', toolSlug: slug, inputs: { pdf, text, opacity: Number(opacity), font_size: Number(fontSize), rotation: Number(rotation) } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', dataUrl: typeof o.data_url === 'string' ? o.data_url : null, ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <PdfInput value={pdf} onChange={setPdf} testidPrefix="pwm-pdf" label={t('pdf_watermark.pdf_label')} />
          <div className="space-y-2"><Label htmlFor="pwm-text">{t('pdf_watermark.text_label')}</Label>
            <Input id="pwm-text" data-testid="pwm-text" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2"><Label htmlFor="pwm-opacity">{t('pdf_watermark.opacity_label')}</Label><Input id="pwm-opacity" data-testid="pwm-opacity" type="number" min={0} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="pwm-size">{t('pdf_watermark.size_label')}</Label><Input id="pwm-size" data-testid="pwm-size" type="number" min={8} value={fontSize} onChange={(e) => setFontSize(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="pwm-rotation">{t('pdf_watermark.rotation_label')}</Label><Input id="pwm-rotation" data-testid="pwm-rotation" type="number" value={rotation} onChange={(e) => setRotation(e.target.value)} /></div>
          </div>
          <Button onClick={run} disabled={!pdf || state.status === 'running'} size="lg" className="gap-2" data-testid="pwm-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="pwm-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download="watermarked.pdf" data-testid="pwm-download"><Download className="h-4 w-4" />{t('pdf_watermark.download_cta')}</a></Button>
              {state.ms !== null ? <span className="text-xs text-muted-foreground" data-testid="pwm-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
            </div>
          ) : <p className="text-sm text-muted-foreground" data-testid="pwm-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
