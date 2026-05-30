// ROT13 Cipher page (encoding_security.rot13_cipher).
//
// Textarea + numeric shift (default 13 for canonical ROT13). Runner shifts
// alphabetic chars by N (mod 26); non-alphabetic chars pass through.
// ROT13 is self-inverse — running twice returns the original. Runner:
// { text, shift=13 } → { text }.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEFAULT_SHIFT = 13;

export interface Rot13CipherPageProps { category: PublicCategory; tool: PublicTool; }
export default function Rot13CipherPage({ category, tool }: Rot13CipherPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  output: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', output: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [shift, setShift] = useState<string>(String(DEFAULT_SHIFT));
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', output: null, errorCode: null, errorMessage: null, durationMs: null });
    const parsedShift = Number(shift);
    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.rot13_cipher',
      toolSlug: toolFullSlug,
      inputs: { text, shift: Number.isFinite(parsedShift) ? parsedShift : DEFAULT_SHIFT },
    });
    if (result.ok) {
      const out = typeof result.outputs.text === 'string' ? result.outputs.text : '';
      setState({ status: 'success', output: out, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ status: 'error', output: null, errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function handleCopy() {
    if (state.output === null) return;
    try { await navigator.clipboard.writeText(state.output); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation')
    : state.errorCode === 'NOT_IMPLEMENTED' ? t('shell.error_not_implemented') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="rot13-cipher-text">{t('rot13_cipher.text_label')}</Label>
            <Textarea id="rot13-cipher-text" data-testid="rot13-cipher-text" rows={5} value={text}
              onChange={(e) => setText(e.target.value)} placeholder={t('rot13_cipher.text_placeholder')}
              className="resize-y font-mono text-xs" />
          </div>
          <div className="space-y-2 sm:w-1/2">
            <Label htmlFor="rot13-cipher-shift">{t('rot13_cipher.shift_label')}</Label>
            <Input id="rot13-cipher-shift" data-testid="rot13-cipher-shift" type="number"
              inputMode="numeric" step={1}
              value={shift} onChange={(e) => setShift(e.target.value)} />
            <p className="text-xs text-muted-foreground">{t('rot13_cipher.shift_help')}</p>
          </div>
          <div>
            <Button data-testid="rot13-cipher-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="rot13-cipher-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.output !== null ? (
            <>
              <pre data-testid="rot13-cipher-output"
                className="whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono">
                {state.output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="rot13-cipher-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="rot13-cipher-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="rot13-cipher-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
