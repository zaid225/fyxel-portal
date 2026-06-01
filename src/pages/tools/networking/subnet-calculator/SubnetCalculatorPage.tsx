// Subnet Calculator page (networking.subnet_calculator).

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

export interface SubnetCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function SubnetCalculatorPage({ category, tool }: SubnetCalculatorPageProps) {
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
  const [cidr, setCidr] = useState('192.168.1.0/24');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await networkingRunner.run({
      toolId: 'networking.subnet_calculator',
      toolSlug: toolFullSlug,
      inputs: { cidr },
    });
    if (result.ok) setState({ status: 'success', outputs: result.outputs, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    else setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
  }
  async function copy(v: unknown) {
    if (v === null || v === undefined) return;
    try { await navigator.clipboard.writeText(String(v)); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const KEYS = ['network', 'broadcast', 'netmask', 'wildcard', 'first_host', 'last_host', 'prefix', 'total_hosts'];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="sub-cidr">{t('subnet_calculator.cidr_label')}</Label>
            <Input id="sub-cidr" data-testid="sub-cidr" type="text" value={cidr}
              onChange={(e) => setCidr(e.target.value)} className="font-mono" placeholder="192.168.1.0/24" />
            <p className="text-xs text-muted-foreground">{t('subnet_calculator.cidr_help')}</p>
          </div>
          <div>
            <Button data-testid="sub-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="sub-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent>
          {state.status === 'success' && state.outputs ? (
            <dl className="grid gap-2 sm:grid-cols-2" data-testid="sub-output">
              {KEYS.map((k) => {
                const v = state.outputs![k];
                if (v === undefined) return null;
                return (
                  <div key={k} className="flex items-center justify-between gap-3 rounded-md border bg-muted/20 px-3 py-2">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <dt className="text-xs uppercase text-muted-foreground w-24 shrink-0">{k.replace(/_/g, ' ')}</dt>
                      <dd className="font-mono text-sm tabular-nums" data-testid={`sub-${k}`}>{String(v)}</dd>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => copy(v)} aria-label={`copy ${k}`} className="h-6 w-6 p-0">
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    </Button>
                  </div>
                );
              })}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="sub-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
