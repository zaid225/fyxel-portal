// NetworkStatusBanner (T-29).
//
// Adapted from sketch-portal/src/components/NetworkStatusBanner.tsx.
// - Swapped FontAwesome icons (fa-wifi / fa-wifi-slash / fa-xmark) for
//   lucide-react Wifi / WifiOff / X.
// - Replaced shadcn Button with plain Tailwind button (shadcn lands in T-24).

import { Wifi, WifiOff, X } from 'lucide-react';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { cn } from '@/lib/utils';

interface NetworkStatusBannerProps {
  className?: string;
}

export function NetworkStatusBanner({ className }: NetworkStatusBannerProps) {
  const { isOnline, showBanner, dismissBanner } = useNetworkStatus();

  if (!showBanner) {
    return null;
  }

  return (
    <div
      className={cn('fixed top-0 left-0 right-0 z-50 transition-all duration-300', className)}
      role="alert"
      aria-live="assertive"
    >
      <div
        className={cn(
          'flex items-center justify-center gap-3 px-4 py-2 text-sm font-medium',
          isOnline ? 'bg-green-500 text-white' : 'bg-amber-500 text-amber-950',
        )}
      >
        {isOnline ? <Wifi className="w-4 h-4" aria-hidden="true" /> : <WifiOff className="w-4 h-4" aria-hidden="true" />}
        <span>
          {isOnline
            ? 'You are back online. Changes will now sync.'
            : 'You are offline. Changes will sync when connection is restored.'}
        </span>
        {isOnline && (
          <button
            type="button"
            onClick={dismissBanner}
            aria-label="Dismiss notification"
            className="h-6 px-2 inline-flex items-center justify-center rounded text-white hover:bg-green-600"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
