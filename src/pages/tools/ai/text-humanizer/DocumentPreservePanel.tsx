// "Preserve document formatting" mode of the AI Text Humanizer Studio (P4).
//
// Upload a .docx / .pptx / .pdf → read it to base64 in the browser → POST to the
// Worker (/api/ai/documents), which delegates to the node document pipeline
// (Block-IR extract → smart-filter → lossless reassemble). Shows the coverage %
// prominently and offers a Download of the rebuilt, formatting-preserved file.
//
// HONEST LABELLING: the pipeline is a DRY-RUN today — per-block humanization is
// held (P3), so the download is a formatting-preserved ROUND-TRIP and coverage
// is the % of blocks that WOULD be rewritten once humanization is enabled.
//
// HARD RULES (match the sibling humanizer/detector pages):
//   • All display strings via t(). Module-level sub-components only.
//   • Conditionals via ternary, not &&-with-number.

import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Copy, Download, FileText, Loader2, Sparkles, Upload, X } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { QuotaUpsellActions } from '@/components/tools/QuotaUpsellActions';
import { usePlan } from '@/hooks/usePlan';
import { backendFetch } from '@/lib/runners/backend-fetch';
import { downloadBlob } from '@/lib/tools/export-text';
import {
  base64ToBlob,
  coveragePercent,
  detectDocKind,
  docFilename,
  DOC_KIND_MIME,
  DOC_MAX_UPLOAD_BYTES,
  DOC_UPLOAD_ACCEPT,
  fileToBase64,
  type DocKind,
} from '@/lib/tools/document-preserve';

// Backend plan-economics rejections — surface the plan-aware upsell instead of a
// scary error (mirrors StructuredToolShell / the detector page).
const PLAN_LIMIT_CODES = new Set(['PAYLOAD_TOO_LARGE', 'QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED']);

// ── Domain types (mirror DocumentHumanizeResult on the backend) ─────────────────

interface DocumentResult {
  status: string;
  kind: string;
  coverage: number;
  output_base64?: string;
  text?: string;
  note: string;
}

function isDocumentResult(v: unknown): v is DocumentResult {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return typeof o.status === 'string' && typeof o.coverage === 'number' && typeof o.note === 'string';
}

// ── Backend call ────────────────────────────────────────────────────────────────

/** Error carrying the exact backend code so the UI can branch (upsell vs. retry). */
class DocError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'DocError';
    this.code = code;
  }
}

/**
 * POST the base64 document to the Worker document endpoint and return the node
 * result. Normalizes the flat AI envelope (`{ success, outputs: { data } }`) and
 * the middleware nested-error envelope (`{ error: { code, message } }`) into a
 * typed DocError on failure.
 */
async function fetchDocument(fileBase64: string, kind: DocKind, signal?: AbortSignal): Promise<DocumentResult> {
  let res: Response;
  try {
    res = await backendFetch('/api/ai/documents', {
      method: 'POST',
      jsonBody: { inputs: { file_base64: fileBase64, kind } },
      signal,
    });
  } catch (e) {
    throw new DocError('NOT_IMPLEMENTED', `Document pipeline is not reachable. (${e instanceof Error ? e.message : String(e)})`);
  }
  if (res.status === 404) {
    throw new DocError('NOT_IMPLEMENTED', 'Document endpoint /api/ai/documents is not deployed yet.');
  }
  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('application/json')) {
    throw new DocError('NOT_IMPLEMENTED', `Document pipeline returned non-JSON (status ${res.status}).`);
  }
  let body: { success?: boolean; outputs?: { data?: unknown }; error?: unknown; message?: string };
  try {
    body = (await res.json()) as typeof body;
  } catch {
    throw new DocError('BACKEND_ERROR', `Document pipeline returned malformed JSON (HTTP ${res.status}).`);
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
    throw new DocError(code, (typeof body.message === 'string' ? body.message : undefined) ?? nestedMsg ?? code);
  }
  const data = body.outputs?.data;
  if (!isDocumentResult(data)) {
    throw new DocError('BACKEND_ERROR', 'Unexpected response shape from the document pipeline.');
  }
  return data;
}

