// driveErrorMap (T-GDRIVE-72) — the single machine-readable Drive error-code →
// UI mapping table. `<DriveErrorAlert>` and tests both consume this; it is the
// only place that decides "what does the user see + what can they do" for a
// given Drive failure.
//
// ──────────────────────────────────────────────────────────────────────────
// Two code vocabularies, one table
// --------------------------------
// 1. RAW backend codes — what `ApiError.code` actually holds. The Drive routes
//    throw `ServiceError` and `handleServiceError` returns the *enum* value
//    verbatim (nexvert-backend src/errors/service-error.ts → the 19 `DRIVE_*`
//    enum members reachable by a FE caller). These are what we receive at
//    runtime, so they MUST all be present here.
// 2. FRIENDLY codes — the user-facing taxonomy the copy was authored against
//    (public/locales/<locale>/integrations.drive.json → `errors.code.*`, 32 of
//    them + a `DRIVE_UNKNOWN` fallback, per PRD-34h §6). The backend does not
//    emit these directly; this table bridges each raw code onto a friendly
//    `messageKey` so the authored copy is reused rather than duplicated. We
//    also index the friendly codes themselves so a surface that already has a
//    friendly code (or a test asserting against the authored vocabulary)
//    resolves identically.
//
// `messageKey` / `titleKey` are namespace-relative keys inside
// `integrations.drive` — callers resolve them with
// `useTranslation('integrations.drive')`.
//
// `action` is the SINGLE primary recovery affordance the alert should offer
// (kept to one to respect Hick's law at the moment of failure). The alert maps
// it to a localized button via `errors.action.<action>` and an onClick the
// host wires (reconnect → /settings/connections, upgrade → /pricing, retry →
// caller-supplied retry fn, openDrive → external, none → no button).
// ──────────────────────────────────────────────────────────────────────────

/** The recovery affordance an error maps to. `none` renders message-only. */
export type DriveErrorAction =
  | 'retry'
  | 'reconnect'
  | 'upgrade'
  | 'openSettings'
  | 'openDrive'
  | 'contactSupport'
  | 'dismiss'
  | 'none';

export interface DriveErrorUi {
  /** `integrations.drive` key for the alert title. */
  titleKey: string;
  /** `integrations.drive` key for the body copy (an `errors.code.*` entry). */
  messageKey: string;
  /** The single primary recovery action the alert should surface. */
  action: DriveErrorAction;
}

/** Friendly fallback used when a code is unknown / non-`ApiError`. */
export const DRIVE_UNKNOWN_CODE = 'DRIVE_UNKNOWN';

const FALLBACK_UI: DriveErrorUi = {
  titleKey: 'errors.title.generic',
  messageKey: 'errors.code.DRIVE_UNKNOWN',
  action: 'retry',
};

// ── Title keys ──────────────────────────────────────────────────────────────
// Grouped so several codes can share one title without repeating the literal.
const T = {
  generic: 'errors.title.generic',
  connection: 'errors.title.connection',
  permission: 'errors.title.permission',
  plan: 'errors.title.plan',
  import: 'errors.title.import',
  export: 'errors.title.export',
  config: 'errors.title.config',
  quota: 'errors.title.quota',
} as const;

/**
 * The authoritative table. Keys cover BOTH vocabularies (see file header).
 * Every value's `messageKey` points at an existing `errors.code.*` entry so no
 * new body copy is invented here.
 */
