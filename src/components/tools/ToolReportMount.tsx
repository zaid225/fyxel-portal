// ToolReportMount — T-258 / PRD-16 §8.
//
// Floating "Report issue" button mounted by the tool dispatcher (same
// pattern as ToolEngagementMount + ToolCommentsMount). Anonymous-friendly:
// the dialog itself accepts unsigned submissions for `tool_bug`.
//
// Why it lives in the dispatcher (NOT inside ToolPageShell):
//   - Pulls in <ReportToolDialog> which uses Clerk hooks + TanStack mutation.
//     Mounting it in the shell would force ~150 per-tool unit tests to wrap
//     in a ClerkProvider + QueryClientProvider.
//   - The dispatcher already lives in the Clerk + Query tree via App.tsx.

import { Suspense, lazy, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Flag } from 'lucide-react';

import { Button } from '@/components/ui/button';

const LazyReportToolDialog = lazy(() =>
  import('@/components/tools/ReportToolDialog').then((m) => ({ default: m.ReportToolDialog })),
);

interface ToolReportMountProps {
  toolSlug: string;
  toolName: string;
}

export function ToolReportMount({ toolSlug, toolName }: ToolReportMountProps) {
  const { t } = useTranslation('reports');
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="mx-auto max-w-7xl px-4 pb-2 -mt-6 flex justify-end" data-testid="tool-report-mount">
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5 text-muted-foreground"
          onClick={() => setOpen(true)}
          data-testid="tool-report-button"
        >
          <Flag className="h-3.5 w-3.5" aria-hidden="true" />
          {t('report_dialog.cta', { defaultValue: 'Report issue with this tool' })}
        </Button>
      </div>
      {open ? (
        <Suspense fallback={null}>
          <LazyReportToolDialog
            open={open}
            onOpenChange={setOpen}
            toolSlug={toolSlug}
            toolName={toolName}
          />
        </Suspense>
      ) : null}
    </>
  );
}
