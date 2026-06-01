// IP Lookup page (networking.ip_lookup).
//
// Uses RDAP via rdap.org to resolve IPv4/IPv6 → assigned netblock,
// owning organisation, country, CIDR ranges. Auto-bootstraps to
// ARIN/RIPE/APNIC/LACNIC/AFRINIC based on the address.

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
import { networkingRunner } from '@/lib/runners/networking-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface IpLookupPageProps { category: PublicCategory; tool: PublicTool; }
export default function IpLookupPage({ category, tool }: IpLookupPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  outputs: Record<string, unknown> | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', outputs: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [ip, setIp] = useState('1.1.1.1');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await networkingRunner.run({
      toolId: 'networking.ip_lookup',
      toolSlug: toolFullSlug,
      inputs: { ip },
    });
    if (result.ok) setState({ status: 'success', outputs: result.outputs, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    else setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
  }
  async function copy(s: string) {
    try { await navigator.clipboard.writeText(s); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const o = state.outputs;
  const cidrs = o && Array.isArray(o.cidrs) ? o.cidrs.filter((x): x is string => typeof x === 'string') : null;
  const statusList = o && Array.isArray(o.status) ? o.status.filter((x): x is string => typeof x === 'string') : null;
  const events = o && o.events && typeof o.events === 'object' ? o.events as Record<string, string> : null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="ipl-ip">{t('ip_lookup.ip_label')}</Label>
            <Input id="ipl-ip" data-testid="ipl-ip" type="text" value={ip}
              onChange={(e) => setIp(e.target.value)} className="font-mono" placeholder="1.1.1.1 or 2606:4700::1111" />
            <p className="text-xs text-muted-foreground">{t('ip_lookup.help')}</p>
          </div>
          <div>
            <Button data-testid="ipl-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="ipl-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && o ? (
        <Card>
          <CardHeader><CardTitle className="text-lg font-mono" data-testid="ipl-result-ip">{String(o.ip)}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <dl className="grid gap-2 sm:grid-cols-2 text-sm" data-testid="ipl-fields">
              {[
                ['name', o.name, 'name'],
                ['organization', o.organization, 'org'],
                ['country', o.country, 'country'],
                ['type', o.type, 'type'],
                ['ip_version', o.ip_version, 'ip-version'],
                ['handle', o.handle, 'handle'],
                ['start_address', o.start_address, 'start'],
                ['end_address', o.end_address, 'end'],
              ].map(([k, v, testid]) => v ? (
                <div key={testid as string} className="rounded-md border bg-muted/20 px-3 py-2">
                  <dt className="text-xs uppercase text-muted-foreground">{(k as string).replace(/_/g, ' ')}</dt>
                  <dd className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm break-all" data-testid={`ipl-${testid}`}>{String(v)}</span>
                    <Button variant="ghost" size="sm" onClick={() => copy(String(v))} aria-label={`copy ${k}`} className="h-6 w-6 p-0 shrink-0">
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    </Button>
                  </dd>
                </div>
              ) : null)}
            </dl>
            {cidrs && cidrs.length > 0 ? (
              <div className="space-y-1" data-testid="ipl-cidrs">
                <div className="text-xs uppercase text-muted-foreground">{t('ip_lookup.cidrs_heading')}</div>
                <div className="flex flex-wrap gap-2">
                  {cidrs.map((c, i) => (
                    <span key={i} className="rounded-md border bg-muted/30 px-2 py-1 font-mono text-xs">{c}</span>
                  ))}
                </div>
              </div>
            ) : null}
            {statusList && statusList.length > 0 ? (
              <div className="flex flex-wrap gap-2" data-testid="ipl-status">
                {statusList.map((s, i) => (
                  <span key={i} className="rounded-md border bg-muted/40 px-2 py-0.5 text-xs font-mono">{s}</span>
                ))}
              </div>
            ) : null}
            {events && Object.keys(events).length > 0 ? (
              <dl className="grid gap-2 sm:grid-cols-2 text-sm" data-testid="ipl-events">
                {Object.entries(events).map(([action, date]) => (
                  <div key={action} className="rounded-md border bg-muted/10 px-3 py-2">
                    <dt className="text-xs text-muted-foreground capitalize">{action.replace(/_/g, ' ')}</dt>
                    <dd className="font-mono text-xs">{new Date(date).toISOString().slice(0, 10)}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {state.durationMs !== null ? <div className="text-xs text-muted-foreground" data-testid="ipl-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</div> : null}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="ipl-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
