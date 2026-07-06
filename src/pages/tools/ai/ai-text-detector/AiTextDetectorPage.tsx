// AI Text Detector (ai.ai_text_detector) — LIVE detector-v2 path.
//
// Flow: paste text → POST /api/ai/detect (nexvert-backend Worker) → the Worker
// authenticates (Clerk) + plan-gates, then delegates to the node-processor's
// /api/detect/v2 with the internal service token → returns a DetectorV2Result,
// which we render with the shared <DetectionResult /> dashboard component.
//
// HARD RULES:
//   • NO binary "AI / Human" verdict anywhere — DetectionResult enforces neutral
//     bands + a ternary classification + an always-visible caveat.
//   • All display strings via t() (single-brace ICU). Module-level sub-components
//     only (no inline components inside render).
//   • Conditionals via ternary, not &&-with-number.

import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles, RefreshCw } from 'lucide-react';

import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { QuotaUpsellActions } from '@/components/tools/QuotaUpsellActions';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { DetectionResult } from '@/components/tools/detection/DetectionResult';
import type { DetectorV2Result } from '@/components/tools/detection/types';
import { backendFetch } from '@/lib/runners/backend-fetch';
import { recordToolRun } from '@/lib/sharing/share-snapshot';
import { useToolRestore } from '@/hooks/useToolRestore';
import { usePlan } from '@/hooks/usePlan';
import { cn } from '@/lib/utils';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// Backend plan-economics rejections — surface the plan-aware upsell instead of a
// scary error (mirrors StructuredToolShell / ai-runner).
const PLAN_LIMIT_CODES = new Set(['PAYLOAD_TOO_LARGE', 'QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED']);

// ── Backend call ───────────────────────────────────────────────────────────────

/** Error carrying the exact backend code so the UI can branch (upsell vs. retry). */
class DetectError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'DetectError';
    this.code = code;
  }
}

function isDetectorV2Result(v: unknown): v is DetectorV2Result {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.band === 'string' &&
    typeof o.classification === 'string' &&
    Array.isArray(o.sentences) &&
    typeof o.caveat === 'string'
  );
}

/**
 * POST the text to the Worker detect proxy and return the DetectorV2Result.
 * Normalizes both the flat AI envelope (`{ success, outputs: { data } }`) and
 * the middleware nested-error envelope (`{ error: { code, message } }`, e.g. a
 * 429 from the rate-limiter) into a typed DetectError on failure.
 */
async function fetchDetection(text: string, signal?: AbortSignal): Promise<DetectorV2Result> {
  let res: Response;
  try {
    res = await backendFetch('/api/ai/detect', { method: 'POST', jsonBody: { inputs: { text } }, signal });
  } catch (e) {
    throw new DetectError('NOT_IMPLEMENTED', `Detector backend is not reachable. (${e instanceof Error ? e.message : String(e)})`);
  }
  if (res.status === 404) {
    throw new DetectError('NOT_IMPLEMENTED', 'Detector endpoint /api/ai/detect is not deployed yet.');
  }
  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('application/json')) {
    throw new DetectError('NOT_IMPLEMENTED', `Detector backend returned non-JSON (status ${res.status}).`);
  }
  let body: { success?: boolean; outputs?: { data?: unknown }; error?: unknown; message?: string };
  try {
    body = (await res.json()) as typeof body;
  } catch {
    throw new DetectError('BACKEND_ERROR', `Detector backend returned malformed JSON (HTTP ${res.status}).`);
  }
  if (!body.success) {
    const rawErr: unknown = body.error;
    let code: string;
    let nestedMsg: string | undefined;
    if (typeof rawErr === 'string') {
      code = rawErr;
    } else if (rawErr && typeof rawErr === 'object') {
      const e = rawErr as { code?: unknown; message?: unknown };
      code = typeof e.code === 'string' ? e.code : 'BACKEND_ERROR';
      nestedMsg = typeof e.message === 'string' ? e.message : undefined;
    } else {
      code = res.status === 429 ? 'RATE_LIMIT_EXCEEDED' : 'BACKEND_ERROR';
    }
    if (res.status === 429 && !PLAN_LIMIT_CODES.has(code)) code = 'RATE_LIMIT_EXCEEDED';
    throw new DetectError(code, (typeof body.message === 'string' ? body.message : undefined) ?? nestedMsg ?? code);
  }
  const data = body.outputs?.data;
  if (!isDetectorV2Result(data)) {
    throw new DetectError('BACKEND_ERROR', 'Unexpected response shape from the detector.');
  }
  return data;
}

// ── State ────────────────────────────────────────────────────────────────────

interface DetectState {
  status: 'idle' | 'analyzing' | 'done' | 'error';
  result: DetectorV2Result | null;
  /** The exact text that produced `result` (feeds DetectionResult's too-short guard). */
  submittedText: string;
  errorCode: string | null;
  errorMessage: string | null;
}
const INITIAL: DetectState = {
  status: 'idle',
  result: null,
  submittedText: '',
  errorCode: null,
  errorMessage: null,
};

// ── Error panel ────────────────────────────────────────────────────────────────

interface DetectErrorPanelProps {
  errorCode: string;
  errorMessage: string | null;
  planName: string;
}

