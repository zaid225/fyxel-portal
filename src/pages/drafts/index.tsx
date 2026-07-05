// /drafts page (T-130; PRD-08 §6.4 + §11).
//
// Authenticated drafts list:
//   - Renders the user's tool_drafts (most recently updated first)
//   - Restore CTA → deep-links to `/tools/:category/:slug?draftId=<id>`.
//     <ToolDraftMount> (mounted by the tool dispatcher) consumes `draftId`
//     and broadcasts the draft's inline input to the runner shell.
//   - Delete uses AlertDialog confirmation (irreversible from the UI;
//     soft-delete on the backend lets a 30-day cleanup cron purge later).
//   - Share-link area shows the read-only state today: if a token is
//     present, "Copy link" copies the public /s/<token> URL to clipboard.
//     "Generate" / "Revoke" buttons are disabled with a tooltip noting
//     SHARING-01 (phase-2c universal share-link primitive). The columns
//     are reserved on the schema (PRD-08 §6.1a) — Slot 3 will wire the
//     POST endpoints, then this page lights up without a UI rewrite.
//   - Per-plan retention disclosure renders at the top of the page (PRD-08
//     §7 / §11). The exact day counts are entitlement-driven (PRD-07);
//     today we surface the canonical defaults until the entitlements hook
//     lands.
//
// Routing classification:
//   - **Protected** — drafts require auth (PRD-08 §6.1 "Drafts require
//     sign-in"). Mounted inside <ProtectedRoute /> in App.tsx.
//   - **NOT VerifiedEmailGated** — viewing/deleting your own working
//     state should not be gated on email verification.

