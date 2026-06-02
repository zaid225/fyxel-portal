// useSubmitReport — POST /api/reports (T-258 / PRD-16 §10.1).
//
// Mirrors the backend submit-report contract from
// `nexvert-backend/src/routes/reports/index.ts`. Honors:
//   - honeypot field `hp_company` (caller MUST send an empty string; bots
//     that fill any value get a 451 from the server)
//   - reason × kind allow-map (see reason-policy.ts on backend)
//
// Anonymous-friendly: backend allows tool_bug + abuse + copyright + security
// without auth (PRD-16 §11.2 default policy).

import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type { ReportKind } from '@/hooks/useMyReports';

// Canonical reason set — mirrors `nexvert-backend/src/db/schema.ts#reportReasonEnum`
// (the auth source of truth). `useMyReports.ReportReason` is the LEGACY list
// (T-259 pre-PRD-16 alignment) and is intentionally not reused here so
// submit + list code can evolve independently. Backend isAllowedCombo()
// validates the (kind, reason) pair on POST.
export type ReportReason =
  | 'bug'
  | 'incorrect_output'
  | 'performance'
  | 'feature_request'
  | 'inappropriate'
  | 'copyright'
  | 'security'
  | 'spam'
  | 'billing_question'
  | 'account_issue'
  | 'feedback_positive'
  | 'feedback_negative'
  | 'other';

export interface SubmitReportInput {
  kind: ReportKind;
  reason: ReportReason;
  description: string;
  /** Owner-only contact for status updates. Optional for anonymous. */
  email?: string;
  /** Targets a specific tool/entity. */
  entity_type?: 'tool' | 'comment' | 'user';
  entity_id?: string;
  tool_slug?: string;
  /** Optional R2 attachment key produced by /api/reports/upload-attachment. */
  attachment_key?: string;
  /** Honeypot — MUST be an empty string. */
  hp_company: '';
}

export interface SubmitReportResponse {
  id: string;
  reference: string;
  status: 'open';
  created_at: string;
}

export function useSubmitReport(): UseMutationResult<
  SubmitReportResponse,
  ApiError,
  SubmitReportInput
> {
  return useMutation<SubmitReportResponse, ApiError, SubmitReportInput>({
    mutationFn: async (input) => {
      const res = await api.post<{ success: true; data: SubmitReportResponse }>(
        '/api/reports',
        input,
      );
      return res.data;
    },
  });
}
