// Shared shell for ID-validator tools (PAN, Aadhaar, GSTIN, future
// validators). Single text input → runner → structured result list
// with a prominent valid/invalid badge.

import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play, CheckCircle2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import type { RunnerModule } from '@/lib/runners/types';
import { recordToolRun } from '@/lib/sharing/share-snapshot';
import { useToolRestore } from '@/hooks/useToolRestore';
import { useToolTextForm } from '@/hooks/useToolTextForm';
import { ToolInputFooter } from './ToolInputFooter';

// Empty-guard ONLY (trim → required). Deliberately does NOT validate the ID's
// FORMAT (PAN regex, Aadhaar length, GSTIN shape, …) — a wrong-format verdict
// is this tool's PRODUCT output: the runner returns a rich invalid/valid panel
// (icon + reason + parsed fields) that the user came here to see. Blocking a
// malformed-but-non-empty value client-side would hide that panel entirely.
const DEFAULT_SCHEMA = z.string().trim().min(1, 'required');

export interface ValidatorShellProps {
  toolId: string;
  toolFullSlug: string;
  runner: RunnerModule;
  inputKey: string;                // key the runner expects (e.g. 'pan', 'aadhaar', 'gstin')
  defaultValue: string;
  i18nNamespace: string;           // e.g. 'pan_validator'
  testidPrefix: string;            // e.g. 'pv'
  resultKeys: readonly string[];   // ordered keys to display from outputs
  hideKeys?: readonly string[];    // keys to skip
  /** Optional override for the client-side empty-guard schema (default:
   *  `z.string().trim().min(1, 'required')`). Keep this to shape/required
   *  checks only — format validation belongs in the runner, not here (see
   *  {@link DEFAULT_SCHEMA}'s doc comment). Input=Output=string so it composes
   *  into `useToolTextForm`'s `z.ZodType<T, T>` field-shape constraint. */
  schema?: z.ZodType<string, string>;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  outputs: Record<string, unknown> | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', outputs: null, errorCode: null, errorMessage: null, durationMs: null };

export function ValidatorShell({
  toolId, toolFullSlug, runner, inputKey, defaultValue,
  i18nNamespace, testidPrefix, resultKeys, hideKeys = [], schema = DEFAULT_SCHEMA,
}: ValidatorShellProps) {
  const { t } = useTranslation('tools');

  // Single-field RHF form (internal field name 'value', independent of the
  // domain-specific `inputKey` the runner expects) so empty/whitespace-only
  // input can no longer reach the runner (was: no guard at all — an empty
  // submit wasted a run for nothing).
  const formSchema = useMemo(() => z.object({ value: schema }), [schema]);
  const { values, setField, errors, isValid: canRun, getSubmitValues } = useToolTextForm<{ value: string }>({
    schema: formSchema,
    defaultValues: { value: defaultValue },
  });
  const value = values.value;
  const [state, setState] = useState<RunState>(INITIAL);

  // History "Restore": the recorded snapshot keys the value under this
  // shell's own `inputKey` (e.g. 'pan'), so the reverse mapping reads it
  // back. Routed through `setField` so a restored draft re-validates.
  useToolRestore(
    toolFullSlug,
    useCallback((input: Record<string, unknown>) => {
      const v = input[inputKey];
      if (typeof v === 'string') setField('value', v);
    }, [inputKey, setField]),
  );

  async function handleRun() {
    if (!canRun) return;
    const submitValue = getSubmitValues().value;
    setState({ ...INITIAL, status: 'running' });
    const inputs: Record<string, unknown> = {};
    inputs[inputKey] = submitValue;
    const result = await runner.run({ toolId, toolSlug: toolFullSlug, inputs });
    if (result.ok) {
      setState({ status: 'success', outputs: result.outputs, errorCode: null, errorMessage: null, durationMs: result.durationMs });
      // Capture the run so "Share this tool" mints a non-blank share —
      // validators produce a compact structured verdict, ideal to embed.
      recordToolRun(toolFullSlug, { inputSnapshot: inputs, outputSnapshot: result.outputs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function copy(v: unknown) {
    if (v === null || v === undefined) return;
    try { await navigator.clipboard.writeText(String(v)); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const o = state.outputs;
  const isValid = o?.valid === true;
  const reason = typeof o?.reason === 'string' ? o.reason : null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`${testidPrefix}-input`}>{t(`${i18nNamespace}.input_label`)}</Label>
            <Input id={`${testidPrefix}-input`} data-testid={`${testidPrefix}-input`} type="text"
              value={value} onChange={(e) => setField('value', e.target.value)} className="font-mono uppercase tracking-wider" />
            <p className="text-xs text-muted-foreground">{t(`${i18nNamespace}.input_help`)}</p>
            <ToolInputFooter value={value} showWords={false} errorKey={errors.value} testidPrefix={testidPrefix} />
          </div>
          <div>
            <Button data-testid={`${testidPrefix}-run`} size="lg" onClick={handleRun} disabled={isRunning || !canRun} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid={`${testidPrefix}-error`}>
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && o ? (
            <>
              <div className={`flex items-center gap-3 rounded-md border p-4 ${isValid ? 'bg-green-500/10' : 'bg-destructive/10'}`} data-testid={`${testidPrefix}-verdict`}>
                {isValid
                  ? <CheckCircle2 className="h-6 w-6 text-green-600" aria-hidden="true" />
                  : <XCircle className="h-6 w-6 text-destructive" aria-hidden="true" />}
                <div>
                  <div className="font-medium">
                    {isValid ? t(`${i18nNamespace}.valid_label`) : t(`${i18nNamespace}.invalid_label`)}
                  </div>
                  {reason ? <div className="text-xs text-muted-foreground mt-1" data-testid={`${testidPrefix}-reason`}>{reason}</div> : null}
                </div>
              </div>
              <dl className="space-y-2" data-testid={`${testidPrefix}-fields`}>
                {resultKeys.map((k) => {
                  if (hideKeys.includes(k)) return null;
                  const v = o[k];
                  if (v === undefined || v === null || v === '') return null;
                  return (
                    <div key={k} className="flex items-center justify-between gap-3 rounded-md border bg-muted/20 px-3 py-2">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <dt className="text-xs uppercase text-muted-foreground w-36 shrink-0">{k.replace(/_/g, ' ')}</dt>
                        <dd className="font-mono text-sm break-all" data-testid={`${testidPrefix}-${k}`}>{String(v)}</dd>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => copy(v)} aria-label={`copy ${k}`} className="h-6 w-6 p-0">
                        <Copy className="h-3 w-3" aria-hidden="true" />
                      </Button>
                    </div>
                  );
                })}
              </dl>
              {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid={`${testidPrefix}-duration`}>{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid={`${testidPrefix}-placeholder`}>{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
