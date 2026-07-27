// Top-level activity tracker (LOG-01). Wires the Clerk token into the activity logger once, and logs
// a 'page.view' event on every route change. Renders nothing. Additional events are logged elsewhere
// via `logActivity(...)`. Best-effort — never affects UX.
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@clerk/clerk-react';

import { configureActivity, logActivity } from '@/lib/activity';
import { startSessionRecording } from '@/lib/session-recorder';

export function ActivityTracker() {
  const { getToken } = useAuth();
  const location = useLocation();

  useEffect(() => {
    configureActivity({ getToken: () => getToken() });
    // REC-01 — starts only when VITE_SESSION_RECORDING_ENABLED=1 (else a no-op; rrweb never loads).
    void startSessionRecording(() => getToken());
  }, [getToken]);

  useEffect(() => {
    logActivity('page.view', { path: location.pathname });
  }, [location.pathname]);

  return null;
}
