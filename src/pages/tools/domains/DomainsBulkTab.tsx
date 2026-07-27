// Bulk tab — CSV-scale valuation (up to 5,000 domains), beyond the Lookup
// tab's 10-domain cap. Two-lane flow:
//   1. `POST /api/domains/bulk` (fyxel-backend) intakes the domain list into
//      an `export_records` row — checks the plan's row-count cap, dedupes,
//      returns invalid rows. Bills nothing itself.
//   2. `createJob` (`@/lib/mediaApi.ts`, tool `'valuation_bulk'`) on the node
//      media API actually enqueues the processing. The processor
//      (fyxel-processor's `valuationBulk.ts`) durably checkpoints progress
//      onto the SAME `export_records` row, so this tab polls the
//      fyxel-backend endpoint (`GET /api/domains/bulk/:id`), never the media
//      API, for status.
// When the media lane isn't configured (`isServerMediaAvailable()` false —
// e.g. `VITE_MEDIA_API_URL` unset in this environment), the export record
// still gets created but nothing will ever process it — shown as a calm
// "processing lane not configured" state rather than a spinner that never
// resolves.
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, RefreshCw, Upload } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';

import { useAuth } from '@/hooks/useAuth';
import { ApiError } from '@/lib/api';
import { createJob, getExportDownload, isServerMediaAvailable } from '@/lib/mediaApi';
import {
  getBulkStatus,
  submitBulkValuation,
  type BulkInvalidRow,
  type BulkJobStatus,
  type BulkProgress,
} from '@/lib/domainsApi';
import { parseBulkDomainsInput } from '@/lib/tools/domains-input';
import { captureProgramEvent } from '@/lib/analytics/program-events';
import { QuotaUpsellActions } from '@/components/tools/QuotaUpsellActions';

const UPSELL_CODES = new Set(['QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED', 'PLAN_GATE_REQUIRED']);
const POLL_MS = 3000;

type Phase = 'idle' | 'submitting' | 'lane_unavailable' | 'polling' | 'done' | 'failed' | 'error';

