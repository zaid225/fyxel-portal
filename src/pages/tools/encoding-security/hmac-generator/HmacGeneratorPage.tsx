// HMAC Generator page (encoding_security.hmac_generator).
//
// Web Crypto HMAC. text + secret + algorithm select → hex hash.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const ALGOS = ['SHA-256', 'SHA-1', 'SHA-384', 'SHA-512'] as const;
type Algo = (typeof ALGOS)[number];

export interface HmacGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function HmacGeneratorPage({ category, tool }: HmacGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  hash: string | null;
  algorithm: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', hash: null, algorithm: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [secret, setSecret] = useState('');
  const [algorithm, setAlgorithm] = useState<Algo>('SHA-256');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.hmac_generator',
      toolSlug: toolFullSlug,
      inputs: { text, secret, algorithm },
    });
    if (result.ok) {
      setState({
        status: 'success',
        hash: typeof result.outputs.hash === 'string' ? result.outputs.hash : null,
        algorithm: typeof result.outputs.algorithm === 'string' ? result.outputs.algorithm : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.hash) return;
    try { await navigator.clipboard.writeText(state.hash); toast.success(t('shell.copied')); }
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
            <Label htmlFor="hmac-text">{t('hmac_generator.text_label')}</Label>
            <Textarea id="hmac-text" data-testid="hmac-text" rows={6} value={text}
              onChange={(e) => setText(e.target.value)} placeholder={t('hmac_generator.text_placeholder')}
              className="resize-y font-mono text-sm" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="hmac-secret">{t('hmac_generator.secret_label')}</Label>
              <Input id="hmac-secret" data-testid="hmac-secret" type="password" value={secret}
                onChange={(e) => setSecret(e.target.value)} className="font-mono"
                autoComplete="off" />
              <p className="text-xs text-muted-foreground">{t('hmac_generator.secret_help')}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="hmac-algo">{t('hmac_generator.algorithm_label')}</Label>
              <Select value={algorithm} onValueChange={(v) => setAlgorithm(v as Algo)}>
                <SelectTrigger id="hmac-algo" data-testid="hmac-algo"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ALGOS.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Button data-testid="hmac-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="hmac-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.hash !== null ? (
            <>
              <pre data-testid="hmac-hash" className="overflow-x-auto whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.hash}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="hmac-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {state.algorithm ? <span data-testid="hmac-algo-chip">{state.algorithm}</span> : null}
                  {state.durationMs !== null ? <span data-testid="hmac-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="hmac-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
