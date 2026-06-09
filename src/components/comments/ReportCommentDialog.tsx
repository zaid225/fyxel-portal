// ReportCommentDialog — T-258 / PRD-13 §9.7.
//
// Modal for flagging a single comment into the unified reports queue. Modeled
// on <ReportToolDialog> (src/components/tools/ReportToolDialog.tsx) so the two
// report surfaces share UX + structure, but bound to the comment-report
// contract instead of the tool-bug one:
//
//   - Submits POST /api/comments/:id/report with { reason, description? } via
//     useReportComment() (clerkAuth REQUIRED — the caller in <CommentItem>
//     gates anonymous viewers behind a sign-in toast before opening this).
//   - Reasons are the backend's closed COMMENT_REPORT_REASONS enum
//     (spam | abuse | off_topic | illegal | other).
//   - description is OPTIONAL (a one-tap "spam" flag shouldn't force typing).
//     When present the backend enforces 2..2000 chars after trim, so the
//     dialog mirrors that floor with an inline guard.
//   - On success: shows the returned reference, fires a "Reported — reference"
//     toast, and the caller marks the comment reported-in-session so the Report
//     affordance hides.
//   - Feedback polish: a 429 surfaces t('errors.RATE_LIMIT_EXCEEDED') rather
//     than a generic failure; a 409 (already-open report) surfaces a neutral
//     "already reported" message. All other codes fall through to
//     t('errors.<CODE>').
//   - All copy via t('comments.report.*') / t('errors.*').

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Flag, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { useReportComment, type CommentReportReason } from '@/hooks/useComments';

interface ReportCommentDialogProps {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  commentId: string;
  /** Author display name — interpolated into the dialog subtitle for context. */
  authorName?: string | null;
  /** Called once a report is accepted (201) so the parent can hide the Report
   *  affordance for this comment for the rest of the session. */
  onReported?: (commentId: string) => void;
}

// Reasons allowed for a comment report — mirrors the backend
// COMMENT_REPORT_REASONS closed enum. A value outside this set would 400
// against the strict ReportCommentSchema.
const REASONS: { value: CommentReportReason; labelKey: string; defaultLabel: string }[] = [
  { value: 'spam', labelKey: 'report.reason_spam', defaultLabel: 'Spam or misleading' },
  { value: 'abuse', labelKey: 'report.reason_abuse', defaultLabel: 'Harassment or abuse' },
  { value: 'off_topic', labelKey: 'report.reason_off_topic', defaultLabel: 'Off-topic' },
  { value: 'illegal', labelKey: 'report.reason_illegal', defaultLabel: 'Illegal or infringing content' },
  { value: 'other', labelKey: 'report.reason_other', defaultLabel: 'Something else' },
];

// Backend floor when a description is supplied (ReportCommentSchema → 2..2000
// after trim). The field stays optional; this only bounds a non-empty value.
const MIN_DESCRIPTION = 2;
const MAX_DESCRIPTION = 2000;

