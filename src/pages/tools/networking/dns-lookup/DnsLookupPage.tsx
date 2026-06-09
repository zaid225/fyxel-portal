// DNS Lookup page (networking.dns_lookup).
//
// Resolves DNS records via Cloudflare's 1.1.1.1 DNS-over-HTTPS endpoint.
// Works on Cloudflare Pages / Workers (fetch-only — no UDP socket).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { networkingRunner } from '@/lib/runners/networking-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DNS_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SOA', 'CAA', 'SRV'] as const;
type DnsType = (typeof DNS_TYPES)[number];

interface DnsAnswer { name: string; type: string; ttl: number; data: string; }

export interface DnsLookupPageProps { category: PublicCategory; tool: PublicTool; }
export default function DnsLookupPage({ category, tool }: DnsLookupPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  query: string | null;
  queryType: string | null;
  answers: readonly DnsAnswer[] | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', query: null, queryType: null, answers: null, errorCode: null, errorMessage: null, durationMs: null };

function isAnswer(v: unknown): v is DnsAnswer {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return typeof o.name === 'string' && typeof o.type === 'string' && typeof o.ttl === 'number' && typeof o.data === 'string';
}

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [name, setName] = useState('cloudflare.com');
  const [type, setType] = useState<DnsType>('A');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await networkingRunner.run({
      toolId: 'networking.dns_lookup',
      toolSlug: toolFullSlug,
      inputs: { name, type },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      const list = Array.isArray(o.answers) ? o.answers.filter(isAnswer) : null;
      setState({
        status: 'success',
        query: typeof o.query === 'string' ? o.query : null,
        queryType: typeof o.query_type === 'string' ? o.query_type : null,
        answers: list,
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
          <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
            <div className="space-y-2">
              <Label htmlFor="dns-name">{t('dns_lookup.name_label')}</Label>
              <Input id="dns-name" data-testid="dns-name" type="text" value={name}
                onChange={(e) => setName(e.target.value)} className="font-mono" placeholder="example.com" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dns-type">{t('dns_lookup.type_label')}</Label>
              <Select value={type} onValueChange={(v) => setType(v as DnsType)}>
                <SelectTrigger id="dns-type" data-testid="dns-type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {DNS_TYPES.map((tt) => <SelectItem key={tt} value={tt}>{tt}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{t('dns_lookup.help')}</p>
          <div>
            <Button data-testid="dns-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="dns-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.answers !== null ? (
            state.answers.length === 0 ? (
              <p className="text-sm text-muted-foreground" data-testid="dns-empty">
                {t('dns_lookup.empty', { type: state.queryType, name: state.query })}
              </p>
            ) : (
              <>
                <table className="w-full text-sm" data-testid="dns-table">
                  <thead>
                    <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                      <th className="px-2 py-1">{t('dns_lookup.col_type')}</th>
                      <th className="px-2 py-1">{t('dns_lookup.col_name')}</th>
                      <th className="px-2 py-1 text-right">{t('dns_lookup.col_ttl')}</th>
                      <th className="px-2 py-1">{t('dns_lookup.col_data')}</th>
                      <th className="px-2 py-1"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.answers.map((a, i) => (
                      <tr key={i} className="border-b last:border-0">
                        <td className="px-2 py-1 font-mono text-xs">{a.type}</td>
                        <td className="px-2 py-1 font-mono text-xs break-all">{a.name}</td>
                        <td className="px-2 py-1 font-mono text-xs tabular-nums text-right">{a.ttl}</td>
                        <td className="px-2 py-1 font-mono text-xs break-all" data-testid={`dns-answer-${i}-data`}>{a.data}</td>
                        <td className="px-2 py-1 text-right">
                          <Button variant="ghost" size="sm" onClick={() => copy(a.data)} aria-label={`copy ${a.data}`} className="h-6 w-6 p-0">
                            <Copy className="h-3 w-3" aria-hidden="true" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  <span data-testid="dns-count">{t('dns_lookup.count_chip', { n: state.answers.length })}</span>
                  {state.durationMs !== null ? <span data-testid="dns-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
                </div>
              </>
            )
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="dns-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
