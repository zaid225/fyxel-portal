// Flexbox Generator page (css.flexbox_generator).
//
// 5 selects (direction, wrap, justify-content, align-items, align-content)
// + gap → CSS. Preview: 5 colored child boxes inside a flex container.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { cssRunner } from '@/lib/runners/css-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DIRECTION_OPTIONS = ['row', 'row-reverse', 'column', 'column-reverse'] as const;
const WRAP_OPTIONS = ['nowrap', 'wrap', 'wrap-reverse'] as const;
const JUSTIFY_OPTIONS = ['flex-start', 'flex-end', 'center', 'space-between', 'space-around', 'space-evenly', 'start', 'end'] as const;
const ALIGN_OPTIONS = ['stretch', 'flex-start', 'flex-end', 'center', 'baseline', 'start', 'end'] as const;
const ALIGN_CONTENT_OPTIONS = ['normal', 'flex-start', 'flex-end', 'center', 'space-between', 'space-around', 'space-evenly', 'stretch', 'start', 'end'] as const;
type Dir = (typeof DIRECTION_OPTIONS)[number];
type Wrap = (typeof WRAP_OPTIONS)[number];
type Just = (typeof JUSTIFY_OPTIONS)[number];
type Align = (typeof ALIGN_OPTIONS)[number];
type AlignC = (typeof ALIGN_CONTENT_OPTIONS)[number];

export interface FlexboxGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function FlexboxGeneratorPage({ category, tool }: FlexboxGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  css: string | null;
  direction: Dir;
  wrap: Wrap;
  justify: Just;
  align: Align;
  alignContent: AlignC;
  gap: number;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', css: null,
  direction: 'row', wrap: 'nowrap', justify: 'flex-start', align: 'stretch', alignContent: 'normal', gap: 8,
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [direction, setDirection] = useState<Dir>('row');
  const [wrap, setWrap] = useState<Wrap>('nowrap');
  const [justify, setJustify] = useState<Just>('flex-start');
  const [align, setAlign] = useState<Align>('stretch');
  const [alignContent, setAlignContent] = useState<AlignC>('normal');
  const [gap, setGap] = useState('8');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running', direction, wrap, justify, align, alignContent, gap: Number(gap) });
    const result = await cssRunner.run({
      toolId: 'css.flexbox_generator',
      toolSlug: toolFullSlug,
      inputs: { direction, wrap, justify_content: justify, align_items: align, align_content: alignContent, gap: Number(gap) },
    });
    if (result.ok) {
      const css = typeof result.outputs.css === 'string' ? result.outputs.css : null;
      setState((s) => ({ ...s, status: 'success', css, errorCode: null, errorMessage: null, durationMs: result.durationMs }));
    } else {
      setState((s) => ({ ...s, status: 'error', css: null, errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs }));
    }
  }

  async function handleCopy() {
    if (state.css === null) return;
    try { await navigator.clipboard.writeText(state.css); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const previewStyle: React.CSSProperties = state.status === 'success' ? {
    display: 'flex', flexDirection: state.direction, flexWrap: state.wrap,
    justifyContent: state.justify, alignItems: state.align, alignContent: state.alignContent,
    gap: `${state.gap}px`,
  } : {};
  const childColors = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6'];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="fg-direction">{t('flexbox_generator.direction_label')}</Label>
              <Select value={direction} onValueChange={(v) => setDirection(v as Dir)}>
                <SelectTrigger id="fg-direction" data-testid="fg-direction"><SelectValue /></SelectTrigger>
                <SelectContent>{DIRECTION_OPTIONS.map((opt) => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="fg-wrap">{t('flexbox_generator.wrap_label')}</Label>
              <Select value={wrap} onValueChange={(v) => setWrap(v as Wrap)}>
                <SelectTrigger id="fg-wrap" data-testid="fg-wrap"><SelectValue /></SelectTrigger>
                <SelectContent>{WRAP_OPTIONS.map((opt) => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="fg-justify">{t('flexbox_generator.justify_label')}</Label>
              <Select value={justify} onValueChange={(v) => setJustify(v as Just)}>
                <SelectTrigger id="fg-justify" data-testid="fg-justify"><SelectValue /></SelectTrigger>
                <SelectContent>{JUSTIFY_OPTIONS.map((opt) => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="fg-align">{t('flexbox_generator.align_label')}</Label>
              <Select value={align} onValueChange={(v) => setAlign(v as Align)}>
                <SelectTrigger id="fg-align" data-testid="fg-align"><SelectValue /></SelectTrigger>
                <SelectContent>{ALIGN_OPTIONS.map((opt) => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="fg-align-content">{t('flexbox_generator.align_content_label')}</Label>
              <Select value={alignContent} onValueChange={(v) => setAlignContent(v as AlignC)}>
                <SelectTrigger id="fg-align-content" data-testid="fg-align-content"><SelectValue /></SelectTrigger>
                <SelectContent>{ALIGN_CONTENT_OPTIONS.map((opt) => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="fg-gap">{t('flexbox_generator.gap_label')}</Label>
              <Input id="fg-gap" data-testid="fg-gap" type="number" min={0} step={1} value={gap} onChange={(e) => setGap(e.target.value)} />
            </div>
          </div>
          <div>
            <Button data-testid="fg-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="fg-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.css !== null ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('flexbox_generator.preview_heading')}</CardTitle></CardHeader>
            <CardContent>
              <div data-testid="fg-preview" className="h-64 w-full rounded-md border bg-muted/20 p-4" style={previewStyle}>
                {childColors.map((c, i) => (
                  <div key={i} className="rounded-md text-white text-center font-semibold shadow-sm" style={{ background: c, padding: '12px 24px' }}>
                    {i + 1}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="fg-css" className="overflow-x-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.css}</pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="fg-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="fg-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="fg-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
