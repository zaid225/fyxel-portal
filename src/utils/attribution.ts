// First-touch UTM attribution (AUTH-INIT-05).
//
// Captures UTM + landing-page + referrer data from the URL when a visitor
// arrives on /register, persists it in app-origin localStorage so it
// survives the /register → /verify-email → /dashboard flow, then forwards
// it to the worker on /api/users/initialize where it lands on
// `users.first_touch_*` columns.
//
// Adapted from sitewarming-user-portal/src/utils/attribution.ts. Differences:
//   - STORAGE_KEY = 'nexvert.attribution' (sitewarming used 'sw_app_attribution').
//   - OWN_HOSTNAMES rewritten for Nexvert domains. Includes `localhost` +
//     `127.0.0.1` so dev navigation between `app.nexvert.app` and
//     `localhost:5173` isn't misclassified as a `localhost` referral.
//   - persistAttributionFromExternal() dropped — only sitewarming needed it
//     (parked-domain auth-popup forwarding via postMessage). Nexvert has no
//     parked-domain flow at v1; the URL-param + document.referrer derivation
//     is sufficient.
//
// First-touch semantics: the ORIGINAL source wins on repeat visits. If a
// user lands on /register with `?utm_source=google`, leaves, then later
// returns directly to /register, localStorage still holds the google
// attribution. This matches GA's first-touch model and is the right call
// for "who acquired this user" reporting.
//
// Cross-origin note: nexvert.app (marketing site) and app.nexvert.app
// (this app) are different origins. The marketing site cannot share its
// localStorage with us; it appends UTM params to its outbound CTA URLs
// instead. We capture from those URL params here.

export interface Attribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
  initial_landing_page?: string;
  initial_referrer?: string;
}

const STORAGE_KEY = 'nexvert.attribution';

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof localStorage !== 'undefined';
}

// Hostnames considered "our own" — referrers from these should not be
// classified as referrals (they're cross-subdomain internal navigation).
// `localhost` + `127.0.0.1` are included so dev navigation between
// vite dev-server and the marketing site stub doesn't pollute attribution.
const OWN_HOSTNAMES = [
  'nexvert.app',
  'www.nexvert.app',
  'app.nexvert.app',
  'staging.nexvert.app',
  'staging.app.nexvert.app',
  'admin.nexvert.app',
  'localhost',
  '127.0.0.1',
];

function isOwnDomain(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^www\./, '');
  return OWN_HOSTNAMES.some((own) => h === own || h.endsWith('.' + own));
}

interface ReferrerClassification {
  source?: string;
  medium?: string;
}

// Classify document.referrer into derived (utm_source, utm_medium) when
// explicit URL params are absent. Pattern matches Google Analytics'
// "auto-detect channel grouping".
function classifyReferrer(referrerUrl: string): ReferrerClassification {
  try {
    const parsed = new URL(referrerUrl);
    const hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');

    if (isOwnDomain(hostname)) return {};

    // Search engines (includes Google country TLDs like google.co.uk, google.de)
    if (/^google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(hostname)) {
      return { source: 'google', medium: 'organic' };
    }
    const searchEngines: Record<string, string> = {
      'bing.com': 'bing',
      'duckduckgo.com': 'duckduckgo',
      'search.yahoo.com': 'yahoo',
      'yahoo.com': 'yahoo',
      'baidu.com': 'baidu',
      'yandex.com': 'yandex',
      'yandex.ru': 'yandex',
      'ecosia.org': 'ecosia',
      'brave.com': 'brave',
    };
    if (searchEngines[hostname]) {
      return { source: searchEngines[hostname], medium: 'organic' };
    }

    const social: Record<string, string> = {
      'twitter.com': 'twitter',
      'x.com': 'twitter',
      't.co': 'twitter',
      'facebook.com': 'facebook',
      'fb.com': 'facebook',
      'fb.me': 'facebook',
      'l.facebook.com': 'facebook',
      'lm.facebook.com': 'facebook',
      'linkedin.com': 'linkedin',
      'lnkd.in': 'linkedin',
      'instagram.com': 'instagram',
      'reddit.com': 'reddit',
      'out.reddit.com': 'reddit',
      'youtube.com': 'youtube',
      'youtu.be': 'youtube',
      'tiktok.com': 'tiktok',
      'pinterest.com': 'pinterest',
      'threads.net': 'threads',
      'bsky.app': 'bluesky',
      'producthunt.com': 'producthunt',
      'news.ycombinator.com': 'hackernews',
    };
    if (social[hostname]) {
      return { source: social[hostname], medium: 'social' };
    }

    const email: Record<string, string> = {
      'mail.google.com': 'gmail',
      'mail.yahoo.com': 'yahoo_mail',
      'outlook.live.com': 'outlook',
      'outlook.office.com': 'outlook',
      'mail.proton.me': 'protonmail',
      'mail.protonmail.com': 'protonmail',
    };
    if (email[hostname]) {
      return { source: email[hostname], medium: 'email' };
    }

    return { source: hostname, medium: 'referral' };
  } catch {
    return {};
  }
}

