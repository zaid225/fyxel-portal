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
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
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

/**
 * Flat result the dialog consumes. Derived from the backend envelope, whose
 * `data` shape is `{ report: {...}, wasDeduped }` (see
 * nexvert-backend/src/routes/reports/index.ts — the 200/201 success branch).
 *
 * `wasDeduped` is load-bearing for the submission-feedback polish: the backend
 * returns 200 + the EXISTING report's reference when a duplicate lands inside
 * the dedupe window (PRD-16 §17), and 201 + a fresh reference on first insert.
 * The dialog branches its success toast on this flag so a duplicate reads
 * "You already reported this" instead of implying a new report was filed.
 */
export interface SubmitReportResponse {
  id: string;
  reference: string;
  status: string;
  created_at: string;
  /** True when the backend returned an existing report (dedupe hit, HTTP 200). */
  wasDeduped: boolean;
}

/** Raw backend envelope for POST /api/reports. */
interface RawReportEnvelope {
  success: true;
  data: {
    report: {
      id: string;
      reference: string;
      kind: string;
      reason: string;
      status: string;
      attachment_url: string | null;
      created_at: string;
    };
    wasDeduped: boolean;
  };
}

export function useSubmitReport(): UseMutationResult<
  SubmitReportResponse,
  ApiError,
  SubmitReportInput
> {
  const { getToken } = useClerkAuth();
  return useMutation<SubmitReportResponse, ApiError, SubmitReportInput>({
    mutationFn: async (input) => {
      // Attach the Clerk token when signed in so the report is associated with
      // the user (`tool_reports.user_id`) and shows up in their /reports page.
      // The endpoint is anonymous-friendly (optionalClerkAuth), so a signed-out
      // user still submits — just without an owner. THIS WAS THE BUG: without a
      // token, a signed-in user's reports were stored anonymously and never
      // appeared in "My reports" (which filters by user_id).
      const token = await getToken();
      const res = await api.post<RawReportEnvelope>(
        '/api/reports',
        input,
        token ? { token } : undefined,
      );
      const { report, wasDeduped } = res.data;
      return {
        id: report.id,
        reference: report.reference,
        status: report.status,
        created_at: report.created_at,
        wasDeduped,
      };
    },
  });
}
