// ToolCommentsMount — T-236.
//
// Mounts the existing <CommentsSection> below the per-tool runner body,
// gated by the tool's `metadata.comments.visibility` admin override.
//
// Visibility contract (mirrored from admin/ToolFormDialog.tsx):
//   - 'public'    — render unconditionally (anonymous + signed-in)
//   - 'auth_only' — render but each interaction (like/reply/post) gates
//                   on sign-in (CommentsSection handles this internally)
//   - 'disabled'  — do NOT mount the section at all
//   - undefined   — inherit PRD-13 §5.11 default ('public')
//
// Why it lives in the dispatcher (NOT inside ToolPageShell):
//   - <CommentsSection> reads Clerk hooks. Mounting it inside the shell
//     would force every per-tool unit test (~150) to wrap its render()
//     in a ClerkProvider. The dispatcher already lives inside Clerk
//     via App.tsx, so this is the natural seam (same pattern as
//     ToolEngagementMount in the dispatcher).
//   - Lazy-loaded so the Clerk-coupled + react-query-coupled chunk
//     never enters the shared lazy-page chunk for shipped tool pages.

import { Suspense, lazy } from 'react';
import type { PublicTool } from '@/hooks/useToolsCatalog';

type CommentsVisibility = 'public' | 'auth_only' | 'disabled';

interface ToolCommentsMountProps {
  tool: PublicTool;
}

function readCommentsVisibility(tool: PublicTool): CommentsVisibility {
  const meta = tool.metadata as { comments?: { visibility?: string } } | null | undefined;
  const v = meta?.comments?.visibility;
  if (v === 'public' || v === 'auth_only' || v === 'disabled') return v;
  // PRD-13 §5.11 default — comments are public unless an admin opts out.
  return 'public';
}

const LazyCommentsSection = lazy(() =>
  import('@/components/comments/CommentsSection').then((m) => ({ default: m.CommentsSection })),
);

export function ToolCommentsMount({ tool }: ToolCommentsMountProps) {
  const visibility = readCommentsVisibility(tool);
  if (visibility === 'disabled') return null;
  return (
    <div className="mx-auto max-w-7xl px-4 pb-10" data-testid="tool-comments-mount">
      <Suspense fallback={null}>
        <LazyCommentsSection toolSlug={tool.slug} />
      </Suspense>
    </div>
  );
}
