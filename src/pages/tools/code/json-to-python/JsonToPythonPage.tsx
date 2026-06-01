// JSON to Python (TypedDict) page (code.json_to_python).
//
// Thin UI over `json-to-code.jsonToPython`. Emits `class X(TypedDict)`
// blocks from a JSON sample with proper imports (Optional, List, Any).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, FileCode, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { jsonToCodeRunner } from '@/lib/runners/json-to-code';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface JsonToPythonPageProps { category: PublicCategory; tool: PublicTool; }
export default function JsonToPythonPage({ category, tool }: JsonToPythonPageProps) {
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
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', code: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [json, setJson] = useState('');
  const [rootName, setRootName] = useState('Root');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await jsonToCodeRunner.run({
      toolId: 'code.json_to_python',
      toolSlug: toolFullSlug,
      inputs: { json, root_name: rootName.trim() || 'Root' },
    });
    if (result.ok) {
      setState({
        status: 'success',
        code: typeof result.outputs.code === 'string' ? result.outputs.code : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.code) return;
    try { await navigator.clipboard.writeText(state.code); toast.success(t('shell.copied')); }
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
            <Label htmlFor="jtp-json">{t('json_to_python.json_label')}</Label>
            <Textarea id="jtp-json" data-testid="jtp-json" rows={10} value={json}
              onChange={(e) => setJson(e.target.value)} placeholder={t('json_to_python.json_placeholder')}
              spellCheck={false} className="resize-y font-mono text-sm" />
          </div>
          <div className="space-y-2 sm:w-1/2">
            <Label htmlFor="jtp-root-name">{t('json_to_python.root_name_label')}</Label>
            <Input id="jtp-root-name" data-testid="jtp-root-name" type="text" value={rootName}
              onChange={(e) => setRootName(e.target.value)} className="font-mono" />
            <p className="text-xs text-muted-foreground">{t('json_to_python.root_name_help')}</p>
          </div>
          <div>
            <Button data-testid="jtp-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('json_to_python.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="jtp-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <FileCode className="h-4 w-4" aria-hidden="true" />{t('shell.output_heading')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.code !== null ? (
            <>
              <pre data-testid="jtp-output" className="max-h-96 overflow-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.code}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="jtp-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid="jtp-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="jtp-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