import { useMemo, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ExternalLink, Link2, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

import {
  useDraftsList,
  useDeleteDraft,
  formatBytes,
  formatRelativeTime,
  type DraftRow,
} from '@/hooks/useDrafts';
import { useToolsCatalog, type PublicCategory, type PublicTool } from '@/hooks/useToolsCatalog';
import { ApiError } from '@/lib/api';

const PAGE_SIZE = 20;

interface ToolRef {
  category: PublicCategory;
  tool: PublicTool;
}

export default function DraftsPage() {
  const [offset, setOffset] = useState(0);
  const [pendingDelete, setPendingDelete] = useState<DraftRow | null>(null);

  const draftsQuery = useDraftsList({ limit: PAGE_SIZE, offset });
  const catalogQuery = useToolsCatalog();
  const deleteMutation = useDeleteDraft();

  useEffect(() => {
    const prev = document.title;
    document.title = 'My drafts · Nexvert';
    return () => {
      document.title = prev;
    };
  }, []);

  // tool_id → { category, tool } lookup so each draft row can deep-link to
  // its tool detail page without a second API roundtrip.
  const toolIndex = useMemo(() => {
    const map = new Map<string, ToolRef>();
    if (!catalogQuery.data) return map;
    for (const category of catalogQuery.data) {
      for (const tool of category.tools) {
        map.set(tool.id, { category, tool });
      }
    }
    return map;
  }, [catalogQuery.data]);

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    try {
      await deleteMutation.mutateAsync(pendingDelete.id);
      toast.success(`Draft "${pendingDelete.title}" deleted.`);
      setPendingDelete(null);
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Failed to delete draft. Please try again.';
      toast.error(message);
    }
  }

  const total = draftsQuery.data?.pagination.total ?? 0;
  const drafts = draftsQuery.data?.data ?? [];
  const showingFrom = total === 0 ? 0 : offset + 1;
  const showingTo = Math.min(offset + drafts.length, total);
  const hasPrev = offset > 0;
  const hasNext = offset + drafts.length < total;

  return (
    <TooltipProvider delayDuration={150}>
      <div className="mx-auto max-w-6xl px-4 py-8 md:py-12">
        <header className="mb-6 md:mb-8">
          <h1 className="text-3xl md:text-4xl font-semibold tracking-tight">My drafts</h1>
          <p className="mt-2 text-muted-foreground max-w-2xl">
            Working state from converters you&apos;ve saved. Drafts are private to your account and
            stay available subject to your plan&apos;s retention window.
          </p>
        </header>

        <RetentionNotice />

        {draftsQuery.isPending ? (
          <DraftsTableSkeleton />
        ) : draftsQuery.isError ? (
          <DraftsError onRetry={() => void draftsQuery.refetch()} error={draftsQuery.error} />
        ) : drafts.length === 0 && offset === 0 ? (
          <EmptyState />
        ) : (
          <>
            <div className="mt-6 overflow-hidden rounded-lg border bg-card">
              <table className="w-full text-sm" data-testid="drafts-table">
                <caption className="sr-only">Your saved tool drafts</caption>
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr className="text-left">
                    <th scope="col" className="px-4 py-3 font-medium">
                      Draft
                    </th>
                    <th scope="col" className="hidden px-4 py-3 font-medium md:table-cell">
                      Tool
                    </th>
                    <th scope="col" className="hidden px-4 py-3 font-medium lg:table-cell">
                      Size
                    </th>
                    <th scope="col" className="hidden px-4 py-3 font-medium md:table-cell">
                      Updated
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {drafts.map((draft) => (
                    <DraftRowItem
                      key={draft.id}
                      draft={draft}
                      toolRef={toolIndex.get(draft.tool_id)}
                      onDelete={() => setPendingDelete(draft)}
                    />
                  ))}
                </tbody>
              </table>
            </div>

            <Pagination
              showingFrom={showingFrom}
              showingTo={showingTo}
              total={total}
              hasPrev={hasPrev}
              hasNext={hasNext}
              onPrev={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
              onNext={() => setOffset((o) => o + PAGE_SIZE)}
            />
          </>
        )}

        <AlertDialog open={pendingDelete !== null} onOpenChange={(open) => !open && setPendingDelete(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this draft?</AlertDialogTitle>
              <AlertDialogDescription>
                {pendingDelete ? (
                  <>
                    &quot;{pendingDelete.title}&quot; will be removed from your drafts. This action
                    cannot be undone from the UI.
                  </>
                ) : null}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleteMutation.isPending}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={(event) => {
                  event.preventDefault();
                  void handleConfirmDelete();
                }}
                disabled={deleteMutation.isPending}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                data-testid="drafts-confirm-delete"
              >
                {deleteMutation.isPending ? 'Deleting…' : 'Delete'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </TooltipProvider>
  );
}

// ---------------------------------------------------------------------------
// Row
// ---------------------------------------------------------------------------

interface DraftRowItemProps {
  draft: DraftRow;
  toolRef: ToolRef | undefined;
  onDelete: () => void;
}

function DraftRowItem({ draft, toolRef, onDelete }: DraftRowItemProps) {
  const totalBytes = draft.byte_size_input + draft.byte_size_output;
  const restoreHref = toolRef
    ? `/tools/${toolRef.category.slug}/${toolRef.tool.slug}?draftId=${draft.id}`
    : null;

  return (
    <tr className="hover:bg-muted/40">
      <td className="px-4 py-3 align-top">
        <div className="font-medium text-foreground">{draft.title}</div>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground md:hidden">
          {toolRef ? <span>{toolRef.tool.name}</span> : <span>Tool unavailable</span>}
          <span aria-hidden="true">·</span>
          <span>{formatRelativeTime(draft.updated_at)}</span>
        </div>
        <ShareStatus draft={draft} />
      </td>
      <td className="hidden px-4 py-3 align-top md:table-cell">
        {toolRef ? (
          <Link
            to={`/tools/${toolRef.category.slug}/${toolRef.tool.slug}`}
            className="inline-flex items-center gap-1 text-foreground hover:underline focus-visible:underline focus-visible:outline-none"
          >
            {toolRef.tool.name}
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        ) : (
          <span className="text-muted-foreground" title={`tool_id ${draft.tool_id}`}>
            Tool unavailable
          </span>
        )}
      </td>
      <td className="hidden px-4 py-3 align-top text-muted-foreground lg:table-cell">
        {formatBytes(totalBytes)}
      </td>
      <td className="hidden px-4 py-3 align-top text-muted-foreground md:table-cell">
        {formatRelativeTime(draft.updated_at)}
      </td>
      <td className="px-4 py-3 align-top text-right">
        <div className="flex justify-end gap-2">
          <ShareLinkActions draft={draft} />
          {restoreHref ? (
            <Button asChild size="sm" data-testid="drafts-restore-cta">
              <Link to={restoreHref} aria-label={`Restore draft ${draft.title}`}>
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Restore
              </Link>
            </Button>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <Button size="sm" disabled>
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    Restore
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>
                Tool catalog is loading — restore unlocks once we can resolve this draft&apos;s tool.
              </TooltipContent>
            </Tooltip>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={onDelete}
            aria-label={`Delete draft ${draft.title}`}
            data-testid="drafts-delete-cta"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sr-only">Delete</span>
          </Button>
        </div>
      </td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
// Share-link surface (read-only today; SHARING-01 wires the mutations).
// ---------------------------------------------------------------------------

function shareUrlFromToken(token: string): string {
  if (typeof window === 'undefined') return `/s/${token}`;
  return `${window.location.origin}/s/${token}`;
}

function ShareStatus({ draft }: { draft: DraftRow }) {
  if (!draft.share_token) return null;
  const expired = draft.share_expires_at ? new Date(draft.share_expires_at).getTime() < Date.now() : false;
  return (
    <div className="mt-1 inline-flex items-center gap-1.5 text-xs">
      <Link2 className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
      <Badge variant={expired ? 'secondary' : 'outline'} className="text-[10px]">
        {expired
          ? 'Share link expired'
          : draft.share_visibility === 'public'
            ? 'Public link'
            : draft.share_visibility === 'unlisted'
              ? 'Unlisted link'
              : 'Shared'}
      </Badge>
    </div>
  );
}

function ShareLinkActions({ draft }: { draft: DraftRow }) {
  const hasToken = Boolean(draft.share_token);

  async function handleCopy() {
    if (!draft.share_token) return;
    const url = shareUrlFromToken(draft.share_token);
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Share link copied to clipboard.');
    } catch {
      toast.error('Copy failed. Select the link manually.');
    }
  }

  if (hasToken) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void handleCopy()}
            data-testid="drafts-copy-share"
            aria-label={`Copy share link for ${draft.title}`}
          >
            <Link2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Copy link
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          Revoke ships with the universal share-link primitive (SHARING-01).
        </TooltipContent>
      </Tooltip>
    );
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span>
          <Button size="sm" variant="outline" disabled aria-disabled="true" data-testid="drafts-share-disabled">
            <Link2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Share
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent>
        Share-link generation lands with SHARING-01 (universal share-link primitive).
      </TooltipContent>
    </Tooltip>
  );
}

// ---------------------------------------------------------------------------
// Retention disclosure (PRD-08 §7 / §11).
// ---------------------------------------------------------------------------

function RetentionNotice() {
  return (
    <Card className="border-dashed bg-muted/30">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Retention</CardTitle>
        <CardDescription>
          Drafts are retained per your plan. Free accounts keep up to 7 days; Pro keeps 30 days;
          Pro+ and Team plans keep drafts indefinitely. Stored output payloads expire on their own
          plan-driven window. Exact entitlements load from your account once the plan integration
          ships.
        </CardDescription>
      </CardHeader>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// States: loading / error / empty / pagination
// ---------------------------------------------------------------------------

function DraftsTableSkeleton() {
  return (
    <div className="mt-6 overflow-hidden rounded-lg border bg-card">
      <div className="border-b bg-muted/40 px-4 py-3">
        <Skeleton className="h-4 w-24" />
      </div>
      <ul className="divide-y">
        {Array.from({ length: 6 }).map((_, i) => (
          <li key={i} className="flex items-center justify-between gap-4 px-4 py-4">
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-3 w-1/4" />
            </div>
            <Skeleton className="h-8 w-24" />
          </li>
        ))}
      </ul>
    </div>
  );
}

function DraftsError({ onRetry, error }: { onRetry: () => void; error: ApiError | null }) {
  const isUnauthorized = error instanceof ApiError && (error.status === 401 || error.status === 403);
  return (
    <div
      role="alert"
      className="mt-6 flex flex-col items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-8 text-center"
    >
      <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden="true" />
      <h2 className="text-lg font-semibold">Couldn&apos;t load drafts</h2>
      <p className="max-w-md text-sm text-muted-foreground">
        {isUnauthorized
          ? 'Your session may have expired. Please sign in again.'
          : (error?.message ?? 'Something went wrong loading your drafts. Try again in a moment.')}
      </p>
      <Button variant="outline" onClick={onRetry}>
        <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
        Retry
      </Button>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="mt-6 flex flex-col items-center gap-3 rounded-lg border border-dashed bg-card p-10 text-center">
      <h2 className="text-lg font-semibold">No drafts yet</h2>
      <p className="max-w-md text-sm text-muted-foreground">
        Drafts let you save what you&apos;re working on inside a tool and come back later. Run a
        tool, then use its &quot;Save draft&quot; button and it&apos;ll show up here.
      </p>
      <Button asChild>
        <Link to="/tools">Browse tools</Link>
      </Button>
    </div>
  );
}

interface PaginationProps {
  showingFrom: number;
  showingTo: number;
  total: number;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
}

function Pagination({ showingFrom, showingTo, total, hasPrev, hasNext, onPrev, onNext }: PaginationProps) {
  if (total === 0) return null;
  return (
    <nav
      aria-label="Pagination"
      className="mt-4 flex items-center justify-between gap-3 text-sm text-muted-foreground"
    >
      <span>
        Showing {showingFrom}–{showingTo} of {total}
      </span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={onPrev} disabled={!hasPrev}>
          Previous
        </Button>
        <Button variant="outline" size="sm" onClick={onNext} disabled={!hasNext}>
          Next
        </Button>
      </div>
    </nav>
  );
}
