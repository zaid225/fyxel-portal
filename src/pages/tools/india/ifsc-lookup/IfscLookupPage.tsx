// IFSC Lookup (india.ifsc_lookup).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Copy, Play, XCircle } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { indiaRunner } from '@/lib/runners/india-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface IfscLookupPageProps { category: PublicCategory; tool: PublicTool; }
export default function IfscLookupPage({ category, tool }: IfscLookupPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; outputs: Record<string, unknown> | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', outputs: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [ifsc, setIfsc] = useState('HDFC0000001');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await indiaRunner.run({ toolId: 'india.ifsc_lookup', toolSlug: slug, inputs: { ifsc } });
    if (r.ok) setState({ status: 'success', outputs: r.outputs, ec: null, em: null, ms: r.durationMs });
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  async function copy(s: string) { try { await navigator.clipboard.writeText(s); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const o = state.outputs;
  const KEYS = ['bank', 'branch', 'address', 'city', 'district', 'state', 'centre', 'contact', 'micr', 'swift'];
  const RAILS = ['upi', 'neft', 'imps', 'rtgs'];
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label htmlFor="ifsc-input">{t('ifsc_lookup.ifsc_label')}</Label>
            <Input id="ifsc-input" data-testid="ifsc-input" type="text" value={ifsc} onChange={(e) => setIfsc(e.target.value)} className="font-mono uppercase tracking-wider" />
            <p className="text-xs text-muted-foreground">{t('ifsc_lookup.help')}</p>
          </div>
          <Button onClick={run} disabled={!ifsc || state.status === 'running'} size="lg" className="gap-2" data-testid="ifsc-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="ifsc-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && o ? (
            <>
              <div className="rounded-md border bg-muted/10 p-4">
                <div className="text-lg font-medium" data-testid="ifsc-bank">{String(o.bank ?? '—')}</div>
                <div className="text-sm text-muted-foreground" data-testid="ifsc-branch">{String(o.branch ?? '—')}</div>
                <div className="font-mono text-xs mt-1 uppercase">{String(o.ifsc ?? '')}</div>
              </div>
              <dl className="grid gap-2 sm:grid-cols-2" data-testid="ifsc-fields">
                {KEYS.map((k) => {
                  const v = o[k];
                  if (!v) return null;
                  return (
                    <div key={k} className="flex items-center justify-between gap-2 rounded-md border bg-muted/20 px-3 py-2">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <dt className="text-xs uppercase text-muted-foreground w-20 shrink-0">{k}</dt>
                        <dd className="font-mono text-xs break-all" data-testid={`ifsc-${k}`}>{String(v)}</dd>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => copy(String(v))} className="h-6 w-6 p-0" aria-label={`copy ${k}`}><Copy className="h-3 w-3" /></Button>
                    </div>
                  );
                })}
              </dl>
              <div className="flex flex-wrap gap-2" data-testid="ifsc-rails">
                {RAILS.map((rail) => (
                  <span key={rail} className={`flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-mono uppercase ${o[rail] ? 'bg-green-500/10 text-green-700 dark:text-green-400' : 'bg-muted/30 text-muted-foreground'}`}>
                    {o[rail] ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                    {rail}
                  </span>
                ))}
              </div>
              {state.ms !== null ? <span className="text-xs text-muted-foreground" data-testid="ifsc-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
            </>
          ) : <p className="text-sm text-muted-foreground" data-testid="ifsc-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
