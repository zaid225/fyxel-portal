// AI Image Detector (ai.image_detection) — LIVE tiered-detector path.
//
// Flow: upload/paste an image → POST /api/ai/detect-image (fyxel-backend
// Worker) → the Worker authenticates (Clerk, optional) + plan-gates + budgets,
// then delegates to the node-processor's /api/detect/image (provenance →
// ONNX-CLIP → optional vision-LLM) with the internal service token → returns
// an ImageDetectorResult, rendered with <ImageDetectionResult />.
//
// HARD RULES:
//   • NO binary "AI / Real" verdict anywhere — the result component enforces
//     the ternary verdict + an always-visible caveat.
//   • All display strings via t() (single-brace ICU). Module-level
//     sub-components only (no inline components inside render).
//   • Conditionals via ternary, not &&-with-number.

import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScanSearch, RefreshCw, Download } from 'lucide-react';

import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { QuotaUpsellActions } from '@/components/tools/QuotaUpsellActions';
import { ImageInput } from '@/components/tools/ImageInput';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ImageDetectionResult } from '@/components/tools/detection/ImageDetectionResult';
import type { ImageDetectorResult } from '@/components/tools/detection/image-types';
import { backendFetch } from '@/lib/runners/backend-fetch';
import { recordToolRun } from '@/lib/sharing/share-snapshot';
import { useToolRestore } from '@/hooks/useToolRestore';
import { usePlan } from '@/hooks/usePlan';
import { cn } from '@/lib/utils';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import { downloadBlob } from '@/lib/tools/export-text';
import {
  downloadDocReport,
  downloadMarkdownReport,
  downloadPdfReport,
  reportBasename,
  type ReportInput,
  type ReportLabels,
} from '../ai-video-detector/exportReport';

/**
 * The Worker's detect-image route caps the *base64 payload* at 14 MB chars,
 * which a 10 MB file reaches after the 4/3 base64 inflation — a bigger file
 * cap here would pass the picker only to 413 at the API. The cap is
 * deliberately generous: originals must be sent un-re-encoded (downscaling
 * strips the EXIF/C2PA provenance the detector inspects) and AI-generated
 * images routinely run 5–15 MB.
 */
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

// Backend plan-economics rejections — surface the plan-aware upsell instead of a
// scary error (mirrors AiTextDetectorPage / ai-runner).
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

function isImageDetectorResult(v: unknown): v is ImageDetectorResult {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.verdict === 'string' &&
    typeof o.pAi === 'number' &&
    Array.isArray(o.tierBreakdown) &&
    typeof o.caveat === 'string'
  );
}

/**
 * POST the image data URL to the Worker detect-image proxy and return the
 * ImageDetectorResult. Normalizes both the flat AI envelope
 * (`{ success, outputs: { data } }`) and the middleware nested-error envelope
 * (`{ error: { code, message } }`, e.g. a 429 from the rate-limiter) into a
 * typed DetectError on failure (mirrors AiTextDetectorPage.fetchDetection).
 */
