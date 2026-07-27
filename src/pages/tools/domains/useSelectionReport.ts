// Shared "combined report" pipeline for an arbitrary domain list — used by
// BOTH the Lookup tab's multi-select toolbar (checked table rows) and the
// Deep Report dialog's Export action (a single domain). Both submit to the
// SAME `POST /api/domains/report` endpoint, so this hook owns the full
// intake -> createJob -> poll -> download dance once instead of twice.
// Reuses `useExportJobPoll` for the poll+download mechanics it already
// shares with the Bulk tab and the portfolio PDF report button — this hook
// only adds the `/report` intake call + local phase state on top.
import { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { ApiError } from '@/lib/api';
import { createJob, isServerMediaAvailable } from '@/lib/mediaApi';
import {
  requestSelectionReport,
  type BulkInvalidRow,
  type BulkJobStatus,
  type ReportFormat,
} from '@/lib/domainsApi';
import { useExportJobPoll } from './useExportJobPoll';

export type SelectionReportPhase =
  | 'idle'
  | 'submitting'
  | 'lane_unavailable'
  | 'polling'
  | 'done'
  | 'failed'
  | 'error';

export interface SelectionReportState {
  phase: SelectionReportPhase;
  exportRecordId: string | null;
  status: BulkJobStatus | null;
  validCount: number | null;
  invalid: BulkInvalidRow[];
  errorCode: string | null;
  errorMessage: string | null;
}

const INITIAL: SelectionReportState = {
  phase: 'idle',
  exportRecordId: null,
  status: null,
  validCount: null,
  invalid: [],
  errorCode: null,
  errorMessage: null,
};

export function useSelectionReport() {
  const { getAuthToken } = useAuth();
  const { poll, download } = useExportJobPoll();
  const [state, setState] = useState<SelectionReportState>(INITIAL);

  async function generate(domains: string[], format: ReportFormat) {
    if (state.phase === 'submitting' || state.phase === 'polling') return;
    setState({ ...INITIAL, phase: 'submitting' });
    try {
      const token = await getAuthToken();
      if (!token) {
        setState({ ...INITIAL, phase: 'error', errorCode: 'FORBIDDEN' });
        return;
      }
      const idempotencyKey = crypto.randomUUID();
      const submitted = await requestSelectionReport(token, { domains, format, idempotency_key: idempotencyKey });

      if (!isServerMediaAvailable()) {
        setState({
          ...INITIAL,
          phase: 'lane_unavailable',
          exportRecordId: submitted.export_record_id,
          validCount: submitted.valid_count,
          invalid: submitted.invalid,
        });
        return;
      }

      try {
        await createJob(token, {
          tool: 'report_pdf',
          assetIds: [],
          params: { export_record_id: submitted.export_record_id, idempotency_key: idempotencyKey },
        });
      } catch (jobErr) {
        setState({
          ...INITIAL,
          phase: 'error',
          exportRecordId: submitted.export_record_id,
          validCount: submitted.valid_count,
          invalid: submitted.invalid,
          errorCode: jobErr instanceof ApiError ? jobErr.code : 'UNKNOWN',
          errorMessage: jobErr instanceof Error ? jobErr.message : null,
        });
        return;
      }

      setState({
        ...INITIAL,
        phase: 'polling',
        exportRecordId: submitted.export_record_id,
        validCount: submitted.valid_count,
        invalid: submitted.invalid,
        status: 'queued',
      });
      void poll(submitted.export_record_id, (res) => {
        setState((prev) => ({ ...prev, status: res.status }));
        if (res.status === 'done') {
          setState((prev) => ({ ...prev, phase: 'done' }));
        } else if (res.status === 'failed') {
          setState((prev) => ({ ...prev, phase: 'failed', errorMessage: res.error }));
        }
      });
    } catch (err) {
      setState({
        ...INITIAL,
        phase: 'error',
        errorCode: err instanceof ApiError ? err.code : 'UNKNOWN',
        errorMessage: err instanceof Error ? err.message : null,
      });
    }
  }

  async function downloadReport(): Promise<void> {
    if (!state.exportRecordId) return;
    await download(state.exportRecordId);
  }

  function reset() {
    setState(INITIAL);
  }

  return { state, generate, downloadReport, reset };
}
