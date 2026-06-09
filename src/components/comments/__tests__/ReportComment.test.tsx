// Tests for the comment "Report" affordance + <ReportCommentDialog>
// (T-258 / PRD-13 §9.7).
//
// Pins
//   1. Report action is HIDDEN on the viewer's own comment.
//   2. Report action is SHOWN on comments the viewer does not own (signed-in).
//   3. Anonymous click → sign-in prompt toast, dialog never opens.
//   4. Submitting the dialog calls POST /api/comments/:id/report via the hook.
//   5. Success (201) shows the reference + a "Reported — reference …" toast and
//      hides the Report affordance for the rest of the session.
//   6. A 429 surfaces the RATE_LIMIT_EXCEEDED copy, not a generic error.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

// ─── Mock sonner so we can assert which toast variant fired ──────────────
const toastMock = vi.hoisted(() => ({
  info: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: toastMock }));

// ─── Mock the report mutation hook at the module boundary ────────────────
const reportMock = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  reset: vi.fn(),
  isPending: false as boolean,
}));
vi.mock('@/hooks/useComments', async () => {
  const actual = await vi.importActual<typeof import('@/hooks/useComments')>('@/hooks/useComments');
  return {
    ...actual,
    useReportComment: () => reportMock,
  };
});

import { CommentItem } from '@/components/comments/CommentItem';
import { ReportCommentDialog } from '@/components/comments/ReportCommentDialog';
import type { CommentRecord } from '@/hooks/useComments';
import { ApiError } from '@/lib/api';
import commentsEn from '../../../../public/locales/en-US/comments.json';
import errorsEn from '../../../../public/locales/en-US/errors.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['comments', 'errors'],
    defaultNS: 'comments',
    resources: { 'en-US': { comments: commentsEn, errors: errorsEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

function makeComment(over: Partial<CommentRecord> = {}): CommentRecord {
  return {
    id: 'c1',
    toolId: 't1',
    parentId: null,
    author: { id: 'u-author', displayName: 'Grace Hopper', avatarUrl: null, role: 'user' },
    bodyMd: 'hello',
    renderedHtml: '<p>hello</p>',
    status: 'visible',
    isPinned: false,
    pinnedOrder: null,
    likeCount: 0,
    replyCount: 0,
    isLikedByMe: false,
    editedAt: null,
    editCount: 0,
    createdAt: new Date().toISOString(),
    ...over,
  };
}

function renderItem(props: Partial<React.ComponentProps<typeof CommentItem>> = {}) {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <CommentItem
        comment={makeComment()}
        isSignedIn
        currentUserId="u-viewer"
        {...props}
      />
    </I18nextProvider>,
  );
}

function renderDialog(props: Partial<React.ComponentProps<typeof ReportCommentDialog>> = {}) {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <ReportCommentDialog
        open
        onOpenChange={() => {}}
        commentId="c1"
        authorName="Grace Hopper"
        {...props}
      />
    </I18nextProvider>,
  );
}

beforeEach(() => {
  toastMock.info.mockClear();
  toastMock.success.mockClear();
  toastMock.error.mockClear();
  reportMock.mutateAsync.mockReset();
  reportMock.reset.mockClear();
  reportMock.isPending = false;
});

describe('CommentItem — Report affordance', () => {
  it('hides the Report action on the viewer’s own comment', () => {
    renderItem({
      comment: makeComment({ author: { id: 'u-viewer', displayName: 'Me', avatarUrl: null, role: 'user' } }),
      currentUserId: 'u-viewer',
    });
    expect(screen.queryByTestId('comment-c1-report')).toBeNull();
  });

  it('shows the Report action on a comment the viewer does not own', () => {
    renderItem({ currentUserId: 'u-viewer' });
    expect(screen.getByTestId('comment-c1-report')).toBeInTheDocument();
  });

  it('prompts anonymous viewers to sign in and does not open the dialog', () => {
    renderItem({ isSignedIn: false, currentUserId: null });
    fireEvent.click(screen.getByTestId('comment-c1-report'));
    expect(toastMock.info).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('report-comment-dialog')).toBeNull();
  });

  it('opens the dialog for signed-in non-owners', () => {
    renderItem({ currentUserId: 'u-viewer' });
    fireEvent.click(screen.getByTestId('comment-c1-report'));
    expect(screen.getByTestId('report-comment-dialog')).toBeInTheDocument();
  });
});

describe('ReportCommentDialog — submission', () => {
  it('calls the report endpoint with the selected reason and shows the reference + toast on success', async () => {
    reportMock.mutateAsync.mockResolvedValue({
      success: true,
      data: { reportId: 'r1', reference: 'AB12CD34EF56' },
    });
    const onReported = vi.fn();
    renderDialog({ onReported });

    fireEvent.click(screen.getByTestId('report-comment-submit'));

    await waitFor(() => {
      expect(reportMock.mutateAsync).toHaveBeenCalledWith({
        commentId: 'c1',
        reason: 'spam',
        description: undefined,
      });
    });
    // Reference surfaced in the success panel.
    expect(await screen.findByTestId('report-comment-reference')).toHaveTextContent('AB12CD34EF56');
    // Toast carries the reference.
    expect(toastMock.success).toHaveBeenCalledTimes(1);
    expect(toastMock.success.mock.calls[0][0]).toContain('AB12CD34EF56');
    // Parent notified so it can hide the affordance.
    expect(onReported).toHaveBeenCalledWith('c1');
  });

  it('surfaces the rate-limit copy on a 429 instead of a generic error', async () => {
    reportMock.mutateAsync.mockRejectedValue(
      new ApiError(429, 'RATE_LIMIT_EXCEEDED', 'rate limited'),
    );
    renderDialog();

    fireEvent.click(screen.getByTestId('report-comment-submit'));

    await waitFor(() => {
      expect(toastMock.error).toHaveBeenCalledTimes(1);
    });
    expect(toastMock.error.mock.calls[0][0]).toContain(errorsEn.RATE_LIMIT_EXCEEDED);
    // No success panel on a failed submit.
    expect(screen.queryByTestId('report-comment-reference')).toBeNull();
  });
});
