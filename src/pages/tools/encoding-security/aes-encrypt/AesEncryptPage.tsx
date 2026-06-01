// AES Encrypt page (encoding_security.aes_encrypt).
//
// text + password → base64 envelope (salt|iv|ciphertext+tag).
// AES-GCM-256 / PBKDF2-SHA256 100k iterations via Web Crypto.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Lock } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface AesEncryptPageProps { category: PublicCategory; tool: PublicTool; }
export default function AesEncryptPage({ category, tool }: AesEncryptPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  ciphertext: string | null;
  algorithm: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', ciphertext: null, algorithm: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [key, setKey] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.aes_encrypt',
      toolSlug: toolFullSlug,
      inputs: { text, key },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        ciphertext: typeof o.ciphertext === 'string' ? o.ciphertext : null,
        algorithm: typeof o.algorithm === 'string' ? o.algorithm : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.ciphertext) return;
    try { await navigator.clipboard.writeText(state.ciphertext); toast.success(t('shell.copied')); }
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
            <Label htmlFor="aes-enc-text">{t('aes_encrypt.text_label')}</Label>
            <Textarea id="aes-enc-text" data-testid="aes-enc-text" rows={6} value={text}
              onChange={(e) => setText(e.target.value)} placeholder={t('aes_encrypt.text_placeholder')}
              className="resize-y font-mono text-sm" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="aes-enc-key">{t('aes_encrypt.key_label')}</Label>
            <Input id="aes-enc-key" data-testid="aes-enc-key" type="password" value={key}
              onChange={(e) => setKey(e.target.value)} className="font-mono"
              autoComplete="new-password" />
            <p className="text-xs text-muted-foreground">{t('aes_encrypt.key_help')}</p>
          </div>
          <div>
            <Button data-testid="aes-enc-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Lock className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('aes_encrypt.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="aes-enc-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.ciphertext !== null ? (
            <>
              <pre data-testid="aes-enc-output" className="overflow-x-auto whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.ciphertext}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="aes-enc-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {state.algorithm ? <span data-testid="aes-enc-algo">{state.algorithm}</span> : null}
                  {state.durationMs !== null ? <span data-testid="aes-enc-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="aes-enc-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
