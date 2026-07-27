// Multi-select combined-report toolbar for the Lookup tab. Shown once ≥1
// row is checked in `DomainsResultsTable`. Drives the SAME
// intake -> createJob -> poll -> download pipeline as the Bulk tab and the
// portfolio PDF report button, via the shared `useSelectionReport` hook
// (which itself reuses `useExportJobPoll`) — this component only owns the
// format-choice UI and the "N selected" toolbar chrome.
import { useTranslation } from 'react-i18next';
import { Download, FileText } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { QuotaUpsellActions } from '@/components/tools/QuotaUpsellActions';
import type { ReportFormat } from '@/lib/domainsApi';
import { useSelectionReport } from './useSelectionReport';

const UPSELL_CODES = new Set(['QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED', 'PLAN_GATE_REQUIRED']);

export interface SelectionReportBarProps {
  selectedDomains: string[];
  onClear: () => void;
}

export function SelectionReportBar({ selectedDomains, onClear }: SelectionReportBarProps) {
  const { t } = useTranslation('domains');
  const { state, generate, downloadReport, reset } = useSelectionReport();

  const isBusy = state.phase === 'submitting' || state.phase === 'polling';
  const isLimitError = !!state.errorCode && UPSELL_CODES.has(state.errorCode);
  const isForbidden = state.errorCode === 'FORBIDDEN';

  async function handleGenerate(format: ReportFormat) {
    await generate(selectedDomains, format);
  }

  async function handleDownload() {
    try {
      await downloadReport();
    } catch {
      // toast is unnecessary noise here — the download button stays visible
      // to retry; a silent failure is acceptable for a manual re-click.
    }
  }

  if (state.phase === 'idle') {
    return (
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/30 px-4 py-2.5"
        data-testid="selection-report-bar"
      >
        <span className="text-sm font-medium">
          {t('selection_report.toolbar_count', { count: selectedDomains.length })}
        </span>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={onClear} data-testid="selection-report-clear">
            {t('selection_report.clear_selection')}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" className="gap-1.5" data-testid="selection-report-generate">
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                {t('selection_report.generate_cta')}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => void handleGenerate('report_pdf')} data-testid="selection-report-format-pdf">
                {t('format.pdf')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void handleGenerate('report_docx')} data-testid="selection-report-format-docx">
                {t('format.docx')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-md border bg-muted/30 p-4" data-testid="selection-report-bar">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">
          {state.validCount !== null
            ? t('selection_report.submitted_summary', { count: state.validCount })
            : t('selection_report.toolbar_count', { count: selectedDomains.length })}
        </span>
        {state.status ? (
          <Badge variant={state.status === 'done' ? 'default' : state.status === 'failed' ? 'destructive' : 'secondary'}>
            {t(`bulk.status.${state.status}`)}
          </Badge>
        ) : null}
      </div>

      {state.phase === 'lane_unavailable' ? (
        <Alert data-testid="selection-report-lane-unavailable">
          <AlertTitle>{t('selection_report.lane_unavailable_title')}</AlertTitle>
          <AlertDescription>{t('selection_report.lane_unavailable_body')}</AlertDescription>
        </Alert>
      ) : null}

      {state.phase === 'failed' ? (
        <Alert variant="destructive" data-testid="selection-report-failed">
          <AlertTitle>{t('selection_report.job_failed')}</AlertTitle>
          {state.errorMessage ? (
            <AlertDescription className="break-words font-mono text-xs">{state.errorMessage}</AlertDescription>
          ) : null}
        </Alert>
      ) : null}

      {state.errorCode ? (
        isLimitError ? (
          <Alert className="border-primary/40 bg-primary/5" data-testid="selection-report-limit">
            <AlertTitle>{t('errors.limit_title')}</AlertTitle>
            <AlertDescription className="space-y-3">
              <QuotaUpsellActions errorCode={state.errorCode} />
            </AlertDescription>
          </Alert>
        ) : isForbidden ? (
          <Alert data-testid="selection-report-forbidden">
            <AlertTitle>{t('errors.forbidden_title')}</AlertTitle>
            <AlertDescription>{t('errors.forbidden_body')}</AlertDescription>
          </Alert>
        ) : (
          <Alert variant="destructive" data-testid="selection-report-error">
            <AlertTitle>{t('errors.unknown_title')}</AlertTitle>
          </Alert>
        )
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
          <Button onClick={() => void handleDownload()} size="sm" className="gap-1.5" data-testid="selection-report-download">
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {t('selection_report.download_cta')}
          </Button>
        ) : null}
        {!isBusy ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              reset();
              onClear();
            }}
            data-testid="selection-report-new"
          >
            {t('selection_report.new_report_cta')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
