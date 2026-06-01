// ULID Generator page (encoding_security.ulid_generator).
//
// count input → array of ULIDs. Single ULID exposes `ulid`; bulk exposes
// `ulids[]`.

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
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface UlidGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function UlidGeneratorPage({ category, tool }: UlidGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  ulids: readonly string[] | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', ulids: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [count, setCount] = useState('1');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.ulid_generator',
      toolSlug: toolFullSlug,
      inputs: { count: Number(count) },
    });
    if (result.ok) {
      const out = result.outputs as Record<string, unknown>;
      const single = typeof out.ulid === 'string' ? [out.ulid] : null;
      const list = Array.isArray(out.ulids) ? out.ulids.filter((x): x is string => typeof x === 'string') : null;
      setState({ status: 'success', ulids: list ?? single, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.ulids) return;
    try { await navigator.clipboard.writeText(state.ulids.join('\n')); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 sm:w-1/3">
            <Label htmlFor="ulid-count">{t('ulid_generator.count_label')}</Label>
            <Input id="ulid-count" data-testid="ulid-count" type="number" min={1} max={1000} step={1} value={count}
              onChange={(e) => setCount(e.target.value)} />
            <p className="text-xs text-muted-foreground">{t('ulid_generator.count_help')}</p>
          </div>
          <div>
            <Button data-testid="ulid-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="ulid-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.ulids ? (
            <>
              <pre data-testid="ulid-output" className="overflow-x-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-sm font-mono">{state.ulids.join('\n')}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="ulid-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  <span data-testid="ulid-count-chip">{t('ulid_generator.count_chip', { n: state.ulids.length })}</span>
                  {state.durationMs !== null ? <span data-testid="ulid-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="ulid-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
