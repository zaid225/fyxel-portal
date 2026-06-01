// Query String Parser page (networking.query_string_parser).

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
import { networkingRunner } from '@/lib/runners/networking-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface QueryStringParserPageProps { category: PublicCategory; tool: PublicTool; }
export default function QueryStringParserPage({ category, tool }: QueryStringParserPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  params: Record<string, unknown> | null;
  count: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', params: null, count: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [query, setQuery] = useState('?page=2&q=hello+world&tag=red&tag=blue');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await networkingRunner.run({
      toolId: 'networking.query_string_parser',
      toolSlug: toolFullSlug,
      inputs: { query },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        params: o.params && typeof o.params === 'object' ? o.params as Record<string, unknown> : null,
        count: typeof o.count === 'number' ? o.count : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function copy(v: unknown) {
    const s = typeof v === 'string' ? v : JSON.stringify(v);
    try { await navigator.clipboard.writeText(s); toast.success(t('shell.copied')); }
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
            <Label htmlFor="qsp-query">{t('query_string_parser.query_label')}</Label>
            <Input id="qsp-query" data-testid="qsp-query" type="text" value={query}
              onChange={(e) => setQuery(e.target.value)} className="font-mono" />
            <p className="text-xs text-muted-foreground">{t('query_string_parser.query_help')}</p>
          </div>
          <div>
            <Button data-testid="qsp-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="qsp-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.params ? (
            <>
              <dl className="space-y-2" data-testid="qsp-params">
                {Object.entries(state.params).map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-3 rounded-md border bg-muted/20 px-3 py-2">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <dt className="w-32 shrink-0 font-mono text-sm">{k}</dt>
                      <dd className="font-mono text-sm break-all" data-testid={`qsp-${k}`}>{Array.isArray(v) ? `[${v.map((x) => `"${x}"`).join(', ')}]` : String(v)}</dd>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => copy(v)} aria-label={`copy ${k}`} className="h-6 w-6 p-0">
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </dl>
              <div className="flex gap-3 text-xs text-muted-foreground">
                {state.count !== null ? <span data-testid="qsp-count">{t('query_string_parser.count_chip', { n: state.count })}</span> : null}
                {state.durationMs !== null ? <span data-testid="qsp-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="qsp-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
