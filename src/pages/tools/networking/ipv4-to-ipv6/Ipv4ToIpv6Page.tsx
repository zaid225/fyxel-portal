// IPv4 to IPv6 page (networking.ipv4_to_ipv6).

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

export interface Ipv4ToIpv6PageProps { category: PublicCategory; tool: PublicTool; }
export default function Ipv4ToIpv6Page({ category, tool }: Ipv4ToIpv6PageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  mapped: string | null;
  mappedDecimal: string | null;
  sixToFour: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', mapped: null, mappedDecimal: null, sixToFour: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [ipv4, setIpv4] = useState('192.0.2.1');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await networkingRunner.run({
      toolId: 'networking.ipv4_to_ipv6',
      toolSlug: toolFullSlug,
      inputs: { ipv4 },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        mapped: typeof o.ipv4_mapped === 'string' ? o.ipv4_mapped : null,
        mappedDecimal: typeof o.ipv4_mapped_decimal === 'string' ? o.ipv4_mapped_decimal : null,
        sixToFour: typeof o.six_to_four_prefix === 'string' ? o.six_to_four_prefix : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function copy(v: string | null) {
    if (!v) return;
    try { await navigator.clipboard.writeText(v); toast.success(t('shell.copied')); }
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
            <Label htmlFor="ipv-ipv4">{t('ipv4_to_ipv6.ipv4_label')}</Label>
            <Input id="ipv-ipv4" data-testid="ipv-ipv4" type="text" value={ipv4}
              onChange={(e) => setIpv4(e.target.value)} className="font-mono" placeholder="192.0.2.1" />
          </div>
          <div>
            <Button data-testid="ipv-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="ipv-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {state.status === 'success' && state.mapped ? (
            <dl className="space-y-2" data-testid="ipv-output">
              {[['ipv4_to_ipv6.mapped_label', state.mapped, 'mapped'],
                ['ipv4_to_ipv6.mapped_decimal_label', state.mappedDecimal, 'mapped-decimal'],
                ['ipv4_to_ipv6.six_to_four_label', state.sixToFour, 'six-to-four']].map(([labelKey, val, testid]) => (
                <div key={testid as string} className="flex items-center justify-between gap-3 rounded-md border bg-muted/20 px-3 py-2">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <dt className="text-xs uppercase text-muted-foreground w-32 shrink-0">{t(labelKey as string)}</dt>
                    <dd className="font-mono text-sm" data-testid={`ipv-${testid}`}>{val as string}</dd>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => copy(val as string)} aria-label={`copy`} className="h-6 w-6 p-0">
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="ipv-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