interface ClickIdResult {
  source?: string;
  medium?: string;
}

// Detect paid-traffic click IDs that ad platforms inject on outbound clicks.
function detectClickId(params: URLSearchParams): ClickIdResult {
  if (params.get('gclid')) return { source: 'google', medium: 'cpc' };
  if (params.get('gbraid') || params.get('wbraid')) return { source: 'google', medium: 'cpc' };
  if (params.get('fbclid')) return { source: 'facebook', medium: 'cpc' };
  if (params.get('msclkid')) return { source: 'bing', medium: 'cpc' };
  if (params.get('ttclid')) return { source: 'tiktok', medium: 'cpc' };
  if (params.get('li_fat_id')) return { source: 'linkedin', medium: 'cpc' };
  if (params.get('twclid')) return { source: 'twitter', medium: 'cpc' };
  if (params.get('epik')) return { source: 'pinterest', medium: 'cpc' };
  return {};
}

function readFromUrl(): Attribution {
  if (!isBrowser()) return {};
  const params = new URLSearchParams(window.location.search);
  const get = (key: string): string | undefined => {
    const value = params.get(key);
    return value && value.trim().length > 0 ? value : undefined;
  };

  const docReferrer =
    typeof document !== 'undefined' && document.referrer && document.referrer.trim().length > 0
      ? document.referrer
      : undefined;

  const result: Attribution = {
    utm_source: get('utm_source'),
    utm_medium: get('utm_medium'),
    utm_campaign: get('utm_campaign'),
    utm_content: get('utm_content'),
    utm_term: get('utm_term'),
    initial_landing_page: get('initial_landing_page'),
    initial_referrer: get('initial_referrer') || docReferrer,
  };

  // Derivation layer 1: paid-traffic click IDs.
  if (!result.utm_source) {
    const clickId = detectClickId(params);
    if (clickId.source) {
      result.utm_source = clickId.source;
      if (!result.utm_medium) result.utm_medium = clickId.medium;
    }
  }

  // Derivation layer 2: document.referrer hostname classification.
  if (!result.utm_source && docReferrer) {
    const classified = classifyReferrer(docReferrer);
    if (classified.source) {
      result.utm_source = classified.source;
      if (!result.utm_medium && classified.medium) result.utm_medium = classified.medium;
    }
  }

  return result;
}

function hasAnyValue(attr: Attribution): boolean {
  return Boolean(
    attr.utm_source ||
      attr.utm_medium ||
      attr.utm_campaign ||
      attr.utm_content ||
      attr.utm_term ||
      attr.initial_landing_page ||
      attr.initial_referrer
  );
}

// Column length limits in the backend users table:
//   utm_* fields            VARCHAR(255)
//   initial_landing_page    VARCHAR(500)
//   initial_referrer        VARCHAR(500)
// Truncate before writing so an unusually long document.referrer can NEVER
// cause the worker INSERT to throw a "value too long" error — signup must
// always succeed.
const UTM_MAX = 250;
const URL_MAX = 480;

function truncateForField(key: keyof Attribution, value: string): string {
  const limit = key === 'initial_landing_page' || key === 'initial_referrer' ? URL_MAX : UTM_MAX;
  return value.length > limit ? value.slice(0, limit) : value;
}

function compactAttribution(attr: Attribution): Attribution {
  const out: Attribution = {};
  (Object.keys(attr) as (keyof Attribution)[]).forEach((key) => {
    const value = attr[key];
    if (typeof value === 'string' && value.length > 0) {
      out[key] = truncateForField(key, value);
    }
  });
  return out;
}

/**
 * Capture attribution from the current URL into app-origin localStorage.
 *
 * Idempotent: if attribution is already stored, this is a no-op (first-touch
 * semantics — the original source wins). Call once on /register mount.
 */
