// useNetworkStatus (T-31).
//
// Adapted from sketch-portal/src/hooks/useNetworkStatus.ts. The source imports
// `subscribeToNetworkStatus` / `isOnline` from `@/lib/errors/network-status`;
// we inline those primitives here so the hook is self-contained (skip copying
// a separate file just for two trivial wrappers).

import { useState, useEffect, useCallback } from 'react';

function isOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine;
}

function subscribeToNetworkStatus(callback: (online: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onOnline = () => callback(true);
  const onOffline = () => callback(false);
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  return () => {
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
  };
}

export interface NetworkStatusState {
  isOnline: boolean;
  wasOffline: boolean;
  showBanner: boolean;
  dismissBanner: () => void;
}

export function useNetworkStatus(): NetworkStatusState {
  const [online, setOnline] = useState(isOnline);
  const [wasOffline, setWasOffline] = useState(false);
  const [showBanner, setShowBanner] = useState(false);
  const [autoDismissTimer, setAutoDismissTimer] = useState<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeToNetworkStatus((newOnline) => {
      setOnline(newOnline);

      if (!newOnline) {
        // Going offline.
        setWasOffline(true);
        setShowBanner(true);

        if (autoDismissTimer) {
          clearTimeout(autoDismissTimer);
          setAutoDismissTimer(null);
        }
      } else if (wasOffline) {
        // Coming back online — auto-hide banner after 3s.
        const timer = setTimeout(() => {
          setShowBanner(false);
          setWasOffline(false);
        }, 3000);
        setAutoDismissTimer(timer);
      }
    });

    return () => {
      unsubscribe();
      if (autoDismissTimer) {
        clearTimeout(autoDismissTimer);
      }
    };
  }, [wasOffline, autoDismissTimer]);

  const dismissBanner = useCallback(() => {
    setShowBanner(false);
    if (autoDismissTimer) {
      clearTimeout(autoDismissTimer);
      setAutoDismissTimer(null);
    }
  }, [autoDismissTimer]);

  return {
    isOnline: online,
    wasOffline,
    showBanner,
    dismissBanner,
  };
}
