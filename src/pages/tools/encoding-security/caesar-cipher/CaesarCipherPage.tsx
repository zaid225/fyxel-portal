// Caesar Cipher page (encoding_security.caesar_cipher).
//
// Textarea + shift number + encode/decode mode. Runner shifts alphabetic
// chars; in decode mode it negates the shift. Non-alpha chars pass
// through. Runner: { text, shift=3, mode='encode'|'decode' } → { text }.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const MODE_OPTIONS = ['encode', 'decode'] as const;
type Mode = (typeof MODE_OPTIONS)[number];
const DEFAULT_MODE: Mode = 'encode';
const DEFAULT_SHIFT = 3;

export interface CaesarCipherPageProps { category: PublicCategory; tool: PublicTool; }
export default function CaesarCipherPage({ category, tool }: CaesarCipherPageProps) {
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
  const [mode, setMode] = useState<Mode>(DEFAULT_MODE);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', output: null, errorCode: null, errorMessage: null, durationMs: null });
    const parsedShift = Number(shift);
    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.caesar_cipher',
      toolSlug: toolFullSlug,
      inputs: { text, shift: Number.isFinite(parsedShift) ? parsedShift : DEFAULT_SHIFT, mode },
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
            <Label htmlFor="caesar-cipher-text">{t('caesar_cipher.text_label')}</Label>
            <Textarea id="caesar-cipher-text" data-testid="caesar-cipher-text" rows={5} value={text}
              onChange={(e) => setText(e.target.value)} placeholder={t('caesar_cipher.text_placeholder')}
              className="resize-y font-mono text-xs" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="caesar-cipher-mode">{t('caesar_cipher.mode_label')}</Label>
              <Select value={mode} onValueChange={(v) => setMode(v as Mode)}>
                <SelectTrigger id="caesar-cipher-mode" data-testid="caesar-cipher-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MODE_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>{t(`caesar_cipher.mode_options.${opt}`)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="caesar-cipher-shift">{t('caesar_cipher.shift_label')}</Label>
              <Input id="caesar-cipher-shift" data-testid="caesar-cipher-shift" type="number"
                inputMode="numeric" step={1}
                value={shift} onChange={(e) => setShift(e.target.value)} />
              <p className="text-xs text-muted-foreground">{t('caesar_cipher.shift_help')}</p>
            </div>
          </div>
          <div>
            <Button data-testid="caesar-cipher-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="caesar-cipher-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.output !== null ? (
            <>
              <pre data-testid="caesar-cipher-output"
                className="whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono">
                {state.output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="caesar-cipher-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="caesar-cipher-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="caesar-cipher-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