// ── State ────────────────────────────────────────────────────────────────────

interface PanelState {
  status: 'idle' | 'reading' | 'analyzing' | 'done' | 'error';
  result: DocumentResult | null;
  fileName: string;
  kind: DocKind | null;
  errorCode: string | null;
  errorMessage: string | null;
}
const INITIAL: PanelState = {
  status: 'idle',
  result: null,
  fileName: '',
  kind: null,
  errorCode: null,
  errorMessage: null,
};

// ── Error panel ────────────────────────────────────────────────────────────────

interface DocErrorPanelProps {
  errorCode: string;
  errorMessage: string | null;
  planName: string;
}

function DocErrorPanel({ errorCode, errorMessage, planName }: DocErrorPanelProps) {
  const { t } = useTranslation('tools');
  const isPlanLimit = PLAN_LIMIT_CODES.has(errorCode);
  const isRateLimit = errorCode === 'RATE_LIMIT_EXCEEDED';

  if (isPlanLimit) {
    const limitTitle =
      errorCode === 'PAYLOAD_TOO_LARGE'
        ? t('text_humanizer.doc_limit_payload_title', {
            plan: planName,
            defaultValue: 'That document is a bit large for the {plan} plan',
          })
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
          defaultValue: 'The {plan} plan has a smaller limit. Upgrade to Pro for larger documents, more daily AI runs, and priority models.',
        });
    return (
      <Alert data-testid="doc-limit" className="border-primary/40 bg-primary/5 text-foreground [&>svg]:text-primary">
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
      ? t('text_humanizer.doc_error_validation', {
          defaultValue: 'Please upload a .docx, .pptx, or .pdf file and try again.',
        })
      : errorCode === 'NOT_IMPLEMENTED'
        ? t('text_humanizer.doc_error_not_deployed', {
            defaultValue: 'The document pipeline is not deployed yet. Please check back soon.',
          })
        : errorCode === 'MODEL_UNAVAILABLE'
          ? t('text_humanizer.doc_error_unavailable', {
              defaultValue: 'The document pipeline is temporarily unavailable. Please try again in a moment.',
            })
          : t('shell.error_unknown', { defaultValue: 'Something went wrong. Please try again.' });

  return (
    <Alert variant="destructive" data-testid="doc-error">
      <AlertTitle>{blurb}</AlertTitle>
      {errorMessage ? (
        <AlertDescription className="break-words font-mono text-xs">{errorMessage}</AlertDescription>
      ) : null}
    </Alert>
  );
}

// ── Result card (coverage headline + honest note + download) ────────────────────

interface DocResultCardProps {
  result: DocumentResult;
  kind: DocKind;
  onDownload: () => void;
}