interface BulkState {
  phase: Phase;
  exportRecordId: string | null;
  rowCount: number | null;
  invalid: BulkInvalidRow[];
  reused: boolean;
  status: BulkJobStatus | null;
  progress: BulkProgress | null;
  errorCode: string | null;
  errorMessage: string | null;
}
const INITIAL: BulkState = {
  phase: 'idle',
  exportRecordId: null,
  rowCount: null,
  invalid: [],
  reused: false,
  status: null,
  progress: null,
  errorCode: null,
  errorMessage: null,
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function DomainsBulkTab() {
  const { t } = useTranslation('domains');
  const { getAuthToken } = useAuth();
  const [inputText, setInputText] = useState('');
  const [state, setState] = useState<BulkState>(INITIAL);
  const cancelledRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(
    () => () => {
      cancelledRef.current = true;
    },
    [],
  );

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file
    if (!file) return;
    try {
      const text = await file.text();
      setInputText(text);
      const parsed = parseBulkDomainsInput(text);
      toast.success(t('bulk.file_loaded', { name: file.name, count: parsed.totalCount }));
    } catch {
      toast.error(t('bulk.file_read_failed'));
    }
  }

  async function pollUntilTerminal(token: string, exportRecordId: string, rowCount: number, startedAt: number) {
    for (;;) {
      await sleep(POLL_MS);
      if (cancelledRef.current) return;
      let statusRes;
      try {
        statusRes = await getBulkStatus(token, exportRecordId);
      } catch {
        // Transient poll failure — keep trying on the next tick rather than
        // surfacing a scary error for a single dropped request.
        continue;
      }
      if (cancelledRef.current) return;
      setState((prev) => ({ ...prev, status: statusRes.status, progress: statusRes.progress }));

      if (statusRes.status === 'done') {
        setState((prev) => ({ ...prev, phase: 'done' }));
        captureProgramEvent('bulk_valuation_completed', {
          row_count: rowCount,
          duration_ms: Math.round(performance.now() - startedAt),
        });
        return;
      }
      if (statusRes.status === 'failed') {
        setState((prev) => ({ ...prev, phase: 'failed', errorMessage: statusRes.error }));
        captureProgramEvent('bulk_valuation_failed', { row_count: rowCount });
        return;
      }
      // queued / processing — keep polling.
    }
  }

  async function handleSubmit() {
    const parsed = parseBulkDomainsInput(inputText);
    if (parsed.items.length === 0 || state.phase === 'submitting') return;
    setState({ ...INITIAL, phase: 'submitting' });
    const startedAt = performance.now();
    captureProgramEvent('bulk_valuation_started', { row_count: parsed.items.length });
    try {
      const token = await getAuthToken();
      if (!token) {
        setState({ ...INITIAL, phase: 'error', errorCode: 'FORBIDDEN', errorMessage: null });
        return;
      }
      const idempotencyKey = crypto.randomUUID();
      const submitted = await submitBulkValuation(token, { domains: parsed.items, idempotency_key: idempotencyKey });

      if (!isServerMediaAvailable()) {
        setState({
          ...INITIAL,
          phase: 'lane_unavailable',
          exportRecordId: submitted.export_record_id,
          rowCount: submitted.row_count,
          invalid: submitted.invalid,
          reused: submitted.reused ?? false,
        });
        return;
      }

      try {
        await createJob(token, {
          tool: 'valuation_bulk',
          assetIds: [],
          params: { export_record_id: submitted.export_record_id, idempotency_key: idempotencyKey },
        });
      } catch (jobErr) {
        const message = jobErr instanceof Error ? jobErr.message : null;
        setState({
          ...INITIAL,
          phase: 'error',
          exportRecordId: submitted.export_record_id,
          rowCount: submitted.row_count,
          invalid: submitted.invalid,
          errorCode: jobErr instanceof ApiError ? jobErr.code : 'UNKNOWN',
          errorMessage: message,
        });
        captureProgramEvent('bulk_valuation_failed', { row_count: parsed.items.length });
        return;
      }

      setState({
        ...INITIAL,
        phase: 'polling',
        exportRecordId: submitted.export_record_id,
        rowCount: submitted.row_count,
        invalid: submitted.invalid,
        reused: submitted.reused ?? false,
        status: 'queued',
      });
      void pollUntilTerminal(token, submitted.export_record_id, submitted.row_count, startedAt);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      const message = err instanceof Error ? err.message : null;
      setState({ ...INITIAL, phase: 'error', errorCode: code, errorMessage: message });
      captureProgramEvent('bulk_valuation_failed', { row_count: parsed.items.length });
    }
  }

  async function handleDownload() {
    if (!state.exportRecordId) return;
    try {
      const token = await getAuthToken();
      if (!token) return;
      const dl = await getExportDownload(token, state.exportRecordId);
      window.open(dl.url, '_blank', 'noopener');
    } catch {
      toast.error(t('bulk.download_failed'));
    }
  }

  function handleReset() {
    setState(INITIAL);
    setInputText('');
  }

  const parsedCount = parseBulkDomainsInput(inputText).totalCount;
  const isLimitError = !!state.errorCode && UPSELL_CODES.has(state.errorCode);
  const isForbidden = state.errorCode === 'FORBIDDEN';
  const total = state.progress?.domains.length ?? state.rowCount ?? 0;
  const done = state.progress?.rows_done ?? 0;
  const errors = state.progress?.errors ?? 0;

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">{t('bulk.intro')}</p>

      {state.phase === 'idle' || state.phase === 'submitting' || state.phase === 'error' ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">{t('bulk.input_label')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="bulk-input" className="sr-only">
                {t('bulk.input_label')}
              </Label>
              <Textarea
                id="bulk-input"
                data-testid="bulk-input"
                rows={8}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={t('bulk.input_placeholder')}
                className="resize-y font-mono text-sm"
                spellCheck={false}
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground" data-testid="bulk-count-chip">
                  {t('bulk.count_chip', { count: parsedCount })}
                </span>
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.txt,text/csv,text/plain"
                    className="hidden"
                    data-testid="bulk-file-input"
                    onChange={(e) => void handleFile(e)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('bulk.file_cta')}
                  </Button>
                </div>
              </div>
            </div>
            <Button
              onClick={() => void handleSubmit()}
              disabled={parsedCount === 0 || state.phase === 'submitting'}
              size="lg"
              className="gap-2"
              data-testid="bulk-submit"
            >
              {state.phase === 'submitting' ? t('bulk.submit_running_cta') : t('bulk.submit_cta')}
            </Button>

            {state.phase === 'error' ? (
              isLimitError ? (
                <Alert data-testid="bulk-limit" className="border-primary/40 bg-primary/5">
                  <AlertTitle>{t('errors.limit_title')}</AlertTitle>
                  <AlertDescription className="space-y-3">
                    <QuotaUpsellActions errorCode={state.errorCode} />
                  </AlertDescription>
                </Alert>
              ) : isForbidden ? (
                <Alert data-testid="bulk-forbidden">
                  <AlertTitle>{t('errors.forbidden_title')}</AlertTitle>
                  <AlertDescription>{t('errors.forbidden_body')}</AlertDescription>
                </Alert>
              ) : (
                <Alert variant="destructive" data-testid="bulk-error">
                  <AlertTitle>{t('errors.unknown_title')}</AlertTitle>
                  {state.errorMessage ? (
                    <AlertDescription className="break-words font-mono text-xs">
                      {state.errorMessage}
                    </AlertDescription>
                  ) : null}
                </Alert>
              )
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {state.phase !== 'idle' && state.phase !== 'submitting' && state.phase !== 'error' && state.rowCount !== null ? (
        <Card data-testid="bulk-job-card">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
            <CardTitle className="text-lg">
              {t('bulk.submitted_summary', { count: state.rowCount })}
            </CardTitle>
            {state.status ? (
              <Badge variant={state.status === 'done' ? 'default' : state.status === 'failed' ? 'destructive' : 'secondary'}>
                {t(`bulk.status.${state.status}`)}
              </Badge>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-4">
            {state.reused ? <p className="text-xs text-muted-foreground">{t('bulk.reused_notice')}</p> : null}

            {state.phase === 'lane_unavailable' ? (
              <Alert data-testid="bulk-lane-unavailable">
                <AlertTitle>{t('bulk.lane_unavailable_title')}</AlertTitle>
                <AlertDescription>
                  {t('bulk.lane_unavailable_body', { id: state.exportRecordId ?? '' })}
                </AlertDescription>
              </Alert>
            ) : null}

            {state.phase === 'polling' || state.phase === 'done' || state.phase === 'failed' ? (
              <div className="space-y-2" data-testid="bulk-progress">
                <Progress value={total > 0 ? (done / total) * 100 : 0} className="h-2" />
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>{t('bulk.progress_label', { done, total })}</span>
                  {errors > 0 ? <span>{t('bulk.errors_label', { count: errors })}</span> : null}
                </div>
              </div>
            ) : null}

            {state.phase === 'failed' ? (
              <Alert variant="destructive" data-testid="bulk-job-failed">
                <AlertTitle>{t('bulk.status.failed')}</AlertTitle>
                {state.errorMessage ? (
                  <AlertDescription className="break-words font-mono text-xs">
                    {state.errorMessage}
                  </AlertDescription>
                ) : null}
              </Alert>
            ) : null}

            {state.invalid.length > 0 ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3">
                <p className="mb-1.5 text-sm font-medium text-destructive">
                  {t('bulk.invalid_heading', { count: state.invalid.length })}
                </p>
                <ul className="space-y-0.5">
                  {state.invalid.map((row, i) => (
                    <li key={`${row.input}-${i}`} className="text-xs text-muted-foreground">
                      {t('invalid.row', { input: row.input, reason: row.error })}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {state.phase === 'done' ? (
                <Button onClick={() => void handleDownload()} size="sm" className="gap-1.5" data-testid="bulk-download">
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('bulk.download_cta')}
                </Button>
              ) : null}
              <Button variant="outline" size="sm" className="gap-1.5" onClick={handleReset} data-testid="bulk-reset">
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {t('bulk.new_batch_cta')}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