export const DRIVE_ERROR_MAP: Record<string, DriveErrorUi> = {
  // ── RAW backend enum codes (ApiError.code at runtime) ─────────────────────
  // Plan gate (403).
  DRIVE_PLAN_REQUIRED: { titleKey: T.plan, messageKey: 'errors.code.DRIVE_PLAN_REQUIRED', action: 'upgrade' },
  // Connect / OAuth (Phase 1).
  DRIVE_NOT_CONFIGURED: { titleKey: T.config, messageKey: 'errors.code.DRIVE_CONFIG_MISSING', action: 'contactSupport' },
  DRIVE_REDIRECT_NOT_ALLOWLISTED: { titleKey: T.config, messageKey: 'errors.code.DRIVE_OAUTH_CLIENT_MISCONFIG', action: 'contactSupport' },
  DRIVE_TOKEN_EXCHANGE_FAILED: { titleKey: T.connection, messageKey: 'errors.code.DRIVE_OAUTH_CODE_EXCHANGE_FAIL', action: 'retry' },
  DRIVE_TOKEN_REFRESH_FAILED: { titleKey: T.connection, messageKey: 'errors.code.DRIVE_TOKEN_REFRESH_FAIL', action: 'retry' },
  // invalid_grant — the grant is dead; only a reconnect fixes it.
  DRIVE_RECONNECT_REQUIRED: { titleKey: T.connection, messageKey: 'errors.code.DRIVE_REAUTH_REQUIRED', action: 'reconnect' },
  DRIVE_NO_REFRESH_TOKEN: { titleKey: T.connection, messageKey: 'errors.code.DRIVE_REAUTH_REQUIRED', action: 'reconnect' },
  // Runtime: no active connection.
  DRIVE_NOT_CONNECTED: { titleKey: T.connection, messageKey: 'errors.code.DRIVE_NOT_CONNECTED', action: 'reconnect' },
  // Import (Phase 2).
  DRIVE_IMPORT_FAILED: { titleKey: T.import, messageKey: 'errors.code.DRIVE_IMPORT_NETWORK_FAIL', action: 'retry' },
  // Functional core (scope upgrade / folder / bulk export).
  DRIVE_SCOPE_ALREADY_GRANTED: { titleKey: T.permission, messageKey: 'errors.code.DRIVE_SCOPE_UPGRADE_NEEDED', action: 'none' },
  DRIVE_FOLDER_CREATE_FAILED: { titleKey: T.export, messageKey: 'errors.code.DRIVE_EXPORT_FOLDER_GONE', action: 'reconnect' },
  DRIVE_BULK_EXPORT_EMPTY: { titleKey: T.export, messageKey: 'errors.code.DRIVE_UNKNOWN', action: 'dismiss' },
  DRIVE_EXPORT_FAILED: { titleKey: T.export, messageKey: 'errors.code.DRIVE_EXPORT_NETWORK_FAIL', action: 'retry' },
  // DEK rotation (operator-side; a FE caller can theoretically surface them).
  DRIVE_DEK_ROTATION_NOT_FOUND: { titleKey: T.generic, messageKey: 'errors.code.DRIVE_UNKNOWN', action: 'contactSupport' },
  DRIVE_DEK_ROTATION_INVALID_STATE: { titleKey: T.generic, messageKey: 'errors.code.DRIVE_UNKNOWN', action: 'contactSupport' },
  DRIVE_DEK_ROTATION_SELF_APPROVAL: { titleKey: T.generic, messageKey: 'errors.code.DRIVE_UNKNOWN', action: 'contactSupport' },
  DRIVE_DEK_ROTATION_TOKEN_INVALID: { titleKey: T.generic, messageKey: 'errors.code.DRIVE_UNKNOWN', action: 'contactSupport' },
  DRIVE_DEK_ROTATION_EXPIRED: { titleKey: T.generic, messageKey: 'errors.code.DRIVE_UNKNOWN', action: 'contactSupport' },
  DRIVE_DEK_TARGET_MISSING: { titleKey: T.config, messageKey: 'errors.code.DRIVE_CONFIG_MISSING', action: 'contactSupport' },

  // ── FRIENDLY codes (authored taxonomy — PRD-34h §6) ───────────────────────
  // OAuth surface.
  DRIVE_OAUTH_STATE_INVALID: { titleKey: T.connection, messageKey: 'errors.code.DRIVE_OAUTH_STATE_INVALID', action: 'reconnect' },
  DRIVE_OAUTH_USER_DENIED: { titleKey: T.permission, messageKey: 'errors.code.DRIVE_OAUTH_USER_DENIED', action: 'reconnect' },
  DRIVE_OAUTH_SCOPE_INCOMPLETE: { titleKey: T.permission, messageKey: 'errors.code.DRIVE_OAUTH_SCOPE_INCOMPLETE', action: 'reconnect' },
  DRIVE_OAUTH_CLIENT_MISCONFIG: { titleKey: T.config, messageKey: 'errors.code.DRIVE_OAUTH_CLIENT_MISCONFIG', action: 'contactSupport' },
  DRIVE_OAUTH_CODE_EXCHANGE_FAIL: { titleKey: T.connection, messageKey: 'errors.code.DRIVE_OAUTH_CODE_EXCHANGE_FAIL', action: 'retry' },
  DRIVE_OAUTH_ACCOUNT_CONFLICT: { titleKey: T.connection, messageKey: 'errors.code.DRIVE_OAUTH_ACCOUNT_CONFLICT', action: 'openSettings' },
  DRIVE_OAUTH_ID_TOKEN_INVALID: { titleKey: T.connection, messageKey: 'errors.code.DRIVE_OAUTH_ID_TOKEN_INVALID', action: 'retry' },
  DRIVE_OAUTH_GOOGLE_TIMEOUT: { titleKey: T.connection, messageKey: 'errors.code.DRIVE_OAUTH_GOOGLE_TIMEOUT', action: 'retry' },
  DRIVE_OAUTH_ENCRYPTION_FAIL: { titleKey: T.connection, messageKey: 'errors.code.DRIVE_OAUTH_ENCRYPTION_FAIL', action: 'retry' },
  DRIVE_OAUTH_DB_WRITE_FAIL: { titleKey: T.connection, messageKey: 'errors.code.DRIVE_OAUTH_DB_WRITE_FAIL', action: 'retry' },
  DRIVE_OAUTH_DISCONNECT_FAIL: { titleKey: T.connection, messageKey: 'errors.code.DRIVE_OAUTH_DISCONNECT_FAIL', action: 'retry' },
  DRIVE_OAUTH_STATUS_READ_FAIL: { titleKey: T.connection, messageKey: 'errors.code.DRIVE_OAUTH_STATUS_READ_FAIL', action: 'retry' },
  // Connection lifecycle.
  DRIVE_REAUTH_REQUIRED: { titleKey: T.connection, messageKey: 'errors.code.DRIVE_REAUTH_REQUIRED', action: 'reconnect' },
  DRIVE_RATE_LIMITED: { titleKey: T.generic, messageKey: 'errors.code.DRIVE_RATE_LIMITED', action: 'retry' },
  DRIVE_CONFIG_MISSING: { titleKey: T.config, messageKey: 'errors.code.DRIVE_CONFIG_MISSING', action: 'contactSupport' },
  DRIVE_TOKEN_REFRESH_FAIL: { titleKey: T.connection, messageKey: 'errors.code.DRIVE_TOKEN_REFRESH_FAIL', action: 'retry' },
  DRIVE_SCOPE_UPGRADE_NEEDED: { titleKey: T.permission, messageKey: 'errors.code.DRIVE_SCOPE_UPGRADE_NEEDED', action: 'none' },
  // Import surface.
  DRIVE_IMPORT_UNEXPORTABLE: { titleKey: T.import, messageKey: 'errors.code.DRIVE_IMPORT_UNEXPORTABLE', action: 'dismiss' },
  DRIVE_IMPORT_FILE_GONE: { titleKey: T.import, messageKey: 'errors.code.DRIVE_IMPORT_FILE_GONE', action: 'dismiss' },
  DRIVE_IMPORT_NETWORK_FAIL: { titleKey: T.import, messageKey: 'errors.code.DRIVE_IMPORT_NETWORK_FAIL', action: 'retry' },
  DRIVE_IMPORT_OVERSIZE: { titleKey: T.import, messageKey: 'errors.code.DRIVE_IMPORT_OVERSIZE', action: 'upgrade' },
  // Export surface.
  DRIVE_EXPORT_QUOTA_EXCEEDED: { titleKey: T.quota, messageKey: 'errors.code.DRIVE_EXPORT_QUOTA_EXCEEDED', action: 'openDrive' },
  DRIVE_EXPORT_FOLDER_GONE: { titleKey: T.export, messageKey: 'errors.code.DRIVE_EXPORT_FOLDER_GONE', action: 'reconnect' },
  DRIVE_EXPORT_FILENAME_INVALID: { titleKey: T.export, messageKey: 'errors.code.DRIVE_EXPORT_FILENAME_INVALID', action: 'dismiss' },
  DRIVE_EXPORT_NAME_COLLISION_LIMIT: { titleKey: T.export, messageKey: 'errors.code.DRIVE_EXPORT_NAME_COLLISION_LIMIT', action: 'dismiss' },
  DRIVE_EXPORT_TOKEN_EXPIRED_MID_UPLOAD: { titleKey: T.connection, messageKey: 'errors.code.DRIVE_EXPORT_TOKEN_EXPIRED_MID_UPLOAD', action: 'none' },
  DRIVE_EXPORT_ARTIFACT_GONE: { titleKey: T.export, messageKey: 'errors.code.DRIVE_EXPORT_ARTIFACT_GONE', action: 'dismiss' },
  DRIVE_EXPORT_NETWORK_FAIL: { titleKey: T.export, messageKey: 'errors.code.DRIVE_EXPORT_NETWORK_FAIL', action: 'retry' },
  DRIVE_EXPORT_DAILY_LIMIT: { titleKey: T.quota, messageKey: 'errors.code.DRIVE_EXPORT_DAILY_LIMIT', action: 'dismiss' },
  DRIVE_EXPORT_OVERSIZE: { titleKey: T.quota, messageKey: 'errors.code.DRIVE_EXPORT_OVERSIZE', action: 'upgrade' },
  // Fallback.
  DRIVE_UNKNOWN: FALLBACK_UI,
};

/**
 * Resolve a Drive error code (raw enum OR friendly) to its UI descriptor.
 * Unknown / undefined / non-Drive codes fall back to the generic retry alert,
 * so the alert always has something safe to render. Pure + side-effect-free so
 * tests can assert the table directly.
 */
export function resolveDriveError(code: string | null | undefined): DriveErrorUi {
  if (!code) return FALLBACK_UI;
  return DRIVE_ERROR_MAP[code] ?? FALLBACK_UI;
}
