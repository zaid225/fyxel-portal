// ToolShareMount — SHARING-01 dispatcher mount.
//
// Renders a "Share this tool" button under every shipped tool page. Clicking
// it surfaces a popover with the channel buttons (<SharingActions>) using a
// freshly-created share OR a stub-shared-once-per-mount approach.
//
// For the MVP slice we render an inline ShareToolButton: clicking it (after
// the user has run the tool) POSTs to /api/shares with a tiny snapshot and
// reveals <SharingActions>. This component intentionally does NOT capture the
// tool's inputs/outputs — that's the per-tool runner's responsibility once
// the platform action bar (PRD-14 §10.2) wires share into the runner shell.
//
// Today's contract is the simplest one that ships:
//   - Click → POST /api/shares with the tool slug + title only (snapshots empty)
//   - On success → render the channel row with the resulting short_code
//   - This proves the end-to-end loop. Per-tool snapshot capture comes
//     when the runner shell wires share into its result card.

import { Suspense, lazy, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Share2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { useCreateShare } from '@/hooks/useShare';
import { buildCanonicalShareUrl } from '@/lib/sharing';

const LazySharingActions = lazy(() =>
  import('@/components/sharing/SharingActions').then((m) => ({ default: m.SharingActions })),
);

interface ToolShareMountProps {
  toolId: string;
  toolSlug: string;
  toolName: string;
}

export function ToolShareMount({ toolId, toolSlug, toolName }: ToolShareMountProps) {
  const { t } = useTranslation('sharing');
  const createShare = useCreateShare();
  const [shortCode, setShortCode] = useState<string | null>(null);

  async function handleShare(): Promise<void> {
    if (shortCode !== null) return; // already minted for this mount
    try {
      const result = await createShare.mutateAsync({
        tool_slug: toolSlug,
        title: toolName,
        privacy_mode: 'link-unlisted',
      });
      setShortCode(result.short_code);
    } catch (err) {
      const code = (err as { code?: string } | null)?.code ?? 'TOOL_RUN_FAILED';
      toast.error(t(`errors.${code}`, { defaultValue: code }));
    }
  }

  const canonical = shortCode !== null ? buildCanonicalShareUrl(shortCode) : '';

  return (
    <div
      className="mx-auto max-w-7xl px-4 pb-2 flex items-center justify-end gap-2"
      data-testid="tool-share-mount"
    >
      {shortCode === null ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={handleShare}
          disabled={createShare.isPending}
          data-testid="tool-share-button"
          className="gap-1.5 text-muted-foreground"
        >
          {createShare.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {t('button_label', { defaultValue: 'Share this tool' })}
        </Button>
      ) : (
        <Suspense fallback={null}>
          <LazySharingActions
            shortCode={shortCode}
            toolId={toolId}
            canonicalUrl={canonical}
            ogTitle={toolName}
          />
        </Suspense>
      )}
    </div>
  );
}
