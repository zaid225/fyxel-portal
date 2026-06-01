// URL Extractor page (networking.url_extractor).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { networkingRunner } from '@/lib/runners/networking-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface UrlExtractorPageProps { category: PublicCategory; tool: PublicTool; }
export default function UrlExtractorPage({ category, tool }: UrlExtractorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  urls: readonly string[] | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', urls: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('Check out https://nexvert.dev or http://example.com/api?q=1. Also www.test.com and mailto:user@x.com');
  const [unique, setUnique] = useState(true);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await networkingRunner.run({
      toolId: 'networking.url_extractor',
      toolSlug: toolFullSlug,
      inputs: { text, unique },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      const list = Array.isArray(o.urls) ? o.urls.filter((x): x is string => typeof x === 'string') : null;
      setState({ status: 'success', urls: list, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function copyAll() {
    if (!state.urls) return;
    try { await navigator.clipboard.writeText(state.urls.join('\n')); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  async function copyOne(s: string) {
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
            <Label htmlFor="ue-text">{t('url_extractor.text_label')}</Label>
            <Textarea id="ue-text" data-testid="ue-text" rows={8} value={text}
              onChange={(e) => setText(e.target.value)} className="resize-y font-mono text-sm" />
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="ue-unique" data-testid="ue-unique" checked={unique} onCheckedChange={(v) => setUnique(v === true)} />
            <Label htmlFor="ue-unique">{t('url_extractor.unique_label')}</Label>
          </div>
          <div>
            <Button data-testid="ue-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="ue-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.urls ? (
            <>
              <ul data-testid="ue-urls" className="space-y-1">
                {state.urls.map((u, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 rounded-md border bg-muted/20 px-3 py-2">
                    <span className="truncate font-mono text-sm">{u}</span>
                    <Button variant="ghost" size="sm" onClick={() => copyOne(u)} aria-label={`copy ${u}`} className="h-6 w-6 p-0">
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={copyAll} data-testid="ue-copy-all" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('url_extractor.copy_all_cta')}
                </Button>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  <span data-testid="ue-count">{t('url_extractor.count_chip', { n: state.urls.length })}</span>
                  {state.durationMs !== null ? <span data-testid="ue-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="ue-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