function DetectErrorPanel({ errorCode, errorMessage, planName }: DetectErrorPanelProps) {
  const { t } = useTranslation('tools');
  const isPlanLimit = PLAN_LIMIT_CODES.has(errorCode);
  const isRateLimit = errorCode === 'RATE_LIMIT_EXCEEDED';

  if (isPlanLimit) {
    const limitTitle =
      errorCode === 'PAYLOAD_TOO_LARGE'
        ? t('shell.limit_payload_title', { plan: planName, defaultValue: 'Your input is a bit too long for the {plan} plan' })
        : errorCode === 'QUOTA_EXCEEDED'
          ? t('shell.limit_quota_title', { plan: planName, defaultValue: "You've used up your {plan} plan AI runs" })
          : t('shell.limit_rate_title', { defaultValue: "You're going a little fast" });
    const limitBody = isRateLimit
      ? t('shell.limit_body_rate', {
          plan: planName,
          defaultValue: "You're sending requests very quickly. Wait a few seconds and try again — or upgrade for higher limits.",
        })
      : t('shell.limit_body', {
          plan: planName,
          defaultValue: 'The {plan} plan has a smaller limit. Upgrade to Pro for longer inputs, more daily AI runs, and priority models.',
        });
    return (
      <Alert data-testid="det-limit" className="border-primary/40 bg-primary/5 text-foreground [&>svg]:text-primary">
        <AlertTitle>{limitTitle}</AlertTitle>
        <AlertDescription className="space-y-3">
          <p className="text-muted-foreground">{limitBody}</p>
          <QuotaUpsellActions errorCode={errorCode} />
        </AlertDescription>
      </Alert>
    );
  }

  const blurb =
    errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation', { defaultValue: 'Please check your input and try again.' })
      : errorCode === 'NOT_IMPLEMENTED'
        ? t('shell.error_not_implemented', { defaultValue: 'This tool is not available yet.' })
        : errorCode === 'MODEL_UNAVAILABLE'
          ? t('ai_text_detector.error_unavailable', {
              defaultValue: 'The detector is temporarily unavailable. Please try again in a moment.',
            })
          : t('shell.error_unknown', { defaultValue: 'Something went wrong. Please try again.' });

  return (
    <Alert variant="destructive" data-testid="det-error">
      <AlertTitle>{blurb}</AlertTitle>
      {errorMessage ? (
        <AlertDescription className="break-words font-mono text-xs">{errorMessage}</AlertDescription>
      ) : null}
    </Alert>
  );
}

// ── Detector shell (input + run + result) ───────────────────────────────────────

interface DetectorShellProps {
  toolFullSlug: string;
}

function DetectorShell({ toolFullSlug }: DetectorShellProps) {
  const { t } = useTranslation('tools');
  const { name: planName } = usePlan();
  const [text, setText] = useState('');
  const [state, setState] = useState<DetectState>(INITIAL);

  // History "Restore" — refill the textarea from a saved run.
  const setTextRef = useRef(setText);
  setTextRef.current = setText;
  useToolRestore(
    toolFullSlug,
    useCallback((input: Record<string, unknown>) => {
      if (typeof input.text === 'string') setTextRef.current(input.text);
    }, []),
  );

  const run = useCallback(async () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setState({ ...INITIAL, status: 'analyzing' });
    try {
      const result = await fetchDetection(text);
      setState({ status: 'done', result, submittedText: text, errorCode: null, errorMessage: null });
      recordToolRun(toolFullSlug, { inputSnapshot: { text }, outputSnapshot: { data: result } });
    } catch (e) {
      const code = e instanceof DetectError ? e.code : 'UNKNOWN';
      const message = e instanceof Error ? e.message : 'unexpected error';
      setState({ status: 'error', result: null, submittedText: '', errorCode: code, errorMessage: message });
    }
  }, [text, toolFullSlug]);

  const isRunning = state.status === 'analyzing';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading', { defaultValue: 'Input' })}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="det-text">
              {t('ai_text_detector.text_label', { defaultValue: 'Text to analyse' })}
            </Label>
            <Textarea
              id="det-text"
              data-testid="det-text"
              rows={12}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('ai_text_detector.text_placeholder', {
                defaultValue: 'Paste the text you want to analyse (around 120+ words gives the steadiest read)…',
              })}
              className="resize-y"
              spellCheck={false}
            />
            <p className="text-xs text-muted-foreground">
              {t('ai_text_detector.text_help', {
                defaultValue:
                  'Results are a probabilistic signal, not a verdict. Always read the limitations shown with the result.',
              })}
            </p>
          </div>
          <Button
            onClick={run}
            disabled={!text.trim() || isRunning}
            size="lg"
            className="gap-2"
            data-testid="det-run"
          >
            <Sparkles className="h-4 w-4" />
            {isRunning
              ? t('shell.running_cta', { defaultValue: 'Analysing…' })
              : t('shell.run_cta', { defaultValue: 'Analyse' })}
          </Button>
        </CardContent>
      </Card>

      {state.status === 'error' && state.errorCode ? (
        <DetectErrorPanel errorCode={state.errorCode} errorMessage={state.errorMessage} planName={planName} />
      ) : null}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-lg">{t('shell.output_heading', { defaultValue: 'Result' })}</CardTitle>
          {state.status === 'done' ? (
            <Button
              variant="outline"
              size="sm"
              onClick={run}
              disabled={!text.trim() || isRunning}
              data-testid="det-regenerate"
              className="gap-2"
            >
              <RefreshCw className={cn('h-4 w-4', isRunning && 'animate-spin')} />
              {t('shell.regenerate', { defaultValue: 'Re-analyse' })}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent>
          {state.status === 'analyzing' ? (
            <p className="text-sm text-muted-foreground" data-testid="det-loading">
              {t('ai_text_detector.analyzing', { defaultValue: 'Analysing your text…' })}
            </p>
          ) : state.status === 'done' ? (
            <div data-testid="det-output">
              <DetectionResult result={state.result} inputText={state.submittedText} />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="det-placeholder">
              {t('shell.output_placeholder', { defaultValue: 'Your result will appear here.' })}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ── Page export ───────────────────────────────────────────────────────────────

export interface AiTextDetectorPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function AiTextDetectorPage({ category, tool }: AiTextDetectorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <DetectorShell toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}
