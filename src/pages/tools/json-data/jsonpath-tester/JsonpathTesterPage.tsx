// JSONPath Tester page (json_data.jsonpath_tester).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { jsonDataRunner } from '@/lib/runners/json_data-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SAMPLE = `{
  "store": {
    "book": [
      { "title": "1984", "author": "George Orwell", "price": 8.99 },
      { "title": "Brave New World", "author": "Aldous Huxley", "price": 12.99 },
      { "title": "Fahrenheit 451", "author": "Ray Bradbury", "price": 7.99 }
    ]
  }
}`;

export interface JsonpathTesterPageProps { category: PublicCategory; tool: PublicTool; }
export default function JsonpathTesterPage({ category, tool }: JsonpathTesterPageProps) {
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
  count: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', output: null, count: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [json, setJson] = useState(SAMPLE);
  const [path, setPath] = useState('$.store.book[*].title');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await jsonDataRunner.run({
      toolId: 'json_data.jsonpath_tester',
      toolSlug: toolFullSlug,
      inputs: { json, path },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        output: typeof o.text === 'string' ? o.text : null,
        count: typeof o.count === 'number' ? o.count : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.output) return;
    try { await navigator.clipboard.writeText(state.output); toast.success(t('shell.copied')); }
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
            <Label htmlFor="jpt-json">{t('jsonpath_tester.json_label')}</Label>
            <Textarea id="jpt-json" data-testid="jpt-json" rows={10} value={json}
              onChange={(e) => setJson(e.target.value)} spellCheck={false} className="resize-y font-mono text-sm" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="jpt-path">{t('jsonpath_tester.path_label')}</Label>
            <Input id="jpt-path" data-testid="jpt-path" type="text" value={path}
              onChange={(e) => setPath(e.target.value)} className="font-mono" placeholder="$..book[*].title" />
            <p className="text-xs text-muted-foreground">{t('jsonpath_tester.path_help')}</p>
          </div>
          <div>
            <Button data-testid="jpt-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="jpt-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.output ? (
            <>
              <pre data-testid="jpt-output" className="max-h-96 overflow-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.output}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="jpt-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {state.count !== null ? <span data-testid="jpt-count">{t('jsonpath_tester.count_chip', { n: state.count })}</span> : null}
                  {state.durationMs !== null ? <span data-testid="jpt-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="jpt-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
