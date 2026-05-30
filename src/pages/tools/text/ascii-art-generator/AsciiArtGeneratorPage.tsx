// ASCII Art Generator page (TOOL-text.ascii_art_generator — phase-5-tool-builds-p1).
//
// Textarea + numeric spacing input. Runner uses a built-in 5×5 "Block" font
// (no external library — figlet would have added ~300 KB; the inline font
// is ~1 KB and covers the high-volume use case). Runner contract:
//   { text, font='block', character_spacing=1 (clamped [0,5]) }
//     → { text, width, height, font }

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEFAULT_SPACING = 1;
const MIN_SPACING = 0;
const MAX_SPACING = 5;

export interface AsciiArtGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function AsciiArtGeneratorPage({ category, tool }: AsciiArtGeneratorPageProps) {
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
  width: number | null;
  height: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', output: null, width: null, height: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [spacing, setSpacing] = useState<string>(String(DEFAULT_SPACING));
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', output: null, width: null, height: null, errorCode: null, errorMessage: null, durationMs: null });
    const parsedSpacing = Number(spacing);
    const result = await textRunner.run({
      toolId: 'text.ascii_art_generator',
      toolSlug: toolFullSlug,
      inputs: {
        text,
        character_spacing: Number.isFinite(parsedSpacing) ? parsedSpacing : DEFAULT_SPACING,
      },
    });
    if (result.ok) {
      const outputText = typeof result.outputs.text === 'string' ? result.outputs.text : '';
      const width = typeof result.outputs.width === 'number' ? result.outputs.width : null;
      const height = typeof result.outputs.height === 'number' ? result.outputs.height : null;
      setState({
        status: 'success', output: outputText, width, height,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error', output: null, width: null, height: null,
        errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs,
      });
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
            <Label htmlFor="ascii-art-generator-text">{t('ascii_art_generator.text_label')}</Label>
            <Textarea id="ascii-art-generator-text" data-testid="ascii-art-generator-text" rows={3} value={text}
              onChange={(e) => setText(e.target.value)} placeholder={t('ascii_art_generator.text_placeholder')}
              className="resize-y font-mono" />
            <p className="text-xs text-muted-foreground">{t('ascii_art_generator.text_help')}</p>
          </div>
          <div className="space-y-2 sm:w-1/2">
            <Label htmlFor="ascii-art-generator-spacing">{t('ascii_art_generator.spacing_label')}</Label>
            <Input id="ascii-art-generator-spacing" data-testid="ascii-art-generator-spacing" type="number"
              inputMode="numeric" min={MIN_SPACING} max={MAX_SPACING} step={1}
              value={spacing} onChange={(e) => setSpacing(e.target.value)} />
            <p className="text-xs text-muted-foreground">
              {t('ascii_art_generator.spacing_help', { min: MIN_SPACING, max: MAX_SPACING })}
            </p>
          </div>
          <div>
            <Button data-testid="ascii-art-generator-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="ascii-art-generator-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.output !== null ? (
            <>
              <pre data-testid="ascii-art-generator-output"
                className="overflow-x-auto rounded-md border bg-muted/30 p-3 text-xs leading-tight font-mono">
                {state.output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="ascii-art-generator-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-3">
                  {state.width !== null && state.height !== null ? (
                    <span className="text-xs text-muted-foreground" data-testid="ascii-art-generator-dimensions">
                      {t('ascii_art_generator.dimensions_chip', { width: state.width, height: state.height })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span className="text-xs text-muted-foreground" data-testid="ascii-art-generator-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="ascii-art-generator-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
