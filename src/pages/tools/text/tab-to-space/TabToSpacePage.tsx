// Tab to Space page (TOOL-text.tab_to_space — phase-5-tool-builds-p1).
//
// Textarea + 2-mode select (tab_to_space | space_to_tab) + numeric width
// input. Runner clamps `width` to [1, 16], default 4. Output: { text }.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const MODE_OPTIONS = ['tab_to_space', 'space_to_tab'] as const;
type Mode = (typeof MODE_OPTIONS)[number];
const DEFAULT_MODE: Mode = 'tab_to_space';
const DEFAULT_WIDTH = 4;
const MIN_WIDTH = 1;
const MAX_WIDTH = 16;

export interface TabToSpacePageProps { category: PublicCategory; tool: PublicTool; }
export default function TabToSpacePage({ category, tool }: TabToSpacePageProps) {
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
  const [mode, setMode] = useState<Mode>(DEFAULT_MODE);
  const [width, setWidth] = useState<string>(String(DEFAULT_WIDTH));
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', output: null, errorCode: null, errorMessage: null, durationMs: null });
    const parsedWidth = Number(width);
    const result = await textRunner.run({
      toolId: 'text.tab_to_space',
      toolSlug: toolFullSlug,
      inputs: {
        text, mode,
        width: Number.isFinite(parsedWidth) ? parsedWidth : DEFAULT_WIDTH,
      },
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
            <Label htmlFor="tab-to-space-text">{t('tab_to_space.text_label')}</Label>
            <Textarea id="tab-to-space-text" data-testid="tab-to-space-text" rows={6} value={text}
              onChange={(e) => setText(e.target.value)} placeholder={t('tab_to_space.text_placeholder')}
              className="resize-y font-mono" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="tab-to-space-mode">{t('tab_to_space.mode_label')}</Label>
              <Select value={mode} onValueChange={(v) => setMode(v as Mode)}>
                <SelectTrigger id="tab-to-space-mode" data-testid="tab-to-space-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MODE_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`tab_to_space.mode_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="tab-to-space-width">{t('tab_to_space.width_label')}</Label>
              <Input id="tab-to-space-width" data-testid="tab-to-space-width" type="number"
                inputMode="numeric" min={MIN_WIDTH} max={MAX_WIDTH} step={1}
                value={width} onChange={(e) => setWidth(e.target.value)} />
              <p className="text-xs text-muted-foreground">
                {t('tab_to_space.width_help', { min: MIN_WIDTH, max: MAX_WIDTH })}
              </p>
            </div>
          </div>
          <div>
            <Button data-testid="tab-to-space-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="tab-to-space-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.output !== null ? (
            <>
              <pre data-testid="tab-to-space-output"
                className="whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono">
                {state.output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="tab-to-space-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="tab-to-space-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="tab-to-space-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