async function fetchImageDetection(image: string, signal?: AbortSignal): Promise<ImageDetectorResult> {
  let res: Response;
  try {
    res = await backendFetch('/api/ai/detect-image', { method: 'POST', jsonBody: { inputs: { image } }, signal });
  } catch (e) {
    throw new DetectError('NOT_IMPLEMENTED', `Detector backend is not reachable. (${e instanceof Error ? e.message : String(e)})`);
  }
  if (res.status === 404) {
    throw new DetectError('NOT_IMPLEMENTED', 'Detector endpoint /api/ai/detect-image is not deployed yet.');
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
  if (!isImageDetectorResult(data)) {
    throw new DetectError('BACKEND_ERROR', 'Unexpected response shape from the detector.');
  }
  return data;
}

// ── State ────────────────────────────────────────────────────────────────────

interface DetectState {
  status: 'idle' | 'analyzing' | 'done' | 'error';
  result: ImageDetectorResult | null;
  errorCode: string | null;
  errorMessage: string | null;
}
const INITIAL: DetectState = {
  status: 'idle',
  result: null,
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
        ? t('image_detection.limit_payload_title', { plan: planName, defaultValue: 'Your image is a bit too large for the {plan} plan' })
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
      <Alert data-testid="imgdet-limit" className="border-primary/40 bg-primary/5 text-foreground [&>svg]:text-primary">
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
          ? t('image_detection.error_unavailable', {
              defaultValue: 'The image detector is temporarily unavailable. Please try again in a moment.',
            })
          : t('shell.error_unknown', { defaultValue: 'Something went wrong. Please try again.' });

  return (
    <Alert variant="destructive" data-testid="imgdet-error">
      <AlertTitle>{blurb}</AlertTitle>
      {errorMessage ? (
        <AlertDescription className="break-words font-mono text-xs">{errorMessage}</AlertDescription>
      ) : null}
    </Alert>
  );
}

// ── Report export (reuses the video detector's PDF/Word/Markdown builders) ────

/** Map the image detector's tier engine ids to the report's canonical keys. */
const IMG_TIER_ENGINE: Record<string, string> = {
  provenance: 'provenance',
  'onnx-clip': 'onnx_clip',
  'vision-llm': 'vision_llm',
};

/** Adapt an ImageDetectorResult into the shared report ReportInput shape. */
function imageReportInput(result: ImageDetectorResult, band: ReportInput['band'], sourceName?: string): ReportInput {
  const aiPercent = Math.max(0, Math.min(100, Math.round((result.pAi <= 1 ? result.pAi * 100 : result.pAi))));
  // Vision-tier notes carry "rationale:<text>" — surface them as evidence.
  const evidence: string[] = [];
  for (const tier of result.tierBreakdown) {
    if (tier.engine === 'vision-llm' && Array.isArray(tier.notes)) {
      for (const n of tier.notes) {
        if (typeof n === 'string' && n.startsWith('rationale:')) evidence.push(n.slice('rationale:'.length).trim());
      }
    }
  }
  return {
    aiPercent,
    bandLabel: band === 'likely-ai' ? 'Likely AI-generated' : band === 'likely-real' ? 'Likely real' : 'Uncertain',
    band,
    kind: 'image',
    sourceName,
    detail: {
      frames: [],
      segments: [],
      tiers: result.tierBreakdown.map((tstep) => ({
        engine: IMG_TIER_ENGINE[tstep.engine] ?? tstep.engine,
        status: tstep.status === 'error' ? 'unavailable' : tstep.status,
        p_ai: typeof tstep.pAi === 'number' ? tstep.pAi : null,
        note: Array.isArray(tstep.notes) ? (tstep.notes[0] ?? '') : '',
      })),
      llm: { frames_used: evidence.length, mean: null, evidence, cost_usd: 0, budget_stopped: false },
      provenance: { c2pa_manifest: false, generator: null },
    },
    raw: result,
  };
}

function buildImageReportLabels(t: ReturnType<typeof useTranslation>['t']): ReportLabels {
  return {
    title: t('image_detection.report_title', { defaultValue: 'AI Image Detection Report' }),
    generated: t('image_detection.report_generated', { defaultValue: 'Generated' }),
    verdict: t('image_detection.report_verdict', { defaultValue: 'Verdict' }),
    score: t('image_detection.report_score', { defaultValue: 'Estimated AI-likelihood' }),
    framesAnalyzed: '',
    tiersHeading: t('image_detection.tiers_heading', { defaultValue: 'How this was analyzed' }),
    tierNames: {
      provenance: t('image_detection.engine_provenance', { defaultValue: 'Provenance (C2PA / EXIF)' }),
      onnx_clip: t('image_detection.engine_onnx_clip', { defaultValue: 'On-device model' }),
      vision_llm: t('image_detection.engine_vision_llm', { defaultValue: 'Vision-model review' }),
    },
    tierStatus: {
      ran: t('image_detection.tier_status_ran', { defaultValue: 'Ran' }),
      skipped: t('image_detection.tier_status_skipped', { defaultValue: 'Not needed' }),
      unavailable: t('image_detection.tier_status_unavailable', { defaultValue: 'Unavailable' }),
    },
    tierNotes: {},
    segmentsHeading: '',
    noSegments: '',
    evidenceHeading: t('image_detection.evidence_heading', { defaultValue: 'What the vision model noticed' }),
    provenanceLine: '',
    caveatHeading: t('image_detection.caveats_heading', { defaultValue: 'How to read this result' }),
    caveat: result_caveat(t),
  };
}
function result_caveat(t: ReturnType<typeof useTranslation>['t']): string {
  return t('image_detection.what_this_means', {
    defaultValue:
      'This is a probabilistic signal, not a verdict. Detection accuracy drops on compressed or novel-generator images — never treat this as proof.',
  });
}

interface ImageExportBarProps {
  result: ImageDetectorResult;
  band: ReportInput['band'];
}

function ImageExportBar({ result, band }: ImageExportBarProps) {
  const { t } = useTranslation('tools');
  const input = useMemo(() => imageReportInput(result, band), [result, band]);
  const labels = useMemo(() => buildImageReportLabels(t), [t]);
  return (
    <div className="mt-6 flex flex-wrap items-center gap-2" data-testid="imgdet-exports">
      <span className="text-xs font-medium text-muted-foreground">
        {t('image_detection.export_group', { defaultValue: 'Download report:' })}
      </span>
      <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void downloadPdfReport(input, labels)} data-testid="imgdet-export-pdf">
        <Download className="h-3.5 w-3.5" />
        {t('image_detection.export_pdf', { defaultValue: 'PDF' })}
      </Button>
      <Button variant="outline" size="sm" className="gap-1.5" onClick={() => downloadDocReport(input, labels)} data-testid="imgdet-export-doc">
        <Download className="h-3.5 w-3.5" />
        {t('image_detection.export_word', { defaultValue: 'Word' })}
      </Button>
      <Button variant="outline" size="sm" className="gap-1.5" onClick={() => downloadMarkdownReport(input, labels)} data-testid="imgdet-export-md">
        <Download className="h-3.5 w-3.5" />
        {t('image_detection.export_markdown', { defaultValue: 'Markdown' })}
      </Button>
      <Button variant="outline" size="sm" className="gap-1.5" onClick={() => downloadBlob(`${reportBasename(input)}.json`, JSON.stringify(result, null, 2), 'application/json')} data-testid="imgdet-export-json">
        <Download className="h-3.5 w-3.5" />
        {t('image_detection.export_json', { defaultValue: 'JSON' })}
      </Button>
    </div>
  );
}

