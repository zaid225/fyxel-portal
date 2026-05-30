// Random Color page (color.random_color — random-data runner).
//
// Count + type select. Runner returns { count, type, colors[] }. Page
// renders a grid of click-to-copy swatches with the formatted color
// strings.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { randomDataRunner } from '@/lib/runners/random-data';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const TYPE_OPTIONS = ['hex', 'rgb', 'hsl'] as const;
type ColorType = (typeof TYPE_OPTIONS)[number];
const DEFAULT_TYPE: ColorType = 'hex';
const DEFAULT_COUNT = 5;

export interface RandomColorPageProps { category: PublicCategory; tool: PublicTool; }
export default function RandomColorPage({ category, tool }: RandomColorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  colors: string[] | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', colors: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [count, setCount] = useState<string>(String(DEFAULT_COUNT));
  const [type, setType] = useState<ColorType>(DEFAULT_TYPE);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const parsedCount = Number(count);
    const result = await randomDataRunner.run({
      toolId: 'color.random_color',
      toolSlug: toolFullSlug,
      inputs: { count: Number.isFinite(parsedCount) ? parsedCount : DEFAULT_COUNT, type },
    });
    if (result.ok) {
      const colors = Array.isArray(result.outputs.colors) ? (result.outputs.colors as string[]) : null;
      setState({ status: 'success', colors, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function copySwatch(color: string) {
    try { await navigator.clipboard.writeText(color); toast.success(t('shell.copied')); }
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
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="random-color-count">{t('random_color.count_label')}</Label>
              <Input id="random-color-count" data-testid="random-color-count" type="number"
                inputMode="numeric" min={1} max={50} step={1}
                value={count} onChange={(e) => setCount(e.target.value)} />
              <p className="text-xs text-muted-foreground">{t('random_color.count_help')}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="random-color-type">{t('random_color.type_label')}</Label>
              <Select value={type} onValueChange={(v) => setType(v as ColorType)}>
                <SelectTrigger id="random-color-type" data-testid="random-color-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TYPE_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>{t(`random_color.type_options.${opt}`)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Button data-testid="random-color-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="random-color-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.colors !== null ? (
            <>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-5" data-testid="random-color-swatches">
                {state.colors.map((c, i) => (
                  <button
                    key={`${c}-${i}`}
                    type="button"
                    onClick={() => copySwatch(c)}
                    data-testid={`random-color-swatch-${i}`}
                    className="group flex flex-col items-stretch overflow-hidden rounded-md border text-left transition-shadow hover:shadow-md"
                  >
                    <div className="h-20 w-full" style={{ backgroundColor: c }} />
                    <div className="px-2 py-1 text-[10px] font-mono break-all">{c}</div>
                  </button>
                ))}
              </div>
              {state.durationMs !== null ? (
                <span className="text-xs text-muted-foreground" data-testid="random-color-duration">
                  {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                </span>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="random-color-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
