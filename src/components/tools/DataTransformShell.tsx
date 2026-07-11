// DataTransformShell — shared shell for "text → text" format-transform tools.
// Used by file_conversion data tools (json_to_md, csv_to_xml, html_to_pug, etc.).
import { useCallback, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import type { RunnerModule } from '@/lib/runners/types';
import { recordToolRun } from '@/lib/sharing/share-snapshot';
import { useToolRestore } from '@/hooks/useToolRestore';
import { ToolInputFooter } from './ToolInputFooter';

export interface DataTransformShellProps {
  toolId: string;
  toolFullSlug: string;
  runner: RunnerModule;
  inputKey: string;
  outputKey: string;
  defaultValue: string;
  i18nNamespace: string;
  testidPrefix: string;
  inputLanguage?: 'plain' | 'code';
  outputLanguage?: 'plain' | 'code';
  knobs?: ReactNode;
  extraInputs?: Record<string, unknown>;
  inputRows?: number;
  outputRows?: number;
  /** Optional advisory char cap surfaced by the input footer's counter (no
   *  hard client-side block — these are deterministic format transforms, not
   *  AI calls, so there's no cost reason to reject a long input up front). */
  maxChars?: number;
}

export function DataTransformShell({
  toolId, toolFullSlug, runner, inputKey, outputKey,
  defaultValue, i18nNamespace, testidPrefix,
  inputLanguage = 'code', knobs, extraInputs, inputRows = 10, maxChars,
}: DataTransformShellProps) {
  const { t } = useTranslation('tools');
  const [input, setInput] = useState(defaultValue);
  const [output, setOutput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  // History "Restore": the recorded snapshot keys the text under this
  // shell's own `inputKey` — read it back. setInput is a stable setter.
  useToolRestore(
    toolFullSlug,
    useCallback((snapshot: Record<string, unknown>) => {
      const v = snapshot[inputKey];
      if (typeof v === 'string') setInput(v);
    }, [inputKey]),
  );

  async function run() {
    setRunning(true);
    setError(null);
    setErrorCode(null);
    try {
      const inputs: Record<string, unknown> = { [inputKey]: input };
      if (extraInputs) Object.assign(inputs, extraInputs);
      const r = await runner.run({ toolId, toolSlug: toolFullSlug, inputs });
      if (r.ok) {
        const o = r.outputs as Record<string, unknown>;
        const resolved = String(o[outputKey] ?? o.output ?? '');
        setOutput(resolved);
        // Capture the run so "Share this tool" mints a non-blank share.
        // Textual transforms are the natural fit — both sides are plain text.
        recordToolRun(toolFullSlug, {
          inputSnapshot: inputs,
          outputSnapshot: { [outputKey]: resolved },
        });
      } else {
        setOutput('');
        setError(r.errorMessage);
        setErrorCode(r.errorCode);
      }
    } finally {
      setRunning(false);
    }
  }

  async function copy() {
    try { await navigator.clipboard.writeText(output); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`${testidPrefix}-input`}>{t(`${i18nNamespace}.input_label`)}</Label>
            <Textarea
              id={`${testidPrefix}-input`}
              data-testid={`${testidPrefix}-input`}
              rows={inputRows}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className={inputLanguage === 'code' ? 'resize-y font-mono text-sm' : 'resize-y'}
              spellCheck={false}
            />
            <ToolInputFooter value={input} max={maxChars} testidPrefix={testidPrefix} />
          </div>
          {knobs}
          <Button onClick={run} disabled={!input.trim() || running} size="lg" className="gap-2" data-testid={`${testidPrefix}-run`}>
            <Play className="h-4 w-4" />{running ? t('shell.running_cta') : t('shell.run_cta')}
          </Button>
        </CardContent>
      </Card>
      {error ? (
        <Alert variant="destructive" data-testid={`${testidPrefix}-error`}>
          <AlertTitle>
            {t(errorCode ?? 'UNKNOWN', { ns: 'errors', defaultValue: t('shell.error_validation') })}
          </AlertTitle>
          <AlertDescription className="break-words font-mono text-xs">{error}</AlertDescription>
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {output ? (
            <>
              <pre className="max-h-96 overflow-auto rounded-md border bg-muted/20 p-3 font-mono text-sm" data-testid={`${testidPrefix}-output`}>{output}</pre>
              <Button variant="outline" size="sm" onClick={copy} className="gap-2">
                <Copy className="h-4 w-4" />{t('shell.copy_output')}
              </Button>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid={`${testidPrefix}-placeholder`}>{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
