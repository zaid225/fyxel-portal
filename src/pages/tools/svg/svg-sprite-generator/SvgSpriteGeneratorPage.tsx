// SVG Sprite Generator page (svg.svg_sprite_generator).
//
// JSON `items` array (id + svg) → combined <symbol> sprite + <use>
// snippet. Items textarea is JSON-parsed at submit time.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Download, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { svgClientRunner } from '@/lib/runners/svg-client-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SAMPLE_ITEMS = JSON.stringify([
  { id: 'check', svg: '<svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7" fill="none" stroke="currentColor" stroke-width="2"/></svg>' },
  { id: 'close', svg: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M6 18L18 6" stroke="currentColor" stroke-width="2"/></svg>' },
], null, 2);

export interface SvgSpriteGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function SvgSpriteGeneratorPage({ category, tool }: SvgSpriteGeneratorPageProps) {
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
  usageSnippet: string | null;
  byteSize: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', code: null, usageSnippet: null, byteSize: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [itemsJson, setItemsJson] = useState(SAMPLE_ITEMS);
  const [spriteId, setSpriteId] = useState('icon-sprite');
  const [hidden, setHidden] = useState(true);
  const [parseError, setParseError] = useState<string | null>(null);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setParseError(null);
    let items: unknown;
    try { items = JSON.parse(itemsJson); }
    catch (e) {
      setParseError(e instanceof Error ? e.message : 'Invalid JSON');
      return;
    }
    setState({ ...INITIAL, status: 'running' });
    const result = await svgClientRunner.run({
      toolId: 'svg.svg_sprite_generator',
      toolSlug: toolFullSlug,
      inputs: { items, sprite_id: spriteId, hidden },
    });
    if (result.ok) {
      const code = typeof result.outputs.code === 'string' ? result.outputs.code : null;
      const usage = typeof result.outputs.usage_snippet === 'string' ? result.outputs.usage_snippet : null;
      const byteSize = typeof result.outputs.byte_size === 'number' ? result.outputs.byte_size : null;
      setState({ status: 'success', code, usageSnippet: usage, byteSize, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function copy(value: string | null) {
    if (!value) return;
    try { await navigator.clipboard.writeText(value); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const downloadHref = state.code ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(state.code)}` : '#';
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="ssg-items">{t('svg_sprite_generator.items_label')}</Label>
            <Textarea id="ssg-items" data-testid="ssg-items" rows={10} value={itemsJson}
              onChange={(e) => setItemsJson(e.target.value)} spellCheck={false} className="resize-y font-mono text-xs" />
            <p className="text-xs text-muted-foreground">{t('svg_sprite_generator.items_help')}</p>
            {parseError ? <p className="text-xs text-destructive" data-testid="ssg-parse-error">{parseError}</p> : null}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="ssg-sprite-id">{t('svg_sprite_generator.sprite_id_label')}</Label>
              <Input id="ssg-sprite-id" data-testid="ssg-sprite-id" type="text" value={spriteId}
                onChange={(e) => setSpriteId(e.target.value)} className="font-mono" />
            </div>
            <div className="flex items-end gap-2 pb-2">
              <Checkbox id="ssg-hidden" data-testid="ssg-hidden" checked={hidden} onCheckedChange={(v) => setHidden(v === true)} />
              <Label htmlFor="ssg-hidden">{t('svg_sprite_generator.hidden_label')}</Label>
            </div>
          </div>
          <div>
            <Button data-testid="ssg-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="ssg-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.code !== null ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="ssg-code" className="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.code}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => copy(state.code)} data-testid="ssg-copy" className="gap-2">
                    <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                  </Button>
                  <Button asChild variant="outline" size="sm" className="gap-2">
                    <a data-testid="ssg-download" href={downloadHref} download="sprite.svg">
                      <Download className="h-4 w-4" aria-hidden="true" />{t('svg_sprite_generator.download_cta')}
                    </a>
                  </Button>
                </div>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {state.byteSize !== null ? <span data-testid="ssg-bytes">{t('svg_sprite_generator.bytes_chip', { bytes: state.byteSize })}</span> : null}
                  {state.durationMs !== null ? <span data-testid="ssg-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
                </div>
              </div>
            </CardContent>
          </Card>
          {state.usageSnippet ? (
            <Card>
              <CardHeader><CardTitle className="text-lg">{t('svg_sprite_generator.usage_heading')}</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <pre data-testid="ssg-usage" className="overflow-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.usageSnippet}</pre>
                <Button variant="outline" size="sm" onClick={() => copy(state.usageSnippet)} data-testid="ssg-copy-usage" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('svg_sprite_generator.copy_usage_cta')}
                </Button>
              </CardContent>
            </Card>
          ) : null}
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="ssg-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
