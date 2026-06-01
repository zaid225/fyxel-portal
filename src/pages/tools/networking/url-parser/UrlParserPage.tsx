// URL Parser page (networking.url_parser).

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

export interface UrlParserPageProps { category: PublicCategory; tool: PublicTool; }
export default function UrlParserPage({ category, tool }: UrlParserPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  outputs: Record<string, unknown> | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', outputs: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [url, setUrl] = useState('https://user:pass@example.com:8443/path/to?x=1&y=2#frag');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await networkingRunner.run({
      toolId: 'networking.url_parser',
      toolSlug: toolFullSlug,
      inputs: { url },
    });
    if (result.ok) setState({ status: 'success', outputs: result.outputs, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    else setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
  }
  async function copy(v: unknown) {
    if (v === null || v === undefined) return;
    const s = typeof v === 'string' ? v : JSON.stringify(v);
    try { await navigator.clipboard.writeText(s); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const KEYS = ['href', 'protocol', 'username', 'password', 'host', 'hostname', 'port', 'pathname', 'search', 'hash', 'origin', 'params'];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="up-url">{t('url_parser.url_label')}</Label>
            <Input id="up-url" data-testid="up-url" type="url" value={url}
              onChange={(e) => setUrl(e.target.value)} className="font-mono" />
          </div>
          <div>
            <Button data-testid="up-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="up-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent>
          {state.status === 'success' && state.outputs ? (
            <dl className="space-y-2" data-testid="up-output">
              {KEYS.map((k) => {
                const v = state.outputs![k];
                if (v === undefined || v === '' || (typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v as object).length === 0)) return null;
                const display = typeof v === 'string' ? v : JSON.stringify(v, null, 2);
                return (
                  <div key={k} className="flex items-start justify-between gap-3 rounded-md border bg-muted/20 px-3 py-2">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <dt className="w-24 shrink-0 text-xs uppercase text-muted-foreground pt-0.5">{k}</dt>
                      <dd className="font-mono text-sm break-all whitespace-pre-wrap" data-testid={`up-${k}`}>{display}</dd>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => copy(v)} aria-label={`copy ${k}`} className="h-6 w-6 p-0 shrink-0">
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    </Button>
                  </div>
                );
              })}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="up-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