function DocResultCard({ result, kind, onDownload }: DocResultCardProps) {
  const { t } = useTranslation('tools');
  const pct = coveragePercent(result.coverage);
  const canDownload = typeof result.output_base64 === 'string' && result.output_base64.length > 0;
  // The processor returns extracted TEXT for kinds it cannot rebuild (PDF). Surfacing it turns a
  // dead end into a usable result instead of discarding work the pipeline already did.
  const extractedText = typeof result.text === 'string' && result.text.trim() !== '' ? result.text : null;

  return (
    <div className="space-y-4">
      <div
        className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/30"
        data-testid="doc-coverage"
      >
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-3xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">{pct}%</span>
          <span className="text-sm font-medium text-emerald-800 dark:text-emerald-300">
            {t('text_humanizer.doc_coverage_label', {
              defaultValue: 'of blocks flagged for humanization',
            })}
          </span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {t('text_humanizer.doc_coverage_detail', {
            defaultValue:
              'Formatting preserved — your {kind} was extracted and losslessly rebuilt. Block humanization activates when enabled; today this is a formatting-safe round-trip with a coverage preview.',
            kind: kind.toUpperCase(),
          })}
        </p>
      </div>

      {result.note ? (
        <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground" data-testid="doc-note">
          {result.note}
        </div>
      ) : null}

      {canDownload ? (
        <Button onClick={onDownload} size="lg" className="gap-2" data-testid="doc-download">
          <Download className="h-4 w-4" aria-hidden="true" />
          {t('text_humanizer.doc_download_cta', {
            defaultValue: 'Download rebuilt {kind}',
            kind: kind.toUpperCase(),
          })}
        </Button>
      ) : extractedText ? (
        // PDF lands here BY DESIGN — a PDF's geometry is fixed, so rewritten text cannot be poured
        // back into it without reflowing the page (see the processor's pdf.ts rationale). The
        // processor still returns the extracted TEXT, and an earlier build simply threw it away and
        // showed "No rebuilt file was returned" — the work happened and the user got nothing. Give
        // them the text: it is the whole input to the humanizer anyway.
        <div className="flex flex-col gap-2" data-testid="doc-text-output">
          <p className="text-sm text-muted-foreground">
            {t('text_humanizer.doc_text_only', {
              defaultValue:
                "A PDF's layout is fixed, so we can't rebuild the file itself — here's the extracted text instead. Copy it into the humanizer, or download it.",
            })}
          </p>
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md border bg-muted/30 p-3 text-xs leading-6">
            {extractedText}
          </pre>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              onClick={() => {
                void navigator.clipboard.writeText(extractedText);
                toast.success(
                  t('text_humanizer.doc_text_copied', { defaultValue: 'Text copied.' }),
                );
              }}
              data-testid="doc-text-copy"
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
              {t('text_humanizer.doc_text_copy', { defaultValue: 'Copy text' })}
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                downloadBlob('extracted-text.txt', extractedText, 'text/plain;charset=utf-8')
              }
              data-testid="doc-text-download"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {t('text_humanizer.doc_text_download', { defaultValue: 'Download .txt' })}
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground" data-testid="doc-nofile">
          {t('text_humanizer.doc_no_output', {
            defaultValue: 'No rebuilt file was returned for this document.',
          })}
        </p>
      )}
    </div>
  );
}

// ── Panel ───────────────────────────────────────────────────────────────────────

export interface DocumentPreservePanelProps {
  /** Reserved for future history wiring; unused today. */
  toolFullSlug?: string;
}

