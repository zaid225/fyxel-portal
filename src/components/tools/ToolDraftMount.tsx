// ToolDraftMount — PRD-08 drafts wiring (the deferred "Save Draft" action).
//
// Mounted by the per-tool dispatcher as a SIBLING of the shipped tool page
// (next to <ToolShareMount> / <ToolHistoryPanel>), so like those mounts it
// cannot see the tool's input/output state directly. It reuses the same two
// seams they do:
//
//   Save — reads the last successful run from the module-level snapshot
//   registry (`lib/sharing/share-snapshot.ts`) at click time, sanitizes it
//   with the shared share sanitizer (strips data:/blob: URLs + >4 KB strings,
//   stays under the 28 KB budget — safely inside the backend's 32 KB-per-side
//   inline cap) and POSTs it to /api/drafts. The button only renders once the
//   registry has a run for this tool (reactive via useHasToolRunSnapshot), so
//   tools that never record runs — or a tool the user hasn't run yet — show
//   nothing. Repeat saves PATCH the same draft (id remembered per mount;
//   `useSaveDraft` falls back to create if that draft was deleted meanwhile).
//
//   Restore — consumes the `?draftId=` deep-link the /drafts page has been
//   emitting since T-130. Fetches the draft, then broadcasts its inline input
//   through the same `requestToolRestore` pub-sub the history panel uses.
//   CRITICAL timing: the broadcast is a silent no-op until the runner shell's
//   registration effect has run, so we gate on `useToolHasRestoreListener`
//   (a reactive subscription) and fire exactly once via a ref guard. The
//   restored draft's id also seeds the save target, so "restore → tweak →
//   save" updates the same draft instead of minting a copy.
//
// Drafts require sign-in (PRD-08 §6.1) but tool pages are public, so unlike
// the anon-friendly share mount this one branches on Clerk's `isSignedIn`:
// signed-out users still see the button (discovery) and get a sign-in toast.

import { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { useTranslation } from 'react-i18next';
import { Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { useDraftDetail, useSaveDraft } from '@/hooks/useDrafts';
import { useHasToolRunSnapshot } from '@/hooks/useToolRunSnapshot';
import { requestToolRestore, useToolHasRestoreListener } from '@/hooks/useToolRestore';
import { hasRestorableContent } from '@/components/tools/SnapshotView';
import { getToolRunSnapshot, sanitizeSnapshot } from '@/lib/sharing/share-snapshot';
import { ApiError } from '@/lib/api';

/**
 * How long a loaded draft waits for a runner shell to register a restore
 * listener before giving up with feedback. Shells subscribe from a lazy
 * chunk's effect (normally <1s); tools whose shells never listen at all
 * (proxy/ffmpeg/audio families today) would otherwise dead-end silently.
 */
export const RESTORE_LISTENER_GRACE_MS = 4000;

interface ToolDraftMountProps {
  /** Bare DB slug (`tools.slug`) the backend keys drafts on. */
  toolSlug: string;
  /** Full slug path (`/tools/<category>/<slug>`) — the run-registry key. */
  toolFullSlug: string;
  toolName: string;
}

export function ToolDraftMount({ toolSlug, toolFullSlug, toolName }: ToolDraftMountProps) {
  const { t } = useTranslation('tools');
  const { isSignedIn } = useClerkAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const draftIdParam = searchParams.get('draftId');
  const saveDraft = useSaveDraft();

  const hasSnapshot = useHasToolRunSnapshot(toolFullSlug);
  const listenerReady = useToolHasRestoreListener(toolFullSlug);

  // ── Restore (`?draftId=`) ────────────────────────────────────────────────
  const detail = useDraftDetail(isSignedIn && draftIdParam ? draftIdParam : null);
  const restoredRef = useRef(false);
  // Save target: set after a successful save OR a restore, so subsequent
  // saves update that draft rather than creating a new row each click.
  const draftIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (restoredRef.current || !draftIdParam) return;
    if (detail.isError) {
      restoredRef.current = true;
      toast.error(t('drafts.restore_failed', { defaultValue: "Couldn't restore this draft." }));
      return;
    }
    const draft = detail.data;
    if (!draft) return; // still loading (or signed out → query disabled)

    // Every terminal branch: mark handled, seed the save target (so
    // "restore → tweak → save" PATCHes this draft), strip the param so
    // refresh/back doesn't re-trigger. Functional setSearchParams update: no
    // dependency on the current searchParams object.
    const finish = (notify: () => void) => {
      restoredRef.current = true;
      draftIdRef.current = draft.id;
      notify();
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('draftId');
          return next;
        },
        { replace: true },
      );
    };

    const input = draft.input_inline;
    const restorable =
      input !== null &&
      typeof input === 'object' &&
      !Array.isArray(input) &&
      hasRestorableContent(input);
    if (!restorable) {
      // No inline input, an R2-only payload (hydration is Batch 04+), or
      // nothing but sanitizer `omitted` descriptors (e.g. an image draft).
      // No listener needed — tell the user rather than silently doing nothing.
      finish(() =>
        toast.info(
          t('drafts.restore_empty', {
            defaultValue: 'This draft has no restorable input for this tool.',
          }),
        ),
      );
      return;
    }
    if (listenerReady) {
      finish(() => {
        requestToolRestore(toolFullSlug, input);
        toast.success(t('drafts.restored_toast', { defaultValue: 'Draft restored.' }));
      });
      return;
    }
    // Restorable draft but no shell listener yet — either the shell's lazy
    // chunk is still loading (listenerReady will flip and this effect re-runs,
    // clearing the timer) or this tool family never listens (proxy/ffmpeg/
    // audio today). After the grace window, give feedback instead of the
    // silent dead-end the review flagged.
    const timer = setTimeout(() => {
      finish(() =>
        toast.info(
          t('drafts.restore_unavailable', {
            defaultValue: "This tool can't restore drafts automatically yet.",
          }),
        ),
      );
    }, RESTORE_LISTENER_GRACE_MS);
    return () => clearTimeout(timer);
  }, [draftIdParam, detail.data, detail.isError, listenerReady, toolFullSlug, setSearchParams, t]);

  // ── Save ─────────────────────────────────────────────────────────────────
  async function handleSave(): Promise<void> {
    if (!isSignedIn) {
      toast.error(t('drafts.sign_in_required', { defaultValue: 'Sign in to save drafts.' }));
      return;
    }
    const snapshot = getToolRunSnapshot(toolFullSlug);
    if (!snapshot) {
      // Button only renders with a snapshot present; race-guard anyway.
      toast.info(
        t('drafts.nothing_to_save', {
          defaultValue: 'Run the tool first — then save your work as a draft.',
        }),
      );
      return;
    }
    const isUpdate = draftIdRef.current !== null;
    try {
      const sanitized = sanitizeSnapshot(snapshot);
      const row = await saveDraft.mutateAsync({
        draftId: draftIdRef.current,
        tool_slug: toolSlug,
        title: sanitized.title ?? toolName,
        ...(sanitized.inputSnapshot ? { input_inline: sanitized.inputSnapshot } : {}),
        ...(sanitized.outputSnapshot ? { output_inline: sanitized.outputSnapshot } : {}),
        metadata: { tool_full_slug: toolFullSlug },
      });
      draftIdRef.current = row.id;
      toast.success(
        t(isUpdate ? 'drafts.updated_toast' : 'drafts.saved_toast', {
          defaultValue: isUpdate ? 'Draft updated.' : 'Draft saved.',
        }),
        {
          action: {
            label: t('drafts.view_link', { defaultValue: 'View drafts' }),
            onClick: () => navigate('/drafts'),
          },
        },
      );
    } catch (err) {
      const code = err instanceof ApiError ? err.code : null;
      if (code === 'ACCOUNT_PAST_DUE') {
        toast.error(
          t('drafts.past_due', {
            defaultValue:
              'Your subscription payment is past due — update billing to save new drafts.',
          }),
        );
        return;
      }
      // Error-code copy lives in the 'errors' namespace (PRD-19 §8.1), not
      // 'tools' — same pattern as ReportToolDialog.
      toast.error(t(code ?? 'TOOL_RUN_FAILED', { ns: 'errors', defaultValue: code ?? 'TOOL_RUN_FAILED' }));
    }
  }

  // No run recorded yet → nothing to save → no button. The `?draftId=`
  // restore effect above still runs while hidden.
  if (!hasSnapshot) return null;

  return (
    <div
      className="mx-auto max-w-7xl px-4 pb-2 flex items-center justify-end gap-2"
      data-testid="tool-draft-mount"
    >
      <Button
        variant="ghost"
        size="sm"
        onClick={() => void handleSave()}
        disabled={saveDraft.isPending}
        data-testid="tool-draft-save-button"
        className="gap-1.5 text-muted-foreground"
      >
        {saveDraft.isPending ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <Save className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {t('drafts.save_button', { defaultValue: 'Save draft' })}
      </Button>
    </div>
  );
}
