// PIN Code Lookup (india.pin_code_lookup).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { indiaRunner } from '@/lib/runners/india-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Office { name: string | null; branch_type: string | null; delivery_status: string | null; district: string | null; division: string | null; region: string | null; circle: string | null; state: string | null; country: string | null; }

export interface PinCodeLookupPageProps { category: PublicCategory; tool: PublicTool; }
export default function PinCodeLookupPage({ category, tool }: PinCodeLookupPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; state: string | null; district: string | null; count: number | null; offices: readonly Office[] | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', state: null, district: null, count: null, offices: null, ec: null, em: null, ms: null };

function isOffice(v: unknown): v is Office {
  return !!v && typeof v === 'object' && 'name' in v;
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [pin, setPin] = useState('110001');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await indiaRunner.run({ toolId: 'india.pin_code_lookup', toolSlug: slug, inputs: { pin } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      const offices = Array.isArray(o.offices) ? o.offices.filter(isOffice) : null;
      setState({
        status: 'success',
        state: typeof o.state === 'string' ? o.state : null,
        district: typeof o.district === 'string' ? o.district : null,
        count: typeof o.count === 'number' ? o.count : null,
        offices,
        ec: null, em: null, ms: r.durationMs,
      });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 sm:w-1/3"><Label htmlFor="pin-input">{t('pin_code_lookup.pin_label')}</Label>
            <Input id="pin-input" data-testid="pin-input" type="text" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} className="font-mono tracking-widest" />
            <p className="text-xs text-muted-foreground">{t('pin_code_lookup.help')}</p>
          </div>
          <Button onClick={run} disabled={!pin || pin.length !== 6 || state.status === 'running'} size="lg" className="gap-2" data-testid="pin-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="pin-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.offices ? (
            <>
              <div className="rounded-md border bg-muted/10 p-4 flex flex-wrap gap-x-6 gap-y-2" data-testid="pin-summary">
                <div><div className="text-xs uppercase text-muted-foreground">{t('pin_code_lookup.state_label')}</div><div className="font-medium" data-testid="pin-state">{state.state ?? '—'}</div></div>
                <div><div className="text-xs uppercase text-muted-foreground">{t('pin_code_lookup.district_label')}</div><div className="font-medium" data-testid="pin-district">{state.district ?? '—'}</div></div>
                <div><div className="text-xs uppercase text-muted-foreground">{t('pin_code_lookup.count_label')}</div><div className="font-mono tabular-nums" data-testid="pin-count">{state.count ?? 0}</div></div>
              </div>
              <ul className="space-y-2" data-testid="pin-offices">
                {state.offices.map((o, i) => (
                  <li key={i} className="rounded-md border bg-muted/20 px-3 py-2 text-sm" data-testid={`pin-office-${i}`}>
                    <div className="font-medium">{o.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {o.branch_type} · {o.delivery_status}
                      {o.division ? ` · Division: ${o.division}` : ''}
                      {o.region ? ` · Region: ${o.region}` : ''}
                    </div>
                  </li>
                ))}
              </ul>
              {state.ms !== null ? <span className="text-xs text-muted-foreground" data-testid="pin-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
            </>
          ) : <p className="text-sm text-muted-foreground" data-testid="pin-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
