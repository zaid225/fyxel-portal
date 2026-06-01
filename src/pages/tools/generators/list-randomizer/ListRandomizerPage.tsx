// List Randomizer page (TOOL-generators.list_randomizer — phase-5-tool-builds-p1).
//
// Thin UI on the LIVE `generators-runner.listRandomizer` handler. Pastes a
// list (one item per line) and emits a Fisher-Yates shuffled order; supports
// optional reproducible seed (mulberry32 PRNG) for deterministic shuffles.
//
// Runner contract (`src/lib/runners/generators-runner.ts:listRandomizer`):
//   - Required `items: string | string[]`. Empty → VALIDATION_FAILED.
//   - `keep_empty: boolean` default false (drops blank lines from input).
//   - `seed: string` optional — when set, the shuffle is reproducible.
//   - Output: `{ count, items: string[], text, unchanged_positions, seeded }`.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Shuffle } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { generatorsRunner } from '@/lib/runners/generators-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface ListRandomizerPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function ListRandomizerPage({ category, tool }: ListRandomizerPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <ListRandomizerBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  text: string | null;
  count: number | null;
  unchangedPositions: number | null;
  seeded: boolean | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  text: null,
  count: null,
  unchangedPositions: null,
  seeded: null,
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

function readBool(o: unknown, k: string): boolean | null {
  if (!o || typeof o !== 'object') return null;
  const v = (o as Record<string, unknown>)[k];
  return typeof v === 'boolean' ? v : null;
}

function ListRandomizerBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [items, setItems] = useState('');
  const [seed, setSeed] = useState('');
  const [keepEmpty, setKeepEmpty] = useState(false);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const inputs: Record<string, unknown> = { items, keep_empty: keepEmpty };
    if (seed.trim()) inputs.seed = seed.trim();
    const result = await generatorsRunner.run({
      toolId: 'generators.list_randomizer',
      toolSlug: toolFullSlug,
      inputs,
    });
    if (result.ok) {
      setState({
        status: 'success',
        text: readString(result.outputs, 'text'),
        count: readNumber(result.outputs, 'count'),
        unchangedPositions: readNumber(result.outputs, 'unchanged_positions'),
        seeded: readBool(result.outputs, 'seeded'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        text: null,
        count: null,
        unchangedPositions: null,
        seeded: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (state.text === null) return;
    try {
      await navigator.clipboard.writeText(state.text);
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
  const showOutput = state.status === 'success' && state.text !== null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="list-randomizer-items">
              {t('list_randomizer.items_label')}
            </Label>
            <Textarea
              id="list-randomizer-items"
              data-testid="list-randomizer-items"
              rows={10}
              value={items}
              onChange={(e) => setItems(e.target.value)}
              placeholder={t('list_randomizer.items_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">
              {t('list_randomizer.items_help')}
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="list-randomizer-seed">
                {t('list_randomizer.seed_label')}
              </Label>
              <Input
                id="list-randomizer-seed"
                data-testid="list-randomizer-seed"
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
                placeholder={t('list_randomizer.seed_placeholder')}
                className="font-mono"
              />
              <p className="text-xs text-muted-foreground">
                {t('list_randomizer.seed_help')}
              </p>
            </div>
            <div className="flex items-start gap-3 pt-7">
              <Checkbox
                id="list-randomizer-keep-empty"
                data-testid="list-randomizer-keep-empty"
                checked={keepEmpty}
                onCheckedChange={(v) => setKeepEmpty(v === true)}
              />
              <div className="space-y-1 leading-none">
                <Label htmlFor="list-randomizer-keep-empty" className="cursor-pointer">
                  {t('list_randomizer.keep_empty_label')}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {t('list_randomizer.keep_empty_help')}
                </p>
              </div>
            </div>
          </div>
          <div>
            <Button
              data-testid="list-randomizer-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Shuffle className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('list_randomizer.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="list-randomizer-error">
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
        <CardContent className="space-y-3">
          {showOutput && state.text !== null ? (
            <>
              <pre
                data-testid="list-randomizer-output"
                className="max-h-[24rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono"
              >
                {state.text}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  data-testid="list-randomizer-copy"
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={handleCopy}
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {state.count !== null ? (
                    <Badge variant="outline" data-testid="list-randomizer-count">
                      {t('list_randomizer.count_chip', { count: state.count })}
                    </Badge>
                  ) : null}
                  {state.unchangedPositions !== null ? (
                    <Badge variant="outline" data-testid="list-randomizer-unchanged">
                      {t('list_randomizer.unchanged_chip', { count: state.unchangedPositions })}
                    </Badge>
                  ) : null}
                  {state.seeded === true ? (
                    <Badge
                      variant="outline"
                      className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      data-testid="list-randomizer-seeded"
                    >
                      {t('list_randomizer.seeded_badge')}
                    </Badge>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="list-randomizer-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="list-randomizer-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
