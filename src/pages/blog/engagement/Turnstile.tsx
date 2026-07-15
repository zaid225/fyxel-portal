// Cloudflare Turnstile widget (Track C2) — gates the guest comment composer
// against bots when VITE_TURNSTILE_SITE_KEY is configured.
//
// FAIL-OPEN by design: when no site key is present the component renders
// nothing and TURNSTILE_ENABLED is false, so guest submission proceeds without
// a token (the backend siteverify is likewise a no-op until the key ships).
// The Cloudflare script is loaded lazily + once, only when a widget mounts, so
// the /blog reader pays zero cost until a signed-out user opens the composer.

import { useEffect, useRef } from 'react';

const SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY ?? '').trim();

/** True when a Turnstile site key is configured — surfaces gate on this. */
export const TURNSTILE_ENABLED = SITE_KEY.length > 0;

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface TurnstileApi {
  render: (
    el: HTMLElement,
    opts: {
      sitekey: string;
      callback: (token: string) => void;
      'error-callback'?: () => void;
      'expired-callback'?: () => void;
      theme?: 'auto' | 'light' | 'dark';
      size?: 'normal' | 'flexible' | 'compact';
    },
  ) => string;
  reset: (id?: string) => void;
  remove: (id: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<void> | null = null;

/** Load the Turnstile script exactly once across the app. */
function loadTurnstile(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('turnstile script failed')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.addEventListener('load', () => resolve(), { once: true });
    script.addEventListener('error', () => reject(new Error('turnstile script failed')), { once: true });
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export interface TurnstileProps {
  /** Called with a fresh token on solve, or null when it expires / errors. */
  onToken: (token: string | null) => void;
  ariaLabel: string;
}

/**
 * Renders an explicit Turnstile widget. Returns null when Turnstile isn't
 * configured (fail-open). The token is delivered via onToken; on expiry/error
 * it delivers null so the caller can re-gate the submit button.
 */
export function Turnstile({ onToken, ariaLabel }: TurnstileProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  useEffect(() => {
    if (!TURNSTILE_ENABLED) return;
    let cancelled = false;

    void loadTurnstile()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: SITE_KEY,
          theme: 'auto',
          size: 'flexible',
          callback: (token) => onTokenRef.current(token),
          'expired-callback': () => onTokenRef.current(null),
          'error-callback': () => onTokenRef.current(null),
        });
      })
      .catch(() => {
        // Script blocked (extension/network) — fail open: no token required.
        if (!cancelled) onTokenRef.current(null);
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Widget already torn down — ignore.
        }
        widgetIdRef.current = null;
      }
    };
  }, []);

  if (!TURNSTILE_ENABLED) return null;
  return <div ref={containerRef} className="min-h-[65px]" aria-label={ariaLabel} data-testid="turnstile-widget" />;
}
