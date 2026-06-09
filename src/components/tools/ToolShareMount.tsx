// ToolShareMount — SHARING-01 dispatcher mount.
//
// Renders a "Share this tool" button under every shipped tool page. Clicking
// it POSTs to /api/shares and reveals the channel buttons (<SharingActions>).
//
// Snapshot capture (the "shared results are blank" fix)
// ────────────────────────────────────────────────────────────────────────
// This component can't see the tool's input/output state directly — that
// lives inside the shared runner shells, which are SIBLINGS of this mount in
// the dispatcher tree. So it accepts an optional `getShareSnapshot` provider:
//   - When present and it returns a non-null snapshot, the create-share call
//     carries the (sanitized, size-guarded) input/output snapshots + an
//     optional richer title/summary → the `/s/:code` viewer shows the result.
//   - When absent or it returns null (the user hasn't run the tool, or the
//     tool family doesn't record runs), it falls back to today's title-only
//     behaviour so nothing regresses.
//
// The dispatcher supplies a default provider that reads the module-level
// run registry (`src/lib/sharing/share-snapshot.ts`) keyed by the tool's full
// slug path — the shells write the last successful run there on success.

import { Suspense, lazy, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Share2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { useCreateShare } from '@/hooks/useShare';
import { buildCanonicalShareUrl } from '@/lib/sharing';
import { sanitizeSnapshot, type ToolRunSnapshot } from '@/lib/sharing/share-snapshot';

const LazySharingActions = lazy(() =>
  import('@/components/sharing/SharingActions').then((m) => ({ default: m.SharingActions })),
);

interface ToolShareMountProps {
  toolId: string;
  toolSlug: string;
  toolName: string;
  /**
   * Optional snapshot provider, evaluated at click time. Returns the last
   * run's inputs/outputs (+ optional title/summary) to embed in the share,
   * or `null` to fall back to a title-only share. Backward-compatible: every
   * existing caller that omits this keeps the original title-only behaviour.
   */
  getShareSnapshot?: () => ToolRunSnapshot | null;
}

export function ToolShareMount({ toolId, toolSlug, toolName, getShareSnapshot }: ToolShareMountProps) {
  const { t } = useTranslation('sharing');
  const createShare = useCreateShare();
  const [shortCode, setShortCode] = useState<string | null>(null);

  async function handleShare(): Promise<void> {
    if (shortCode !== null) return; // already minted for this mount
    try {
      // Capture the last run (if a provider is wired and the tool was run).
      // Sanitize + size-guard so a heavy/binary snapshot can never 413 the
      // create call — oversized fields are dropped, leaving a smaller share.
      const snapshot = getShareSnapshot?.() ?? null;
      const sanitized = snapshot ? sanitizeSnapshot(snapshot) : null;
      const result = await createShare.mutateAsync({
        tool_slug: toolSlug,
        title: sanitized?.title ?? toolName,
        ...(sanitized?.summary ? { summary: sanitized.summary } : {}),
        ...(sanitized?.inputSnapshot ? { input_snapshot: sanitized.inputSnapshot } : {}),
        ...(sanitized?.outputSnapshot ? { output_snapshot: sanitized.outputSnapshot } : {}),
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