export function ReportCommentDialog({
  open,
  onOpenChange,
  commentId,
  authorName,
  onReported,
}: ReportCommentDialogProps) {
  const { t } = useTranslation(['comments', 'errors']);

  const [reason, setReason] = useState<CommentReportReason>('spam');
  const [description, setDescription] = useState('');
  const [reference, setReference] = useState<string | null>(null);

  const report = useReportComment();
  const isBusy = report.isPending;

  // A non-empty description must clear the backend floor; an empty one is fine
  // (the hook omits the key entirely so the optional field validates).
  const trimmedLen = description.trim().length;
  const descriptionInvalid = trimmedLen > 0 && trimmedLen < MIN_DESCRIPTION;

  function resetForm(): void {
    setReason('spam');
    setDescription('');
    setReference(null);
    report.reset();
  }

  function handleOpenChange(next: boolean): void {
    if (!next) resetForm();
    onOpenChange(next);
  }

  async function handleSubmit(): Promise<void> {
    if (descriptionInvalid) {
      toast.error(
        t('comments:report.description_min', {
          defaultValue: 'Add at least {min} characters, or leave the detail blank.',
          min: MIN_DESCRIPTION,
        }),
      );
      return;
    }
    try {
      const res = await report.mutateAsync({
        commentId,
        reason,
        description: description.trim().length > 0 ? description.trim() : undefined,
      });
      const ref = res.data.reference;
      setReference(ref);
      onReported?.(commentId);
      toast.success(
        t('comments:report.success', {
          defaultValue: 'Reported — reference {reference}',
          reference: ref,
        }),
      );
    } catch (err) {
      const status = (err as { status?: number } | undefined)?.status;
      const code = (err as { code?: string } | undefined)?.code;

      // Rate-limit (429) — surface the dedicated copy, never a generic error.
      if (status === 429 || code === 'RATE_LIMIT_EXCEEDED') {
        toast.error(
          t('errors:RATE_LIMIT_EXCEEDED', {
            defaultValue: "You're going a little too fast. Please wait a moment and try again.",
          }),
        );
        return;
      }

      // Already-reported (409 / dedupe). The comment route does not return the
      // existing reference on a conflict, so surface a neutral "already
      // reported" message rather than implying a new report was filed.
      if (status === 409 || code === 'CONFLICT' || code === 'DUPLICATE_ENTRY') {
        toast.info(
          t('comments:report.already_reported', {
            defaultValue: 'You already reported this comment. Our team is reviewing it.',
          }),
        );
        handleOpenChange(false);
        return;
      }

      toast.error(
        t(`errors:${code ?? 'UNKNOWN'}`, {
          defaultValue: t('errors:UNKNOWN', {
            defaultValue: 'Something went wrong. Please try again.',
          }),
        }),
      );
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-[480px]" data-testid="report-comment-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Flag className="h-4 w-4" aria-hidden="true" />
            {t('comments:report.title', { defaultValue: 'Report this comment' })}
          </DialogTitle>
          <DialogDescription>
            {authorName
              ? t('comments:report.subtitle_named', {
                  defaultValue: "Tell us what's wrong with {author}'s comment. We review every report.",
                  author: authorName,
                })
              : t('comments:report.subtitle', {
                  defaultValue: "Tell us what's wrong with this comment. We review every report.",
                })}
          </DialogDescription>
        </DialogHeader>

        {reference !== null ? (
          <div className="space-y-3" data-testid="report-comment-success">
            <p className="text-sm">
              {t('comments:report.thanks', { defaultValue: 'Thanks — your report is filed.' })}
            </p>
            <div className="rounded-md border bg-muted/30 px-3 py-2 font-mono text-xs">
              <span className="text-muted-foreground">
                {t('comments:report.reference_label', { defaultValue: 'Reference:' })}{' '}
              </span>
              <span className="font-semibold" data-testid="report-comment-reference">{reference}</span>
            </div>
            <p className="text-xs text-muted-foreground">
              {t('comments:report.followup', {
                defaultValue: "Save this reference so you can quote it if you contact support. We'll act on the report after review.",
              })}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="report-comment-reason">
                {t('comments:report.reason_label', { defaultValue: "What's wrong?" })}
              </Label>
              <Select value={reason} onValueChange={(v) => setReason(v as CommentReportReason)}>
                <SelectTrigger id="report-comment-reason" data-testid="report-comment-reason">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REASONS.map((r) => (
                    <SelectItem key={r.value} value={r.value}>
                      {t(`comments:${r.labelKey}`, { defaultValue: r.defaultLabel })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="report-comment-description">
                {t('comments:report.description_label', { defaultValue: 'Add detail (optional)' })}
              </Label>
              <Textarea
                id="report-comment-description"
                data-testid="report-comment-description"
                rows={4}
                maxLength={MAX_DESCRIPTION}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('comments:report.description_placeholder', {
                  defaultValue: 'Anything that helps us understand the problem (optional).',
                })}
                className="resize-y"
                aria-invalid={descriptionInvalid}
              />
              <p className="text-xs text-muted-foreground" data-testid="report-comment-count">
                {trimmedLen} / {MAX_DESCRIPTION}
              </p>
            </div>
          </div>
        )}

        <DialogFooter>
          {reference !== null ? (
            <Button onClick={() => handleOpenChange(false)} data-testid="report-comment-close">
              {t('comments:report.close', { defaultValue: 'Close' })}
            </Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => handleOpenChange(false)} disabled={isBusy}>
                {t('comments:report.cancel', { defaultValue: 'Cancel' })}
              </Button>
              <Button
                onClick={handleSubmit}
                disabled={isBusy || descriptionInvalid}
                data-testid="report-comment-submit"
                className="gap-2"
              >
                {isBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                {t('comments:report.submit', { defaultValue: 'Submit report' })}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
