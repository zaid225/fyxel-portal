// ReportToolDialog — T-258 / PRD-16 §8.
//
// Modal dialog for submitting a `tool_bug` report against the active tool.
//
// Contract:
//   - Submits POST /api/reports with { kind: 'tool_bug', reason, description,
//     email?, tool_slug, hp_company: '' }
//   - Anonymous-friendly (backend allows tool_bug without auth)
//   - Honors the static reason×kind allow-map: tool_bug → { bug,
//     incorrect_output, performance, feature_request, other }
//   - On success: shows the reference id ("NX-RP-…") and a close button
//   - All copy via `t('reports.report_dialog.*')`

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth as useClerkAuth, useUser } from '@clerk/clerk-react';
import { Flag, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { useSubmitReport, type SubmitReportInput, type ReportReason } from '@/hooks/useSubmitReport';

interface ReportToolDialogProps {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  toolSlug: string;
  toolName: string;
}

// Reasons allowed for kind='tool_bug' per backend reason-policy.ts.
const REASONS: { value: ReportReason; labelKey: string; defaultLabel: string }[] = [
  { value: 'bug', labelKey: 'reports.report_dialog.reason_bug', defaultLabel: 'Something is broken' },
  { value: 'incorrect_output', labelKey: 'reports.report_dialog.reason_incorrect', defaultLabel: 'Wrong / unexpected output' },
  { value: 'performance', labelKey: 'reports.report_dialog.reason_performance', defaultLabel: 'Too slow / hangs' },
  { value: 'feature_request', labelKey: 'reports.report_dialog.reason_feature', defaultLabel: 'Feature request' },
  { value: 'other', labelKey: 'reports.report_dialog.reason_other', defaultLabel: 'Other' },
];

const MIN_DESCRIPTION = 20;
const MAX_DESCRIPTION = 2000;

export function ReportToolDialog({ open, onOpenChange, toolSlug, toolName }: ReportToolDialogProps) {
  // `reports` is the default namespace for this dialog's copy; `errors` is
  // loaded too so backend error codes (429 → RATE_LIMIT_EXCEEDED, etc.) resolve
  // against the eager-loaded errors.json rather than silently echoing the code.
  const { t } = useTranslation(['reports', 'errors']);
  const { isSignedIn } = useClerkAuth();
  const { user } = useUser();

  const [reason, setReason] = useState<ReportReason>('bug');
  const [description, setDescription] = useState('');
  const [email, setEmail] = useState(user?.primaryEmailAddress?.emailAddress ?? '');
  const [reference, setReference] = useState<string | null>(null);

  const submit = useSubmitReport();
  const isBusy = submit.isPending;

  function resetForm(): void {
    setReason('bug');
    setDescription('');
    setEmail(user?.primaryEmailAddress?.emailAddress ?? '');
    setReference(null);
    submit.reset();
  }

  function handleOpenChange(next: boolean): void {
    if (!next) resetForm();
    onOpenChange(next);
  }

  async function handleSubmit(): Promise<void> {
    if (description.trim().length < MIN_DESCRIPTION) {
      toast.error(
        t('report_dialog.description_min', {
          defaultValue: 'Please add at least {min} characters of detail.',
          min: MIN_DESCRIPTION,
        }),
      );
      return;
    }
    const input: SubmitReportInput = {
      kind: 'tool_bug',
      reason,
      description: description.trim(),
      tool_slug: toolSlug,
      entity_type: 'tool',
      hp_company: '',
      ...(email.trim().length > 0 ? { email: email.trim() } : {}),
    };
    try {
      const result = await submit.mutateAsync(input);
      setReference(result.reference);
      if (result.wasDeduped) {
        // Backend returned an existing report (HTTP 200, dedupe window) — say so
        // with its reference rather than implying a fresh report was filed.
        toast.info(
          t('report_dialog.already_reported', {
            defaultValue: 'You already reported this — reference {reference}',
            reference: result.reference,
          }),
        );
      } else {
        toast.success(t('report_dialog.success', { defaultValue: 'Report submitted' }));
      }
    } catch (err) {
      const status = (err as { status?: number } | undefined)?.status;
      const code = (err as { code?: string } | undefined)?.code;
      // Rate-limit (429) — surface the dedicated copy instead of a generic
      // failure so the user knows to wait rather than retry immediately.
      if (status === 429 || code === 'RATE_LIMIT_EXCEEDED') {
        toast.error(
          t('RATE_LIMIT_EXCEEDED', {
            ns: 'errors',
            defaultValue: "You're going a little too fast. Please wait a moment and try again.",
          }),
        );
        return;
      }
      toast.error(t(code ?? 'TOOL_RUN_FAILED', { ns: 'errors', defaultValue: code ?? 'TOOL_RUN_FAILED' }));
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-[480px]" data-testid="report-tool-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Flag className="h-4 w-4" aria-hidden="true" />
            {t('report_dialog.title', { defaultValue: 'Report an issue with this tool' })}
          </DialogTitle>
          <DialogDescription>
            {t('report_dialog.subtitle', {
              defaultValue: 'Help us fix {toolName}. We review every report.',
              toolName,
            })}
          </DialogDescription>
        </DialogHeader>

        {reference !== null ? (
          <div className="space-y-3" data-testid="report-tool-success">
            <p className="text-sm">
              {t('report_dialog.thanks', { defaultValue: 'Thanks — your report is filed.' })}
            </p>
            <div className="rounded-md border bg-muted/30 px-3 py-2 font-mono text-xs">
              <span className="text-muted-foreground">
                {t('report_dialog.reference_label', { defaultValue: 'Reference:' })}{' '}
              </span>
              <span className="font-semibold" data-testid="report-tool-reference">{reference}</span>
            </div>
            <p className="text-xs text-muted-foreground">
              {isSignedIn
                ? t('report_dialog.signed_in_followup', {
                    defaultValue: "You can track this report at /reports. We'll email you when status changes.",
                  })
                : t('report_dialog.anon_followup', {
                    defaultValue: 'Save the reference above so you can quote it when contacting support.',
                  })}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="report-reason">
                {t('report_dialog.reason_label', { defaultValue: 'What went wrong?' })}
              </Label>
              <Select value={reason} onValueChange={(v) => setReason(v as ReportReason)}>
                <SelectTrigger id="report-reason" data-testid="report-tool-reason">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REASONS.map((r) => (
                    <SelectItem key={r.value} value={r.value}>
                      {t(r.labelKey, { defaultValue: r.defaultLabel })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="report-description">
                {t('report_dialog.description_label', { defaultValue: 'Describe the issue' })}
              </Label>
              <Textarea
                id="report-description"
                data-testid="report-tool-description"
                rows={5}
                maxLength={MAX_DESCRIPTION}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('report_dialog.description_placeholder', {
                  defaultValue: 'Steps to reproduce, expected vs actual, and any error messages.',
                })}
                className="resize-y"
              />
              <p className="text-xs text-muted-foreground" data-testid="report-tool-count">
                {description.trim().length} / {MAX_DESCRIPTION}
              </p>
            </div>

            {!isSignedIn ? (
              <div className="space-y-1.5">
                <Label htmlFor="report-email">
                  {t('report_dialog.email_label', { defaultValue: 'Email (optional)' })}
                </Label>
                <Input
                  id="report-email"
                  data-testid="report-tool-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t('report_dialog.email_placeholder', { defaultValue: 'you@example.com' })}
                />
                <p className="text-xs text-muted-foreground">
                  {t('report_dialog.email_hint', {
                    defaultValue: 'Optional — receive status updates by email.',
                  })}
                </p>
              </div>
            ) : null}
          </div>
        )}

        <DialogFooter>
          {reference !== null ? (
            <Button onClick={() => handleOpenChange(false)} data-testid="report-tool-close">
              {t('report_dialog.close', { defaultValue: 'Close' })}
            </Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => handleOpenChange(false)} disabled={isBusy}>
                {t('report_dialog.cancel', { defaultValue: 'Cancel' })}
              </Button>
              <Button
                onClick={handleSubmit}
                disabled={isBusy || description.trim().length < MIN_DESCRIPTION}
                data-testid="report-tool-submit"
                className="gap-2"
              >
                {isBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                {t('report_dialog.submit', { defaultValue: 'Submit report' })}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
