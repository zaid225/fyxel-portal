// Google Drive Picker hook (Google Drive Phase 2 — Import).
//
// Surface:
//   fetchPickerCredentials(token) — GET /api/drive/picker-token → the short-lived
//     OAuth access token + the Picker `appId` (numeric project number) + the
//     browser `apiKey` (DRIVE_PICKER_API_KEY). Credentials are fetched fresh per
//     picker open: the access token carries its own expiry and the backend
//     re-mints it (KV-cached) on each call.
//   loadPickerApi() — idempotently injects https://apis.google.com/js/api.js and
//     `gapi.load('picker')`, resolving once `window.google.picker` is ready.
//   openDrivePicker({...}) — builds a DocsView picker with the supplied creds and
//     maps PICKED documents to `{ fileId, name, sizeBytes, mimeType }`.
//   useDrivePicker() — React wrapper that pulls a Clerk token, fetches creds,
//     loads the SDK, and opens the picker; exposes `openPicker(opts)` + `loading`.
//
// ──────────────────────────────────────────────────────────────────────────
// Why the raw imperative Picker API (not the <drive-picker> web component):
//
// We already mint the OAuth access token server-side (Phase 1 connection +
// Phase 2 `getFreshDriveAccessToken`), so we drive the Picker with an existing
// `oauth-token` rather than letting the SDK run its own consent flow. The raw
// `google.picker.PickerBuilder` surface (setOAuthToken / setDeveloperKey /
// setAppId / setCallback) is the stable, long-lived API the web component wraps
// 1:1 — verified against Google's Picker docs (Action.PICKED →
// Response.DOCUMENTS, Document.ID/NAME/MIME_TYPE/sizeBytes). Loading just the
// picker module keeps the injected surface minimal.
// ──────────────────────────────────────────────────────────────────────────

import { useCallback, useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { api } from '@/lib/api';

const PICKER_TOKEN_PATH = '/api/drive/picker-token';
const GAPI_LOADER_URL = 'https://apis.google.com/js/api.js';

export interface PickerCredentials {
  accessToken: string;
  appId: string;
  apiKey: string;
}

interface PickerTokenEnvelope {
  success: true;
  data: PickerCredentials;
}

/** A file the user selected in the Picker, normalised for the run request. */
export interface PickedDriveFile {
  fileId: string;
  name: string;
  /** Advisory only — the backend re-fetches authoritative metadata. May be 0. */
  sizeBytes: number;
  mimeType: string;
}

/** The subset of picker creds a caller needs to forward to a server-side ingest. */
export interface PickedDriveCredentials {
  /** Short-lived `drive.file` OAuth access token used to drive the picker. */
  accessToken: string;
}

export interface OpenDrivePickerOptions extends PickerCredentials {
  /**
   * Called with the selected files when the user confirms a selection. The
   * second arg carries the picker's short-lived `accessToken` so a caller can
   * forward it to a server-side Drive ingest (node `/uploads/from-drive`)
   * without re-fetching credentials.
   */
  onPicked: (files: PickedDriveFile[], creds: PickedDriveCredentials) => void;
  /** Called if the user dismisses the picker without selecting. */
  onCancelled?: () => void;
  /** Restrict the Picker to specific MIME types (comma-joined for the SDK). */
  mimeTypes?: string[];
}

// ── Minimal ambient typing for the Google Picker SDK ──────────────────────
// We do not depend on @types/google.picker (not installed); declare just the
// slice we touch. `unknown`-typed builder methods are intentional — we only
// call them fluently and never read their results.
interface GapiGlobal {
  load(module: 'picker', callback: () => void): void;
}
interface PickerDocument {
  [field: string]: unknown;
}
interface PickerResponse {
  [field: string]: unknown;
}
interface PickerBuilderLike {
  addView(view: unknown): PickerBuilderLike;
  setOAuthToken(token: string): PickerBuilderLike;
  setDeveloperKey(key: string): PickerBuilderLike;
  setAppId(appId: string): PickerBuilderLike;
  setCallback(cb: (data: PickerResponse) => void): PickerBuilderLike;
  build(): { setVisible(visible: boolean): void };
}
interface DocsViewLike {
  setIncludeFolders(include: boolean): DocsViewLike;
  setMimeTypes(mimeTypes: string): DocsViewLike;
}
interface GooglePickerNamespace {
  PickerBuilder: new () => PickerBuilderLike;
  DocsView: new () => DocsViewLike;
  Action: { PICKED: string };
  Response: { ACTION: string; DOCUMENTS: string };
  Document: { ID: string; NAME: string; MIME_TYPE: string };
}
interface GoogleGlobal {
  picker?: GooglePickerNamespace;
}

declare global {
  interface Window {
    gapi?: GapiGlobal;
    google?: GoogleGlobal;
  }
}

/**
 * GET /api/drive/picker-token → `{ accessToken, appId, apiKey }`.
 * Unwraps the `{ success, data }` envelope. Throws a typed `ApiError`
 * (e.g. `DRIVE_NOT_CONNECTED`, `DRIVE_RECONNECT_REQUIRED`) on failure so the
 * caller can render localized copy.
 */
export async function fetchPickerCredentials(
  token: string | null | undefined,
): Promise<PickerCredentials> {
  const res = await api.get<PickerTokenEnvelope>(PICKER_TOKEN_PATH, {
    token: token ?? undefined,
  });
  return res.data;
}

let pickerApiPromise: Promise<void> | null = null;

/**
 * Idempotently inject the gapi loader and load the `picker` module. Resolves
 * once `window.google.picker` is available. Subsequent calls reuse the same
 * in-flight / settled promise so the script is injected at most once.
 */
export function loadPickerApi(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Picker API requires a browser environment'));
  }
  if (window.google?.picker) return Promise.resolve();
  if (pickerApiPromise) return pickerApiPromise;

  pickerApiPromise = new Promise<void>((resolve, reject) => {
    const onLoaderReady = () => {
      const gapi = window.gapi;
      if (!gapi) {
        pickerApiPromise = null;
        reject(new Error('gapi failed to load'));
        return;
      }
      gapi.load('picker', () => {
        if (window.google?.picker) {
          resolve();
        } else {
          pickerApiPromise = null;
          reject(new Error('google.picker failed to initialize'));
        }
      });
    };

    // Reuse an existing loader tag if one is already on the page.
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GAPI_LOADER_URL}"]`,
    );
    if (existing) {
      if (window.gapi) {
        onLoaderReady();
      } else {
        existing.addEventListener('load', onLoaderReady, { once: true });
        existing.addEventListener(
          'error',
          () => {
            pickerApiPromise = null;
            reject(new Error('Failed to load the Google API loader'));
          },
          { once: true },
        );
      }
      return;
    }

    const script = document.createElement('script');
    script.src = GAPI_LOADER_URL;
    script.async = true;
    script.defer = true;
    script.onload = onLoaderReady;
    script.onerror = () => {
      pickerApiPromise = null;
      reject(new Error('Failed to load the Google API loader'));
    };
    document.head.appendChild(script);
  });

  return pickerApiPromise;
}

