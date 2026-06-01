// Random Color Utility page (generators.random_color_utility).
//
// Format select (hex/rgb/hsl/all) + count + seed → swatches.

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
import { generatorsRunner } from '@/lib/runners/generators-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const FORMATS = ['hex', 'rgb', 'hsl', 'all'] as const;
type Format = (typeof FORMATS)[number];

interface ColorEntry { hex: string; rgb: string; hsl: string; }

export interface RandomColorUtilityPageProps { category: PublicCategory; tool: PublicTool; }
export default function RandomColorUtilityPage({ category, tool }: RandomColorUtilityPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  format: string | null;
  entries: readonly ColorEntry[] | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', format: null, entries: null, errorCode: null, errorMessage: null, durationMs: null };

function isColorEntry(v: unknown): v is ColorEntry {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return typeof o.hex === 'string' && typeof o.rgb === 'string' && typeof o.hsl === 'string';
}

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [format, setFormat] = useState<Format>('hex');
  const [count, setCount] = useState('6');
  const [seed, setSeed] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await generatorsRunner.run({
      toolId: 'generators.random_color_utility',
      toolSlug: toolFullSlug,
      inputs: { format, count: Number(count), seed },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      const entries = Array.isArray(o.entries) ? o.entries.filter(isColorEntry) : null;
      setState({
        status: 'success',
        format: typeof o.format === 'string' ? o.format : null,
        entries,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="rcu-format">{t('random_color_utility.format_label')}</Label>
              <Select value={format} onValueChange={(v) => setFormat(v as Format)}>
                <SelectTrigger id="rcu-format" data-testid="rcu-format"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {FORMATS.map((f) => <SelectItem key={f} value={f}>{t(`random_color_utility.format_options.${f}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="rcu-count">{t('random_color_utility.count_label')}</Label>
              <Input id="rcu-count" data-testid="rcu-count" type="number" min={1} max={50} step={1} value={count} onChange={(e) => setCount(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="rcu-seed">{t('random_color_utility.seed_label')}</Label>
              <Input id="rcu-seed" data-testid="rcu-seed" type="text" value={seed}
                onChange={(e) => setSeed(e.target.value)} className="font-mono"
                placeholder={t('random_color_utility.seed_placeholder')} />
            </div>
          </div>
          <div>
            <Button data-testid="rcu-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="rcu-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.entries && state.entries.length > 0 ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4" data-testid="rcu-swatches">
                {state.entries.map((e, i) => {
                  const displayValue = state.format === 'rgb' ? e.rgb : state.format === 'hsl' ? e.hsl : e.hex;
                  return (
                    <div key={i} className="overflow-hidden rounded-md border" data-testid={`rcu-swatch-${i}`}>
                      <div className="h-20 w-full" style={{ backgroundColor: e.hex }} />
                      <div className="bg-muted/30 px-2 py-1 text-center font-mono text-xs flex items-center justify-between gap-1">
                        <span className="truncate">{displayValue}</span>
                        <Button variant="ghost" size="sm" onClick={() => copy(displayValue)} aria-label={`copy ${displayValue}`} className="h-6 w-6 p-0">
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
              {state.durationMs !== null ? (
                <span className="text-xs text-muted-foreground" data-testid="rcu-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="rcu-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
