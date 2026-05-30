// cURL Converter page (code.curl_converter).
//
// Textarea + target select. Runner parses a curl command and emits the
// equivalent code in the chosen target language. Output: { url, method,
// headers, body, code }.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { codeRunner } from '@/lib/runners/code-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// Common curl target languages supported by the runner.
const TARGET_OPTIONS = ['fetch', 'axios', 'python', 'go', 'php'] as const;
type Target = (typeof TARGET_OPTIONS)[number];
const DEFAULT_TARGET: Target = 'fetch';

export interface CurlConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function CurlConverterPage({ category, tool }: CurlConverterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  code: string | null;
  url: string | null;
  method: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', code: null, url: null, method: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [curl, setCurl] = useState('');
  const [target, setTarget] = useState<Target>(DEFAULT_TARGET);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await codeRunner.run({
      toolId: 'code.curl_converter',
      toolSlug: toolFullSlug,
      inputs: { curl, target },
    });
    if (result.ok) {
      const code = typeof result.outputs.code === 'string' ? result.outputs.code : '';
      const url = typeof result.outputs.url === 'string' ? result.outputs.url : null;
      const method = typeof result.outputs.method === 'string' ? result.outputs.method : null;
      setState({ status: 'success', code, url, method, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function handleCopy() {
    if (state.code === null) return;
    try { await navigator.clipboard.writeText(state.code); toast.success(t('shell.copied')); }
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
            <Label htmlFor="curl-converter-curl">{t('curl_converter.curl_label')}</Label>
            <Textarea id="curl-converter-curl" data-testid="curl-converter-curl" rows={6} value={curl}
              onChange={(e) => setCurl(e.target.value)} placeholder={t('curl_converter.curl_placeholder')}
              className="resize-y font-mono text-xs" />
          </div>
          <div className="space-y-2 sm:w-1/2">
            <Label htmlFor="curl-converter-target">{t('curl_converter.target_label')}</Label>
            <Select value={target} onValueChange={(v) => setTarget(v as Target)}>
              <SelectTrigger id="curl-converter-target" data-testid="curl-converter-target">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TARGET_OPTIONS.map((opt) => (
                  <SelectItem key={opt} value={opt}>{t(`curl_converter.target_options.${opt}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Button data-testid="curl-converter-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="curl-converter-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.code !== null ? (
            <>
              {state.method && state.url ? (
                <div className="flex flex-wrap gap-2" data-testid="curl-converter-meta">
                  <span className="rounded-md border bg-muted/40 px-2 py-1 text-xs font-mono">{state.method}</span>
                  <span className="rounded-md border bg-muted/40 px-2 py-1 text-xs font-mono break-all">{state.url}</span>
                </div>
              ) : null}
              <pre data-testid="curl-converter-output"
                className="overflow-x-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">
                {state.code}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="curl-converter-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="curl-converter-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="curl-converter-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
