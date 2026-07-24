// Decides whether a media job runs in-browser (ffmpeg.wasm) or on the server
// queue, from file size and plan. Small files stay client-side (instant, free,
// no sign-in); large files go server-side for native speed but that is a Pro
// perk. Pure + dependency-free so it unit-tests in isolation.

export const CLIENT_ONLY_MAX_BYTES = 50 * 1024 * 1024;
export const CLIENT_HARD_CAP_BYTES = 250 * 1024 * 1024; // ffmpeg.wasm ceiling

export type Lane = 'client' | 'server' | 'blocked';
export interface LaneDecision {
  lane: Lane;
  hint?: 'slow_client' | 'needs_pro';
}

export function chooseLane(opts: {
  sizeBytes: number;
  isPro: boolean;
  serverAvailable: boolean;
}): LaneDecision {
  const { sizeBytes, isPro, serverAvailable } = opts;
  if (sizeBytes <= CLIENT_ONLY_MAX_BYTES) return { lane: 'client' };
  if (isPro && serverAvailable) return { lane: 'server' };
  // Large file, but the server lane isn't available to this caller.
  if (sizeBytes > CLIENT_HARD_CAP_BYTES) return { lane: 'blocked', hint: 'needs_pro' };
  return { lane: 'client', hint: 'slow_client' };
}
