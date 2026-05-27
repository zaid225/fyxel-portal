// useFeedback (T-108, Batch 03 Slot 1).
//
// TanStack Mutation wrapper for POST /api/feedback. Pulls the Clerk token
// via useAuth, captures page context (URL, route, browser info) automatically.

import { useMutation } from '@tanstack/react-query';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { api, ApiError } from '@/lib/api';

export type FeedbackType =
  | 'bug'
  | 'feature_request'
  | 'support'
  | 'abuse'
  | 'billing_issue'
  | 'tool_output_issue'
  | 'account_issue'
  | 'other';

export interface SubmitFeedbackInput {
  type: FeedbackType;
  title: string;
  description: string;
  related_tool_slug?: string;
  notify_user_on_update?: boolean;
}

export interface FeedbackTicket {
  id: string;
  type: FeedbackType;
  status: string;
  priority: string;
  title: string;
  created_at: string;
}

function captureBrowserInfo(): Record<string, unknown> {
  if (typeof window === 'undefined') return {};
  return {
    userAgent: navigator.userAgent,
    locale: navigator.language,
    platform: navigator.platform,
    viewport: { width: window.innerWidth, height: window.innerHeight },
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}

export function useFeedbackMutation() {
  const { getToken } = useClerkAuth();
  return useMutation<FeedbackTicket, ApiError, SubmitFeedbackInput>({
    mutationFn: async (input) => {
      const token = await getToken();
      const body = {
        ...input,
        source_url: typeof window !== 'undefined' ? window.location.href : undefined,
        source_route: typeof window !== 'undefined' ? window.location.pathname : undefined,
        browser_info: captureBrowserInfo(),
      };
      const res = await api.post<{ success: true; data: FeedbackTicket }>('/api/feedback', body, { token });
      return res.data;
    },
  });
}