/**
 * Build + show a Drive Picker for the given credentials. Assumes the Picker
 * SDK is already loaded (call `loadPickerApi()` first). Maps PICKED documents
 * to `PickedDriveFile`. No-ops gracefully if the SDK is unexpectedly absent.
 */
export function openDrivePicker(opts: OpenDrivePickerOptions): void {
  const picker = window.google?.picker;
  if (!picker) throw new Error('Google Picker SDK is not loaded');

  const docsView = new picker.DocsView();
  docsView.setIncludeFolders(false);
  if (opts.mimeTypes && opts.mimeTypes.length > 0) {
    docsView.setMimeTypes(opts.mimeTypes.join(','));
  }

  const pickerInstance = new picker.PickerBuilder()
    .addView(docsView)
    .setOAuthToken(opts.accessToken)
    .setDeveloperKey(opts.apiKey)
    .setAppId(opts.appId)
    .setCallback((data: PickerResponse) => {
      const action = data[picker.Response.ACTION];
      if (action !== picker.Action.PICKED) {
        if (action === 'cancel') opts.onCancelled?.();
        return;
      }
      const docs = (data[picker.Response.DOCUMENTS] as PickerDocument[] | undefined) ?? [];
      const files: PickedDriveFile[] = docs.map((doc) => ({
        fileId: String(doc[picker.Document.ID] ?? ''),
        name: String(doc[picker.Document.NAME] ?? ''),
        // sizeBytes is not part of the canonical Document constants and is
        // absent for some file types — read it loosely; the backend re-fetches
        // authoritative metadata, so this is advisory only.
        sizeBytes: typeof doc.sizeBytes === 'number' ? doc.sizeBytes : Number(doc.sizeBytes ?? 0) || 0,
        mimeType: String(doc[picker.Document.MIME_TYPE] ?? ''),
      }));
      opts.onPicked(files, { accessToken: opts.accessToken });
    })
    .build();

  pickerInstance.setVisible(true);
}

export interface UseDrivePickerResult {
  /**
   * Fetch fresh credentials, load the SDK, and open the Picker. Resolves once
   * the picker is shown (selection arrives via `opts.onPicked`). Rejects with a
   * typed `ApiError` if credentials can't be fetched — callers toast it.
   */
  openPicker: (opts: {
    onPicked: (files: PickedDriveFile[], creds: PickedDriveCredentials) => void;
    onCancelled?: () => void;
    mimeTypes?: string[];
  }) => Promise<void>;
  /** True while credentials are being fetched / the SDK is loading. */
  loading: boolean;
  /**
   * The error thrown by the most recent `openPicker` (credential fetch or SDK
   * load), or null. Hosts pass this through `classifyPickerError` (see
   * `@/components/drive/DrivePickerStates`) to render network / forbidden /
   * connect-prompt UI without re-implementing the mapping. Cleared on the next
   * open attempt. The hook STILL rejects `openPicker` so existing toast-based
   * callers are unaffected — this is an additive read-only surface.
   */
  error: unknown;
}

/**
 * React wrapper around the Picker primitives. Pulls a Clerk token, fetches
 * picker credentials, loads the SDK, and opens the picker. Surfaces a `loading`
 * flag for the trigger button.
 */
export function useDrivePicker(): UseDrivePickerResult {
  const { getToken } = useAuth();
  const [loading, setLoading] = useState(false);
  // Additive (T-GDRIVE-28): expose the last open failure so hosts can render
  // the DrivePickerStates network/forbidden/connect surfaces. `openPicker`
  // still rejects, so toast-based callers are unchanged.
  const [error, setError] = useState<unknown>(null);

  const openPicker = useCallback<UseDrivePickerResult['openPicker']>(
    async ({ onPicked, onCancelled, mimeTypes }) => {
      setLoading(true);
      setError(null);
      try {
        const token = await getToken();
        const [creds] = await Promise.all([
          fetchPickerCredentials(token),
          loadPickerApi(),
        ]);
        openDrivePicker({ ...creds, onPicked, onCancelled, mimeTypes });
      } catch (err) {
        setError(err);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [getToken],
  );

  return { openPicker, loading, error };
}