export function captureAttributionFromUrl(): Attribution | null {
  if (!isBrowser()) return null;

  try {
    const existing = localStorage.getItem(STORAGE_KEY);
    if (existing) {
      try {
        return JSON.parse(existing) as Attribution;
      } catch {
        // Corrupt entry — fall through and overwrite below.
      }
    }

    const fromUrl = compactAttribution(readFromUrl());
    if (!hasAnyValue(fromUrl)) return null;

    localStorage.setItem(STORAGE_KEY, JSON.stringify(fromUrl));
    return fromUrl;
  } catch (err) {
    // Safari private mode, quota exceeded, etc. — silently degrade.
    console.warn('[attribution] capture skipped:', err);
    return null;
  }
}

/**
 * Read previously captured attribution from app-origin localStorage.
 *
 * Returns null if nothing was captured. Called on verify-email completion to
 * forward the attribution payload to the worker.
 */
export function getStoredAttribution(): Attribution | null {
  if (!isBrowser()) return null;

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Attribution;
    const safe = compactAttribution(parsed);
    return hasAnyValue(safe) ? safe : null;
  } catch (err) {
    console.warn('[attribution] read failed:', err);
    return null;
  }
}

/**
 * Clear stored attribution. Call after successful user initialization to
 * keep localStorage tidy. Safe to call even if nothing was stored.
 */
export function clearStoredAttribution(): void {
  if (!isBrowser()) return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore.
  }
}

// Browser-derived fallback helpers. All return undefined in non-browser
// contexts so callers can chain `|| 'fallback'`.

type DeviceClass = 'mobile' | 'tablet' | 'desktop';

function deriveDeviceClass(): DeviceClass | undefined {
  if (typeof navigator === 'undefined') return undefined;

  type UAData = { mobile?: boolean };
  const uaData = (navigator as Navigator & { userAgentData?: UAData }).userAgentData;
  if (uaData && typeof uaData.mobile === 'boolean') {
    return uaData.mobile ? 'mobile' : 'desktop';
  }

  const ua = navigator.userAgent || '';
  if (/iPad|Android(?!.*Mobile)|Tablet|PlayBook/i.test(ua)) return 'tablet';
  if (/Mobi|Android|iP(hone|od)|BlackBerry|IEMobile|Opera Mini/i.test(ua)) return 'mobile';
  return 'desktop';
}

function deriveLanguage(): string | undefined {
  if (typeof navigator === 'undefined') return undefined;
  return navigator.language || navigator.languages?.[0] || undefined;
}

function deriveLandingPath(): string | undefined {
  if (!isBrowser()) return undefined;
  const path = window.location.pathname || '';
  const search = window.location.search || '';
  const combined = path + search;
  return combined.length > 0 ? combined : undefined;
}

/**
 * Build the attribution payload to send to the worker's
 * /api/users/initialize endpoint. Always fills ALL 7 fields with sensible
 * values so the worker never receives undefined/empty — even when no URL
 * params, no referrer, no click IDs.
 *
 * Default values mirror GA conventions:
 *   - '(none)' / '(direct)' / '(organic)' / '(paid)' / '(social)' / '(email)' / '(referral)'
 *   - '(not set)' for unrecoverable fields (utm_content if no device class derivable)
 *
 * Defaults are filled at mutation time (here), NOT at capture time in
 * localStorage. This preserves first-touch capture: a later visit with REAL
 * UTM params can still overwrite the synthetic 'direct' default.
 */
export function getAttributionForMutation(): Attribution {
  const stored = getStoredAttribution();
  const pathname = isBrowser() ? window.location.pathname : '';

  const utm_source = stored?.utm_source || 'direct';

  let utm_medium = stored?.utm_medium;
  if (!utm_medium) {
    utm_medium = utm_source === 'direct' ? '(none)' : 'organic';
  }

  let utm_campaign = stored?.utm_campaign;
  if (!utm_campaign) {
    if (utm_source === 'direct') utm_campaign = '(direct)';
    else if (utm_medium === 'cpc') utm_campaign = '(paid)';
    else if (utm_medium === 'social') utm_campaign = '(social)';
    else if (utm_medium === 'email') utm_campaign = '(email)';
    else if (utm_medium === 'referral') utm_campaign = '(referral)';
    else utm_campaign = '(organic)';
  }

  const utm_content = stored?.utm_content || deriveDeviceClass() || '(not set)';
  const utm_term = stored?.utm_term || deriveLanguage() || '(not set)';

  const initial_landing_page =
    stored?.initial_landing_page || deriveLandingPath() || pathname || 'direct';
  const initial_referrer = stored?.initial_referrer || 'direct';

  return compactAttribution({
    utm_source,
    utm_medium,
    utm_campaign,
    utm_content,
    utm_term,
    initial_landing_page,
    initial_referrer,
  });
}
