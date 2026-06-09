// ToolEngagementOverlay (T-245 / PRD-14).
//
// Renders the Clerk-dependent engagement affordances (favorite toggle +
// view beacon) as a floating mount alongside the per-tool page. Kept out
// of ToolPageShell so that the ~135 shipped-page unit tests don't need to
// stand up a ClerkProvider — only the live dispatcher (which sits inside
// the app-level ClerkProvider tree) mounts this overlay.
//
// Visual placement: bottom-right sticky FAB on small screens, top-right
// of the page on md+. Pointer-events scoped so the FAB doesn't intercept
// clicks on the per-tool body.

import { useEffect } from 'react';

import { FavoriteButton } from '@/components/tools/FavoriteButton';
import { pingToolView } from '@/hooks/useFavorites';

export interface ToolEngagementOverlayProps {
  toolSlug: string;
  toolName: string;
}

export function ToolEngagementOverlay({ toolSlug, toolName }: ToolEngagementOverlayProps) {
  // Fire-and-forget view beacon on mount. Backend dedupes per
  // (IP-hash, tool_id, hour-bucket); cheap on the client (~60 bytes).
  useEffect(() => {
    pingToolView(toolSlug);
  }, [toolSlug]);

  return (
    <div
      className="pointer-events-none fixed bottom-4 right-4 z-40 md:bottom-auto md:right-6 md:top-24"
      data-testid="tool-engagement-overlay"
    >
      <div className="pointer-events-auto rounded-full border bg-card/95 p-1 shadow-lg backdrop-blur-sm">
        {/* Capsule button to match the round pill it sits inside (a rounded-md
            button in a rounded-full pill is the visible shape mismatch). */}
        <FavoriteButton toolSlug={toolSlug} toolName={toolName} className="rounded-full" />
      </div>
    </div>
  );
}
