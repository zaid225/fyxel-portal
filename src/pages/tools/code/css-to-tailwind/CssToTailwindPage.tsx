// CSS to Tailwind page (code.css_to_tailwind).
//
// Maps CSS declarations to Tailwind utility classes via PIXEL_SCALE +
// canonical name maps. Runner: { css } → { classes, unmapped }.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { codeRunner } from '@/lib/runners/code-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface CssToTailwindPageProps { category: PublicCategory; tool: PublicTool; }
export default function CssToTailwindPage({ category, tool }: CssToTailwindPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  classes: string | null;
  unmapped: string[] | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', classes: null, unmapped: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [css, setCss] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await codeRunner.run({
      toolId: 'code.css_to_tailwind',
      toolSlug: toolFullSlug,
      inputs: { css },
    });
    if (result.ok) {
      const classes = typeof result.outputs.classes === 'string' ? result.outputs.classes : '';
      const unmapped = Array.isArray(result.outputs.unmapped) ? (result.outputs.unmapped as string[]) : [];
      setState({ status: 'success', classes, unmapped, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function handleCopy() {
    if (state.classes === null) return;
    try { await navigator.clipboard.writeText(state.classes); toast.success(t('shell.copied')); }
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
            <Label htmlFor="css-to-tailwind-css">{t('css_to_tailwind.css_label')}</Label>
            <Textarea id="css-to-tailwind-css" data-testid="css-to-tailwind-css" rows={8} value={css}
              onChange={(e) => setCss(e.target.value)} placeholder={t('css_to_tailwind.css_placeholder')}
              className="resize-y font-mono text-xs" />
            <p className="text-xs text-muted-foreground">{t('css_to_tailwind.help')}</p>
          </div>
          <div>
            <Button data-testid="css-to-tailwind-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="css-to-tailwind-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('css_to_tailwind.classes_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.classes !== null ? (
            <>
              <pre data-testid="css-to-tailwind-classes"
                className="overflow-x-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono">
                {state.classes || t('css_to_tailwind.no_classes')}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="css-to-tailwind-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="css-to-tailwind-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="css-to-tailwind-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
      {state.status === 'success' && state.unmapped && state.unmapped.length > 0 ? (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('css_to_tailwind.unmapped_heading')}</CardTitle></CardHeader>
          <CardContent>
            <ul data-testid="css-to-tailwind-unmapped" className="list-disc pl-5 space-y-1 text-sm font-mono">
              {state.unmapped.map((u, i) => <li key={`${u}-${i}`}>{u}</li>)}
            </ul>
            <p className="mt-3 text-xs text-muted-foreground">{t('css_to_tailwind.unmapped_help')}</p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
