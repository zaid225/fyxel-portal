// AI Timezone Convert (ai.timezone_convert) — LOCAL (no AI, just Intl).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { aiRunner } from '@/lib/runners/ai-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface AiTimezoneConvertPageProps { category: PublicCategory; tool: PublicTool; }
export default function AiTimezoneConvertPage({ category, tool }: AiTimezoneConvertPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; converted: string | null; iso: string | null; offset: string | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', converted: null, iso: null, offset: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [time, setTime] = useState(new Date().toISOString().slice(0, 16));
  const [from, setFrom] = useState('UTC');
  const [to, setTo] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await aiRunner.run({ toolId: 'ai.timezone_convert', toolSlug: slug, inputs: { time, from, to } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success',
        converted: typeof o.converted === 'string' ? o.converted : null,
        iso: typeof o.iso === 'string' ? o.iso : null,
        offset: typeof o.offset === 'string' ? o.offset : null,
        ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  async function copy(s: string) { try { await navigator.clipboard.writeText(s); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label htmlFor="atc-time">{t('ai_timezone_convert.time_label')}</Label>
            <Input id="atc-time" data-testid="atc-time" type="datetime-local" value={time} onChange={(e) => setTime(e.target.value)} className="font-mono" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="atc-from">{t('ai_timezone_convert.from_label')}</Label>
              <Input id="atc-from" data-testid="atc-from" type="text" value={from} onChange={(e) => setFrom(e.target.value)} className="font-mono" />
            </div>
            <div className="space-y-2"><Label htmlFor="atc-to">{t('ai_timezone_convert.to_label')}</Label>
              <Input id="atc-to" data-testid="atc-to" type="text" value={to} onChange={(e) => setTo(e.target.value)} className="font-mono" />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{t('ai_timezone_convert.help')}</p>
          <Button onClick={run} disabled={!time || state.status === 'running'} size="lg" className="gap-2" data-testid="atc-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="atc-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.converted ? (
            <>
              <div className="rounded-md border bg-muted/30 p-4">
                <div className="text-xs uppercase text-muted-foreground">{to}</div>
                <div className="flex items-center justify-between gap-2 mt-1">
                  <span className="font-mono text-xl" data-testid="atc-converted">{state.converted}</span>
                  <Button variant="ghost" size="sm" onClick={() => copy(state.converted!)}><Copy className="h-4 w-4" /></Button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-md border bg-muted/20 px-3 py-2">
                  <div className="text-xs uppercase text-muted-foreground">{t('ai_timezone_convert.offset_label')}</div>
                  <div className="font-mono" data-testid="atc-offset">{state.offset ?? '—'}</div>
                </div>
                <div className="rounded-md border bg-muted/20 px-3 py-2">
                  <div className="text-xs uppercase text-muted-foreground">UTC</div>
                  <div className="font-mono" data-testid="atc-iso">{state.iso ?? '—'}</div>
                </div>
              </div>
            </>
          ) : <p className="text-sm text-muted-foreground" data-testid="atc-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