export function DocumentPreservePanel(_props: DocumentPreservePanelProps) {
  const { t } = useTranslation('tools');
  const { name: planName } = usePlan();
  const fileRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<PanelState>(INITIAL);

  const handleFile = useCallback(
    async (file: File) => {
      const kind = detectDocKind(file);
      if (!kind) {
        setState({
          ...INITIAL,
          status: 'error',
          fileName: file.name,
          errorCode: 'VALIDATION_FAILED',
          errorMessage: t('text_humanizer.doc_unsupported', {
            defaultValue: 'Unsupported file — upload a .docx, .pptx, or .pdf.',
          }),
        });
        return;
      }
      if (file.size > DOC_MAX_UPLOAD_BYTES) {
        setState({
          ...INITIAL,
          status: 'error',
          fileName: file.name,
          kind,
          errorCode: 'PAYLOAD_TOO_LARGE',
          errorMessage: t('text_humanizer.doc_too_large', { defaultValue: 'That file is over the 25 MB limit.' }),
        });
        return;
      }

      setState({ ...INITIAL, status: 'reading', fileName: file.name, kind });
      let b64: string;
      try {
        b64 = await fileToBase64(file);
      } catch {
        setState({
          ...INITIAL,
          status: 'error',
          fileName: file.name,
          kind,
          errorCode: 'READ_FAILED',
          errorMessage: t('text_humanizer.doc_read_failed', { defaultValue: 'Could not read that file.' }),
        });
        return;
      }

      setState((s) => ({ ...s, status: 'analyzing' }));
      try {
        const result = await fetchDocument(b64, kind);
        setState({ status: 'done', result, fileName: file.name, kind, errorCode: null, errorMessage: null });
      } catch (e) {
        const code = e instanceof DocError ? e.code : 'UNKNOWN';
        const message = e instanceof Error ? e.message : 'unexpected error';
        setState({ status: 'error', result: null, fileName: file.name, kind, errorCode: code, errorMessage: message });
      }
    },
    [t],
  );

  const handleDownload = useCallback(() => {
    if (!state.result?.output_base64 || !state.kind) return;
    const mime = DOC_KIND_MIME[state.kind];
    const blob = base64ToBlob(state.result.output_base64, mime);
    downloadBlob(docFilename(state.fileName, state.kind), blob, mime);
  }, [state.result, state.kind, state.fileName]);

  const busy = state.status === 'reading' || state.status === 'analyzing';
  const busyLabel =
    state.status === 'reading'
      ? t('text_humanizer.doc_reading', { defaultValue: 'Reading document…' })
      : t('text_humanizer.doc_analyzing', { defaultValue: 'Analysing & rebuilding…' });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            {t('text_humanizer.doc_input_heading', { defaultValue: 'Upload a document' })}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {t('text_humanizer.doc_intro', {
              defaultValue:
                'Keep the original layout, styles, tables, and images. We extract every text block, then losslessly rebuild the file — formatting untouched.',
            })}
          </p>

          <div
            className="rounded-md border-2 border-dashed border-muted-foreground/20 p-4"
            data-testid="doc-dropzone"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files[0];
              if (f) void handleFile(f);
            }}
          >
            {busy ? (
              <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground" data-testid="doc-busy">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {busyLabel}
              </div>
            ) : state.fileName && state.status !== 'idle' ? (
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <FileText className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate font-mono text-xs" data-testid="doc-filename">{state.fileName}</span>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} className="gap-1">
                    <Upload className="h-3 w-3" />
                    {t('text_humanizer.doc_replace', { defaultValue: 'Replace' })}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setState(INITIAL)} className="gap-1">
                    <X className="h-3 w-3" />
                    {t('text_humanizer.doc_clear', { defaultValue: 'Clear' })}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="py-4 text-center">
                <FileText className="mx-auto mb-2 h-8 w-8 text-muted-foreground" aria-hidden="true" />
                <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} data-testid="doc-pick">
                  <Sparkles className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  {t('text_humanizer.doc_pick', { defaultValue: 'Choose a Word, PowerPoint, or PDF file' })}
                </Button>
                <p className="mt-2 text-xs text-muted-foreground">
                  {t('text_humanizer.doc_pick_help', {
                    defaultValue: 'or drop it here · DOCX, PPTX, PDF · up to 25 MB',
                  })}
                </p>
              </div>
            )}
            <input
              ref={fileRef}
              type="file"
              accept={DOC_UPLOAD_ACCEPT}
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFile(f);
                if (fileRef.current) fileRef.current.value = '';
              }}
              data-testid="doc-file"
            />
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' && state.errorCode ? (
        <DocErrorPanel errorCode={state.errorCode} errorMessage={state.errorMessage} planName={planName} />
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            {t('text_humanizer.doc_output_heading', { defaultValue: 'Result' })}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {state.status === 'done' && state.result && state.kind ? (
            <div data-testid="doc-output">
              <DocResultCard result={state.result} kind={state.kind} onDownload={handleDownload} />
            </div>
          ) : busy ? (
            <p className="text-sm text-muted-foreground" data-testid="doc-loading">{busyLabel}</p>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="doc-placeholder">
              {t('text_humanizer.doc_output_placeholder', {
                defaultValue: 'Upload a document to see the coverage preview and download the rebuilt file.',
              })}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
