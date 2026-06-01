// WHOIS Lookup page (networking.whois_lookup).
//
// Uses RDAP (RFC 7480-7484) via rdap.org — auto-bootstraps to the
// authoritative registry server per TLD. Modern HTTPS-based replacement
// for classic WHOIS (which uses TCP port 43, unavailable on Workers).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Globe, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { networkingRunner } from '@/lib/runners/networking-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface PartyInfo { name?: string | null; org?: string | null; email?: string | null; handle?: string | null; }

export interface WhoisLookupPageProps { category: PublicCategory; tool: PublicTool; }
export default function WhoisLookupPage({ category, tool }: WhoisLookupPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  domain: string | null;
  handle: string | null;
  statusList: readonly string[] | null;
  events: Record<string, string> | null;
  registrant: PartyInfo | null;
  registrar: PartyInfo | null;
  nameservers: readonly string[] | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', domain: null, handle: null, statusList: null, events: null, registrant: null, registrar: null, nameservers: null, errorCode: null, errorMessage: null, durationMs: null };

function asParty(v: unknown): PartyInfo | null {
  if (!v || typeof v !== 'object') return null;
  return v as PartyInfo;
}

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [domain, setDomain] = useState('cloudflare.com');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await networkingRunner.run({
      toolId: 'networking.whois_lookup',
      toolSlug: toolFullSlug,
      inputs: { domain },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      const status = Array.isArray(o.status) ? o.status.filter((x): x is string => typeof x === 'string') : null;
      const ns = Array.isArray(o.nameservers) ? o.nameservers.filter((x): x is string => typeof x === 'string') : null;
      setState({
        status: 'success',
        domain: typeof o.domain === 'string' ? o.domain : null,
        handle: typeof o.handle === 'string' ? o.handle : null,
        statusList: status,
        events: o.events && typeof o.events === 'object' ? o.events as Record<string, string> : null,
        registrant: asParty(o.registrant),
        registrar: asParty(o.registrar),
        nameservers: ns,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function copy(s: string) {
    try { await navigator.clipboard.writeText(s); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="whois-domain">{t('whois_lookup.domain_label')}</Label>
            <Input id="whois-domain" data-testid="whois-domain" type="text" value={domain}
              onChange={(e) => setDomain(e.target.value)} className="font-mono" placeholder="example.com" />
            <p className="text-xs text-muted-foreground">{t('whois_lookup.help')}</p>
          </div>
          <div>
            <Button data-testid="whois-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="whois-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.domain ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Globe className="h-4 w-4" aria-hidden="true" />
                <span className="font-mono" data-testid="whois-result-domain">{state.domain}</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {state.statusList && state.statusList.length > 0 ? (
                <div className="flex flex-wrap gap-2" data-testid="whois-status">
                  {state.statusList.map((s, i) => (
                    <span key={i} className="rounded-md border bg-muted/40 px-2 py-0.5 text-xs font-mono">{s}</span>
                  ))}
                </div>
              ) : null}
              {state.events && Object.keys(state.events).length > 0 ? (
                <dl className="grid gap-2 sm:grid-cols-2 text-sm" data-testid="whois-events">
                  {Object.entries(state.events).map(([action, date]) => (
                    <div key={action} className="rounded-md border bg-muted/20 px-3 py-2">
                      <dt className="text-xs text-muted-foreground capitalize">{action.replace(/_/g, ' ')}</dt>
                      <dd className="font-mono">{new Date(date).toISOString().slice(0, 10)}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              {state.registrar ? (
                <div className="rounded-md border bg-muted/10 p-3 space-y-1" data-testid="whois-registrar">
                  <div className="text-xs uppercase text-muted-foreground">{t('whois_lookup.registrar_heading')}</div>
                  {state.registrar.name ? <div className="text-sm">{state.registrar.name}</div> : null}
                  {state.registrar.handle ? <div className="text-xs font-mono text-muted-foreground">IANA #{state.registrar.handle}</div> : null}
                </div>
              ) : null}
              {state.registrant ? (
                <div className="rounded-md border bg-muted/10 p-3 space-y-1" data-testid="whois-registrant">
                  <div className="text-xs uppercase text-muted-foreground">{t('whois_lookup.registrant_heading')}</div>
                  {state.registrant.name ? <div className="text-sm">{state.registrant.name}</div> : null}
                  {state.registrant.org ? <div className="text-sm text-muted-foreground">{state.registrant.org}</div> : null}
                  {state.registrant.email ? <div className="text-xs font-mono">{state.registrant.email}</div> : null}
                </div>
              ) : null}
              {state.nameservers && state.nameservers.length > 0 ? (
                <div className="space-y-1" data-testid="whois-nameservers">
                  <div className="text-xs uppercase text-muted-foreground">{t('whois_lookup.nameservers_heading')}</div>
                  <ul className="space-y-1">
                    {state.nameservers.map((ns, i) => (
                      <li key={i} className="flex items-center justify-between rounded-md border bg-muted/20 px-3 py-1">
                        <span className="font-mono text-sm">{ns}</span>
                        <Button variant="ghost" size="sm" onClick={() => copy(ns)} aria-label={`copy ${ns}`} className="h-6 w-6 p-0">
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <div className="flex gap-3 text-xs text-muted-foreground pt-2">
                {state.handle ? <span data-testid="whois-handle">{t('whois_lookup.handle_chip', { handle: state.handle })}</span> : null}
                {state.durationMs !== null ? <span data-testid="whois-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="whois-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
