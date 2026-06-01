// SVG → JSX page (svg.svg_to_jsx).
//
// Takes SVG source + mode (component|fragment) + component name + TS toggle
// → emits JSX/TSX code with kebab→camel attrs + spread props.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { svgClientRunner } from '@/lib/runners/svg-client-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const MODES = ['component', 'fragment'] as const;
type Mode = (typeof MODES)[number];

export interface SvgToJsxPageProps { category: PublicCategory; tool: PublicTool; }
export default function SvgToJsxPage({ category, tool }: SvgToJsxPageProps) {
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
  byteSize: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', code: null, byteSize: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [svg, setSvg] = useState('');
  const [mode, setMode] = useState<Mode>('component');
  const [componentName, setComponentName] = useState('Icon');
  const [typescript, setTypescript] = useState(true);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await svgClientRunner.run({
      toolId: 'svg.svg_to_jsx',
      toolSlug: toolFullSlug,
      inputs: { svg, mode, component_name: componentName, typescript },
    });
    if (result.ok) {
      const code = typeof result.outputs.code === 'string' ? result.outputs.code : null;
      const byteSize = typeof result.outputs.byte_size === 'number' ? result.outputs.byte_size : null;
      setState({ status: 'success', code, byteSize, errorCode: null, errorMessage: null, durationMs: result.durationMs });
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
            <Label htmlFor="stj-svg">{t('svg_to_jsx.svg_label')}</Label>
            <Textarea id="stj-svg" data-testid="stj-svg" rows={10} value={svg}
              onChange={(e) => setSvg(e.target.value)} placeholder={t('svg_to_jsx.svg_placeholder')}
              spellCheck={false} className="resize-y font-mono text-sm" />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="stj-mode">{t('svg_to_jsx.mode_label')}</Label>
              <Select value={mode} onValueChange={(v) => setMode(v as Mode)}>
                <SelectTrigger id="stj-mode" data-testid="stj-mode"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {MODES.map((m) => <SelectItem key={m} value={m}>{t(`svg_to_jsx.mode_options.${m}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="stj-name">{t('svg_to_jsx.name_label')}</Label>
              <Input id="stj-name" data-testid="stj-name" type="text" value={componentName}
                onChange={(e) => setComponentName(e.target.value)} className="font-mono"
                disabled={mode === 'fragment'} />
            </div>
            <div className="flex items-end gap-2 pb-2">
              <Checkbox id="stj-ts" data-testid="stj-ts" checked={typescript}
                onCheckedChange={(v) => setTypescript(v === true)} disabled={mode === 'fragment'} />
              <Label htmlFor="stj-ts">{t('svg_to_jsx.typescript_label')}</Label>
            </div>
          </div>
          <div>
            <Button data-testid="stj-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="stj-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.code !== null ? (
            <>
              <pre data-testid="stj-code" className="max-h-96 overflow-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.code}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="stj-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {state.byteSize !== null ? <span data-testid="stj-bytes">{t('svg_to_jsx.bytes_chip', { bytes: state.byteSize })}</span> : null}
                  {state.durationMs !== null ? <span data-testid="stj-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="stj-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
