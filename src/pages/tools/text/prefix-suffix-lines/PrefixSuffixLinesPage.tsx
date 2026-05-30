// Prefix / Suffix Lines page (TOOL-text.prefix_suffix_lines — phase-5-tool-builds-p1).
//
// Textarea + 2-input grid (prefix + suffix). Runner:
//   { text, prefix='', suffix='' } → { text }
// Splits on \r?\n, wraps each line with prefix+line+suffix, joins with \n.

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
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface PrefixSuffixLinesPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function PrefixSuffixLinesPage({ category, tool }: PrefixSuffixLinesPageProps) {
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
  const [prefix, setPrefix] = useState('');
  const [suffix, setSuffix] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', output: null, errorCode: null, errorMessage: null, durationMs: null });
    const result = await textRunner.run({
      toolId: 'text.prefix_suffix_lines',
      toolSlug: toolFullSlug,
      inputs: { text, prefix, suffix },
    });
    if (result.ok) {
      const outputText = typeof result.outputs.text === 'string' ? result.outputs.text : '';
      setState({ status: 'success', output: outputText, errorCode: null, errorMessage: null, durationMs: result.durationMs });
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
            <Label htmlFor="prefix-suffix-lines-text">{t('prefix_suffix_lines.text_label')}</Label>
            <Textarea id="prefix-suffix-lines-text" data-testid="prefix-suffix-lines-text" rows={6} value={text}
              onChange={(e) => setText(e.target.value)} placeholder={t('prefix_suffix_lines.text_placeholder')}
              className="resize-y font-mono" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="prefix-suffix-lines-prefix">{t('prefix_suffix_lines.prefix_label')}</Label>
              <Input id="prefix-suffix-lines-prefix" data-testid="prefix-suffix-lines-prefix" type="text"
                value={prefix} onChange={(e) => setPrefix(e.target.value)}
                placeholder={t('prefix_suffix_lines.prefix_placeholder')} className="font-mono" />
              <p className="text-xs text-muted-foreground">{t('prefix_suffix_lines.prefix_help')}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="prefix-suffix-lines-suffix">{t('prefix_suffix_lines.suffix_label')}</Label>
              <Input id="prefix-suffix-lines-suffix" data-testid="prefix-suffix-lines-suffix" type="text"
                value={suffix} onChange={(e) => setSuffix(e.target.value)}
                placeholder={t('prefix_suffix_lines.suffix_placeholder')} className="font-mono" />
              <p className="text-xs text-muted-foreground">{t('prefix_suffix_lines.suffix_help')}</p>
            </div>
          </div>
          <div>
            <Button data-testid="prefix-suffix-lines-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="prefix-suffix-lines-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.output !== null ? (
            <>
              <pre data-testid="prefix-suffix-lines-output"
                className="whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono">
                {state.output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="prefix-suffix-lines-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="prefix-suffix-lines-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="prefix-suffix-lines-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
