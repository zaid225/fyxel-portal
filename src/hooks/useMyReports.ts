// useMyReports — paginated list of the signed-in user's submitted reports
// (T-259, PRD-16 §10.3).
//
// Backend mount: GET /api/me/reports?page&limit&status&kind
// Anonymous users skip the query (returns empty); signed-in users see their
// own reports across all kinds (tool_bug, abuse, copyright, security,
// feedback, etc.).

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { api, ApiError } from '@/lib/api';

// Mirror of `ReportRecord` from nexvert-backend/src/services/reports/index.ts.
// Backend is canonical for the shape — adding a field there requires updating
// this interface in the same PR.
export type ReportKind =
  | 'tool_bug'
  | 'abuse'
  | 'copyright'
  | 'security'
  | 'feedback'
  | 'inappropriate_content'
  | 'spam'
  | 'other';

export type ReportReason =
  | 'broken_tool'
  | 'wrong_output'
  | 'crash'
  | 'spam'
  | 'harassment'
  | 'hate_speech'
  | 'csam'
  | 'dmca'
  | 'security_vuln'
  | 'other';

export type ReportStatus =
  | 'open'
  | 'in_review'
  | 'resolved'
  | 'dismissed'
  | 'duplicate';

export interface ReportToolSummary {
  id: string;
  slug: string;
  name: string;
  category_slug: string;
  category_name: string;
}

export interface MyReportRow {
  id: string;
  reference: string;
  kind: ReportKind;
  reason: ReportReason;
  status: ReportStatus;
  description: string;
  email: string | null;
  tool: ReportToolSummary | null;
  entity_id: string | null;
  entity_type: string | null;
  attachment_url: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  resolution_note: string | null;
  duplicate_of_id: string | null;
}

export interface MyReportsPagination {
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface MyReportsResponse {
  success: true;
  data: {
    reports: MyReportRow[];
    pagination: MyReportsPagination;
  };
}

export interface MyReportsQuery {
  page?: number;
  limit?: number;
  status?: ReportStatus;
  kind?: ReportKind;
}

export const MY_REPORTS_QUERY_KEY = ['my-reports'] as const;

function buildQueryString(q: MyReportsQuery): string {
  const params = new URLSearchParams();
  if (q.page !== undefined) params.set('page', String(q.page));
  if (q.limit !== undefined) params.set('limit', String(q.limit));
  if (q.status) params.set('status', q.status);
  if (q.kind) params.set('kind', q.kind);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

/** List of the signed-in user's submitted reports. Skips the query when
 *  anonymous (returns empty data envelope with default pagination). */
export function useMyReports(
  query: MyReportsQuery = {},
): UseQueryResult<MyReportsResponse, ApiError> {
  const { isSignedIn, getToken } = useClerkAuth();
  return useQuery<MyReportsResponse, ApiError>({
    queryKey: [...MY_REPORTS_QUERY_KEY, query],
    enabled: !!isSignedIn,
    queryFn: async ({ signal }) => {
      const token = await getToken();
      return api.get<MyReportsResponse>(
        `/api/me/reports${buildQueryString(query)}`,
        { token, signal },
      );
    },
    staleTime: 30_000,
    retry: (failureCount, error) =>
      error instanceof ApiError && (error.status === 401 || error.status === 403)
        ? false
        : failureCount < 1,
  });
}
