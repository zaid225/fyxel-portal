// Lorem Picsum URL Builder page (TOOL-generators.lorem_picsum — phase-5-tool-builds-p1).
//
// Thin UI on the LIVE `generators-runner.loremPicsum` handler. Pure URL
// builder — no network calls from the runner. Page renders the resulting
// `<img>` directly using the URL so the user can preview the placeholder.
//
// Runner contract (`src/lib/runners/generators-runner.ts:loremPicsum`):
//   - All inputs optional. `width` / `height` clamped [1, 5000] (default 200).
//   - `seed: string` (optional) → reproducible image. `grayscale: boolean`,
//     `blur: number` 0..10, `random_each_load: boolean` (cache-bust).
//   - Output: `{ url, width, height, seed, grayscale, blur, markdown, html }`.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Image as ImageIcon } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { generatorsRunner } from '@/lib/runners/generators-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface LoremPicsumPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function LoremPicsumPage({ category, tool }: LoremPicsumPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <LoremPicsumBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  url: string | null;
  width: number | null;
  height: number | null;
  markdown: string | null;
  html: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  url: null,
  width: null,
  height: null,
  markdown: null,
  html: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readString(o: unknown, k: string): string | null {
  if (!o || typeof o !== 'object') return null;
  const v = (o as Record<string, unknown>)[k];
  return typeof v === 'string' ? v : null;
}

function readNumber(o: unknown, k: string): number | null {
  if (!o || typeof o !== 'object') return null;
  const v = (o as Record<string, unknown>)[k];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function LoremPicsumBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [width, setWidth] = useState(800);
  const [height, setHeight] = useState(450);
  const [seed, setSeed] = useState('');
  const [grayscale, setGrayscale] = useState(false);
  const [blur, setBlur] = useState(0);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await generatorsRunner.run({
      toolId: 'generators.lorem_picsum',
      toolSlug: toolFullSlug,
      inputs: {
        width,
        height,
        seed: seed.trim(),
        grayscale,
        blur,
      },
    });
    if (result.ok) {
      setState({
        status: 'success',
        url: readString(result.outputs, 'url'),
        width: readNumber(result.outputs, 'width'),
        height: readNumber(result.outputs, 'height'),
        markdown: readString(result.outputs, 'markdown'),
        html: readString(result.outputs, 'html'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        url: null,
        width: null,
        height: null,
        markdown: null,
        html: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy(value: string | null) {
    if (value === null) return;
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  const isRunning = state.status === 'running';
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : t('shell.error_unknown');
  const showOutput = state.status === 'success' && state.url !== null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
            <div className="space-y-2">
              <Label htmlFor="picsum-width">{t('lorem_picsum.width_label')}</Label>
              <Input
                id="picsum-width"
                data-testid="picsum-width"
                type="number"
                min={1}
                max={5000}
                value={width}
                onChange={(e) => setWidth(Number(e.target.value) || 200)}
                className="font-mono"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="picsum-height">{t('lorem_picsum.height_label')}</Label>
              <Input
                id="picsum-height"
                data-testid="picsum-height"
                type="number"
                min={1}
                max={5000}
                value={height}
                onChange={(e) => setHeight(Number(e.target.value) || 200)}
                className="font-mono"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="picsum-seed">{t('lorem_picsum.seed_label')}</Label>
              <Input
                id="picsum-seed"
                data-testid="picsum-seed"
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
                placeholder="optional"
                className="font-mono"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="picsum-blur">{t('lorem_picsum.blur_label')}</Label>
              <Input
                id="picsum-blur"
                data-testid="picsum-blur"
                type="number"
                min={0}
                max={10}
                value={blur}
                onChange={(e) => setBlur(Number(e.target.value) || 0)}
                className="font-mono"
              />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Checkbox
              id="picsum-grayscale"
              data-testid="picsum-grayscale"
              checked={grayscale}
              onCheckedChange={(v) => setGrayscale(v === true)}
            />
            <Label htmlFor="picsum-grayscale" className="cursor-pointer">
              {t('lorem_picsum.grayscale_label')}
            </Label>
          </div>
          <p className="text-xs text-muted-foreground">{t('lorem_picsum.help')}</p>
          <div>
            <Button
              data-testid="picsum-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <ImageIcon className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('lorem_picsum.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="picsum-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? (
            <AlertDescription className="break-words font-mono text-xs">
              {state.errorMessage}
            </AlertDescription>
          ) : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {showOutput && state.url !== null ? (
            <>
              <div className="flex justify-center rounded-md border bg-muted/20 p-4">
                <img
                  data-testid="picsum-preview"
                  src={state.url}
                  alt={t('lorem_picsum.preview_aria', {
                    width: state.width ?? 0,
                    height: state.height ?? 0,
                  })}
                  className="max-h-[24rem] max-w-full object-contain rounded"
                />
              </div>
              <div className="space-y-2">
                {(
                  [
                    ['url', state.url, 'lorem_picsum.url_label'],
                    ['markdown', state.markdown, 'lorem_picsum.markdown_label'],
                    ['html', state.html, 'lorem_picsum.html_label'],
                  ] as const
                ).map(([key, value, labelKey]) =>
                  value ? (
                    <div
                      key={key}
                      className="flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2"
                      data-testid={`picsum-row-${key}`}
                    >
                      <span className="text-xs uppercase tracking-wide text-muted-foreground w-20 shrink-0">
                        {t(labelKey)}
                      </span>
                      <code className="flex-1 break-all font-mono text-xs">{value}</code>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="gap-1.5"
                        onClick={() => handleCopy(value)}
                        data-testid={`picsum-copy-${key}`}
                        aria-label={`Copy ${key}`}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : null,
                )}
              </div>
              {state.durationMs !== null ? (
                <p className="text-xs text-muted-foreground text-right" data-testid="picsum-duration">
                  {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                </p>
              ) : null}
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="picsum-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