// ── Detector shell (input + run + result) ───────────────────────────────────────

interface DetectorShellProps {
  toolFullSlug: string;
}

function DetectorShell({ toolFullSlug }: DetectorShellProps) {
  const { t } = useTranslation('tools');
  const { name: planName } = usePlan();
  const [image, setImage] = useState('');
  const [state, setState] = useState<DetectState>(INITIAL);

  // History "Restore" — refill the dropzone from a saved run. Heavy data URLs
  // are omitted from persisted history, so guard the shape before restoring.
  const setImageRef = useRef(setImage);
  setImageRef.current = setImage;
  useToolRestore(
    toolFullSlug,
    useCallback((input: Record<string, unknown>) => {
      if (typeof input.image === 'string' && input.image.startsWith('data:image/')) {
        setImageRef.current(input.image);
      }
    }, []),
  );

  const run = useCallback(async () => {
    if (!image) return;
    setState({ ...INITIAL, status: 'analyzing' });
    try {
      const result = await fetchImageDetection(image);
      setState({ status: 'done', result, errorCode: null, errorMessage: null });
      recordToolRun(toolFullSlug, { inputSnapshot: { image }, outputSnapshot: { data: result } });
    } catch (e) {
      const code = e instanceof DetectError ? e.code : 'UNKNOWN';
      const message = e instanceof Error ? e.message : 'unexpected error';
      setState({ status: 'error', result: null, errorCode: code, errorMessage: message });
    }
  }, [image, toolFullSlug]);

  const isRunning = state.status === 'analyzing';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading', { defaultValue: 'Input' })}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <ImageInput
              value={image}
              onChange={setImage}
              label={t('image_detection.image_upload_label', { defaultValue: 'Upload an image' })}
              testidPrefix="imgdet-image"
              maxBytes={MAX_IMAGE_BYTES}
            />
            <p className="text-xs text-muted-foreground">
              {t('image_detection.image_upload_help', {
                defaultValue: 'JPEG, PNG, or WebP up to 10 MB. The image is analysed once and never used for training.',
              })}
            </p>
          </div>
          <Button
            onClick={run}
            disabled={!image || isRunning}
            size="lg"
            className="gap-2"
            data-testid="imgdet-run"
          >
            <ScanSearch className="h-4 w-4" />
            {isRunning
              ? t('image_detection.analyzing', { defaultValue: 'Analyzing…' })
              : t('image_detection.analyze', { defaultValue: 'Analyze image' })}
          </Button>
        </CardContent>
      </Card>

      {state.status === 'error' && state.errorCode ? (
        <DetectErrorPanel errorCode={state.errorCode} errorMessage={state.errorMessage} planName={planName} />
      ) : null}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-lg">
            {t('image_detection.results_heading', { defaultValue: 'Detection result' })}
          </CardTitle>
          {state.status === 'done' ? (
            <Button
              variant="outline"
              size="sm"
              onClick={run}
              disabled={!image || isRunning}
              data-testid="imgdet-regenerate"
              className="gap-2"
            >
              <RefreshCw className={cn('h-4 w-4', isRunning && 'animate-spin')} />
              {t('shell.regenerate', { defaultValue: 'Re-analyse' })}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent>
          {state.status === 'analyzing' ? (
            <p className="text-sm text-muted-foreground" data-testid="imgdet-loading">
              {t('image_detection.analyzing', { defaultValue: 'Analyzing…' })}
            </p>
          ) : state.status === 'done' && state.result ? (
            <div data-testid="imgdet-output">
              <ImageDetectionResult result={state.result} />
              <ImageExportBar result={state.result} band={state.result.verdict} />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="imgdet-placeholder">
              {t('shell.output_placeholder', { defaultValue: 'Your result will appear here.' })}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ── Page export ───────────────────────────────────────────────────────────────

export interface AiImageDetectorPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function AiImageDetectorPage({ category, tool }: AiImageDetectorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <DetectorShell toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}
