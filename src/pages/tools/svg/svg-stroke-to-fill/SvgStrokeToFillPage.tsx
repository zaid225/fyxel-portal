// SVG Stroke to Fill (svg.svg_stroke_to_fill).
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { svgClientRunner } from '@/lib/runners/svg-client-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEFAULT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <path d="M12 2L2 7l10 5 10-5-10-5z"/>
  <path d="M2 17l10 5 10-5"/>
  <path d="M2 12l10 5 10-5"/>
</svg>`;

export interface SvgStrokeToFillPageProps { category: PublicCategory; tool: PublicTool; }
export default function SvgStrokeToFillPage({ category, tool }: SvgStrokeToFillPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [svg, setSvg] = useState(DEFAULT_SVG);
  const [out, setOut] = useState('');
  const [changed, setChanged] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  // DOMPurify-sanitized copies for preview rendering. The user's raw SVG
  // might contain <script> or onload attrs; we strip those before
  // injecting via dangerouslySetInnerHTML.
  const [safeBefore, setSafeBefore] = useState('');
  const [safeAfter, setSafeAfter] = useState('');
  useEffect(() => {
    let cancelled = false;
    void import('dompurify').then((mod) => {
      if (cancelled) return;
      const DOMPurify = mod.default;
      setSafeBefore(DOMPurify.sanitize(svg, { USE_PROFILES: { svg: true, svgFilters: true } }));
      setSafeAfter(DOMPurify.sanitize(out, { USE_PROFILES: { svg: true, svgFilters: true } }));
    });
    return () => { cancelled = true; };
  }, [svg, out]);
  async function run() {
    setErr(null);
    const r = await svgClientRunner.run({ toolId: 'svg.svg_stroke_to_fill', toolSlug: slug, inputs: { svg } });
    if (r.ok) { const o = r.outputs as Record<string, unknown>; setOut(String(o.svg ?? '')); setChanged(Number(o.changed_count) || 0); }
    else { setOut(''); setErr(r.errorMessage); }
  }
  async function copy() { try { await navigator.clipboard.writeText(out); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Label htmlFor="ssf-svg">{t('svg_stroke_to_fill.svg_label')}</Label>
          <Textarea id="ssf-svg" data-testid="ssf-svg" rows={10} value={svg} onChange={(e) => setSvg(e.target.value)} className="font-mono text-xs" />
          <Button onClick={run} disabled={!svg.trim()} size="lg" className="gap-2" data-testid="ssf-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {err ? <Alert variant="destructive"><AlertTitle>{t('shell.error_validation')}</AlertTitle><AlertDescription>{err}</AlertDescription></Alert> : null}
      {out ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground" data-testid="ssf-stats">{t('svg_stroke_to_fill.changed_chip', { n: changed })}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border bg-card p-4 flex items-center justify-center" style={{ minHeight: 120 }} dangerouslySetInnerHTML={{ __html: safeBefore }} data-testid="ssf-before" />
              <div className="rounded-md border bg-card p-4 flex items-center justify-center" style={{ minHeight: 120 }} dangerouslySetInnerHTML={{ __html: safeAfter }} data-testid="ssf-after" />
            </div>
            <pre className="max-h-96 overflow-auto rounded-md border bg-muted/20 p-3 font-mono text-xs" data-testid="ssf-out">{out}</pre>
            <Button variant="outline" size="sm" onClick={copy} className="gap-2"><Copy className="h-4 w-4" />{t('shell.copy_output')}</Button>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
