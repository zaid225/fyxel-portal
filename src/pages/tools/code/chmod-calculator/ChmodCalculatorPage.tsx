// Chmod Calculator page (TOOL-code.chmod_calculator — phase-5-tool-builds-p1).
//
// Thin UI on the LIVE `code-runner.chmodCalculator` handler. Bidirectional:
// accepts numeric (e.g. '755') OR symbolic (e.g. 'rwxr-xr-x') input,
// returns the OTHER form + a per-user-class breakdown table.
//
// Runner contract (`src/lib/runners/code-runner.ts:chmodCalculator`):
//   - Required `mode: string`. Must match /^[0-7]{3,4}$/ (numeric) OR
//     /^[-rwxstST]{9}$/ (symbolic). Otherwise → VALIDATION_FAILED.
//   - Output: { input_mode, numeric, symbolic, owner: {read,write,execute},
//     group: {...}, others: {...} }. Page reads all four scalar fields
//     plus the three nested permission triplets.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Calculator, Copy } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { codeRunner } from '@/lib/runners/code-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface ChmodCalculatorPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function ChmodCalculatorPage({ category, tool }: ChmodCalculatorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <ChmodCalculatorBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface Triplet {
  read: boolean;
  write: boolean;
  execute: boolean;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  numeric: string | null;
  symbolic: string | null;
  owner: Triplet | null;
  group: Triplet | null;
  others: Triplet | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  numeric: null,
  symbolic: null,
  owner: null,
  group: null,
  others: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readString(outputs: unknown, key: string): string | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'string' ? v : null;
}

function readTriplet(outputs: unknown, key: string): Triplet | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  if (!v || typeof v !== 'object') return null;
  const t = v as Record<string, unknown>;
  if (typeof t.read !== 'boolean' || typeof t.write !== 'boolean' || typeof t.execute !== 'boolean')
    return null;
  return { read: t.read, write: t.write, execute: t.execute };
}

function ChmodCalculatorBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [mode, setMode] = useState('755');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });

    const result = await codeRunner.run({
      toolId: 'code.chmod_calculator',
      toolSlug: toolFullSlug,
      inputs: { mode: mode.trim() },
    });

    if (result.ok) {
      setState({
        status: 'success',
        numeric: readString(result.outputs, 'numeric'),
        symbolic: readString(result.outputs, 'symbolic'),
        owner: readTriplet(result.outputs, 'owner'),
        group: readTriplet(result.outputs, 'group'),
        others: readTriplet(result.outputs, 'others'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        numeric: null,
        symbolic: null,
        owner: null,
        group: null,
        others: null,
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

  const showOutput =
    state.status === 'success' && state.numeric !== null && state.symbolic !== null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="chmod-mode">{t('chmod_calculator.mode_label')}</Label>
            <Input
              id="chmod-mode"
              data-testid="chmod-mode"
              value={mode}
              onChange={(e) => setMode(e.target.value)}
              placeholder={t('chmod_calculator.mode_placeholder')}
              className="font-mono text-base"
            />
            <p className="text-xs text-muted-foreground">
              {t('chmod_calculator.mode_help')}
            </p>
          </div>
          <div>
            <Button
              data-testid="chmod-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Calculator className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('chmod_calculator.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="chmod-error">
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
          {showOutput ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-md border bg-muted/30 p-3">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">
                    {t('chmod_calculator.numeric_label')}
                  </p>
                  <div className="mt-1 flex items-center justify-between gap-3">
                    <span
                      data-testid="chmod-numeric"
                      className="font-mono text-2xl font-semibold tabular-nums"
                    >
                      {state.numeric}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => handleCopy(state.numeric)}
                      data-testid="chmod-numeric-copy"
                      aria-label={t('chmod_calculator.copy_numeric_aria')}
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
                <div className="rounded-md border bg-muted/30 p-3">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">
                    {t('chmod_calculator.symbolic_label')}
                  </p>
                  <div className="mt-1 flex items-center justify-between gap-3">
                    <span
                      data-testid="chmod-symbolic"
                      className="font-mono text-2xl font-semibold tabular-nums"
                    >
                      {state.symbolic}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => handleCopy(state.symbolic)}
                      data-testid="chmod-symbolic-copy"
                      aria-label={t('chmod_calculator.copy_symbolic_aria')}
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </div>

              <div className="rounded-md border overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-muted/30">
                    <tr>
                      <th className="text-left px-3 py-2 font-medium">
                        {t('chmod_calculator.class_heading')}
                      </th>
                      <th className="px-3 py-2 font-medium text-center">
                        {t('chmod_calculator.read_heading')}
                      </th>
                      <th className="px-3 py-2 font-medium text-center">
                        {t('chmod_calculator.write_heading')}
                      </th>
                      <th className="px-3 py-2 font-medium text-center">
                        {t('chmod_calculator.execute_heading')}
                      </th>
                    </tr>
                  </thead>
                  <tbody data-testid="chmod-breakdown">
                    {(
                      [
                        ['owner', state.owner, 'owner_label'],
                        ['group', state.group, 'group_label'],
                        ['others', state.others, 'others_label'],
                      ] as const
                    ).map(([key, trip, labelKey]) =>
                      trip === null ? null : (
                        <tr
                          key={key}
                          className="border-t"
                          data-testid={`chmod-row-${key}`}
                        >
                          <td className="px-3 py-2 font-medium">
                            {t(`chmod_calculator.${labelKey}`)}
                          </td>
                          <td
                            className="px-3 py-2 text-center"
                            data-pass={trip.read}
                            data-testid={`chmod-${key}-read`}
                          >
                            {trip.read ? '✓' : '—'}
                          </td>
                          <td
                            className="px-3 py-2 text-center"
                            data-pass={trip.write}
                            data-testid={`chmod-${key}-write`}
                          >
                            {trip.write ? '✓' : '—'}
                          </td>
                          <td
                            className="px-3 py-2 text-center"
                            data-pass={trip.execute}
                            data-testid={`chmod-${key}-execute`}
                          >
                            {trip.execute ? '✓' : '—'}
                          </td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>

              {state.durationMs !== null ? (
                <p
                  className="text-xs text-muted-foreground"
                  data-testid="chmod-duration"
                >
                  {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                </p>
              ) : null}
            </div>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="chmod-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
