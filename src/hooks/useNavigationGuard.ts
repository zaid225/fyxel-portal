// useNavigationGuard (T-31).
// Pure copy from sketch-portal/src/hooks/useNavigationGuard.ts.
// The sketch-specific `useGenerationGuard` helper was dropped (canvas-specific).

import { useEffect, useCallback, useState, useContext } from 'react';
import { useBlocker, UNSAFE_DataRouterContext } from 'react-router-dom';

interface NavigationGuardOptions {
  when: boolean;
  message?: string;
}

/**
 * Wrapper around useBlocker that gracefully handles non-data-router contexts.
 * useBlocker requires createBrowserRouter (data router). Returns a no-op
 * blocker when outside a data router context.
 */
function useSafeBlocker(
  shouldBlock: (args: {
    currentLocation: { pathname: string };
    nextLocation: { pathname: string };
  }) => boolean,
) {
  const dataRouterContext = useContext(UNSAFE_DataRouterContext);

  // eslint-disable-next-line react-hooks/rules-of-hooks
  const blocker = dataRouterContext ? useBlocker(shouldBlock) : null;

  return blocker ?? { state: 'unblocked' as const, proceed: () => {}, reset: () => {} };
}

/**
 * Show a warning when the user tries to navigate away with unsaved changes.
 * Handles both in-app navigation (React Router) and browser navigation (beforeunload).
 */
export function useNavigationGuard({
  when,
  message = 'You have unsaved changes. Leave without saving?',
}: NavigationGuardOptions) {
  const [showDialog, setShowDialog] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] = useState<(() => void) | null>(null);

  useEffect(() => {
    if (!when) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = message;
      return message;
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [when, message]);

  const blocker = useSafeBlocker(
    useCallback(
      ({ currentLocation, nextLocation }) => when && currentLocation.pathname !== nextLocation.pathname,
      [when],
    ),
  );

  useEffect(() => {
    if (blocker.state === 'blocked') {
      setShowDialog(true);
      setPendingConfirmation(() => () => blocker.proceed());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocker.state, blocker.proceed]);

  const confirmNavigation = useCallback(() => {
    setShowDialog(false);
    if (pendingConfirmation) {
      pendingConfirmation();
      setPendingConfirmation(null);
    }
  }, [pendingConfirmation]);

  const cancelNavigation = useCallback(() => {
    setShowDialog(false);
    setPendingConfirmation(null);
    if (blocker.state === 'blocked') {
      blocker.reset();
    }
  }, [blocker]);

  return {
    showDialog,
    confirmNavigation,
    cancelNavigation,
    message,
  };
}
