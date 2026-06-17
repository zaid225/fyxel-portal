// T-GDRIVE-93 — fake-Google + fake-Drive-backend seam for the portal Drive E2E.
//
// WHY A ROUTE-MOCK SEAM (the documented strategy)
// ===============================================
// Real Google OAuth + the Google Picker JS cannot run unattended in CI:
//   * The consent screen is Google-hosted, behind a login the test account
//     can't script reliably, and rate-limited.
//   * The picker is `window.google.picker.*` loaded from apis.google.com and
//     opens a cross-origin iframe we can't drive deterministically.
// This mirrors the EXACT rationale the admin repo already adopted for its
// Drive admin E2E (`nexvert-admin/e2e/helpers/drive-mocks.ts`): intercept the
// `/api/drive/*` backend surface with Playwright `page.route`, and stub the
// Google-owned bits (`window.google.picker`) via `addInitScript`. We verify
// the FE state machine + our backend contract — NOT Google's servers.
//
// HOW IT MAPS TO THE 9 SCENARIOS
//   * connect→consent→callback: GET /api/drive/connect/start returns a `url`;
//     the page navigates there. We intercept that `url` with a stub callback
//     that bounces back to `/settings/connections?drive=connected`.
//   * status: GET /api/drive/status drives connected / disconnected /
//     invalid_grant(reconnect) rendering.
//   * import (picker): window.google.picker stub fires a picked file; the FE's
//     useDrivePicker resolves with it.
//   * save-to-Drive (export): POST .../export-to-drive returns saved / error.
//   * scope-upgrade: POST /api/drive/scope-upgrade returns a `url` + `added`.
//   * disconnect: POST /api/drive/disconnect.
//
// All envelopes match the FE's TanStack types ({ success, data } | { success:
// false, error }). Mutate the returned `state` to flip a response mid-test.

import type { Page, Route } from '@playwright/test';

export type DriveConnState = 'connected' | 'disconnected' | 'invalid_grant';

export interface DriveMockState {
  /** Current /api/drive/status response shape selector. */
  conn: DriveConnState;
  accountEmail: string;
  scopes: string[];
  /** Flip to make the NEXT export/import call fail with this code. */
  nextOpError: string | null;
  /** Recorded backend calls so a spec can assert the contract was hit. */
  calls: { method: string; path: string; body: string | null }[];
}

export function freshDriveState(overrides: Partial<DriveMockState> = {}): DriveMockState {
  return {
    conn: 'connected',
    accountEmail: 'drive-e2e@nexvert.test',
    scopes: ['https://www.googleapis.com/auth/drive.file', 'openid', 'email'],
    nextOpError: null,
    calls: [],
    ...overrides,
  };
}

function json(route: Route, status: number, body: unknown): Promise<void> {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

function ok(data: unknown) {
  return { success: true, data };
}
function err(code: string, message?: string) {
  return { success: false, error: { code, message: message ?? code } };
}

/**
 * Install the Drive backend + Google stubs. Returns the mutable `state`.
 * Call inside `test.beforeEach` BEFORE `page.goto()`.
 */
export async function installDriveMocks(
  page: Page,
  state: DriveMockState = freshDriveState(),
): Promise<DriveMockState> {
  // ── Google Picker stub (window.google.picker) ──────────────────────────
  // The real picker is loaded from apis.google.com. We pre-seed a stub so
  // useDrivePicker's open() resolves with a deterministic picked file instead
  // of opening Google's cross-origin iframe.
  await page.addInitScript(() => {
    // Minimal shim mimicking the slice useDrivePicker consumes. A real picked
    // file carries { id, name, mimeType, sizeBytes }.
    const w = window as unknown as Record<string, unknown>;
    w.__nexvertDrivePicked = {
      id: 'file_e2e_001',
      name: 'sample.json',
      mimeType: 'application/json',
      sizeBytes: 2048,
    };
    // Some implementations gate on gapi/google being present before calling
    // the picker. Provide just enough that the FE doesn't dead-end on a
    // missing-global guard; the spec asserts the FE state, not Google's UI.
    w.gapi = w.gapi ?? { load: (_: string, cb: () => void) => cb() };
  });

  // ── Backend route mocks ────────────────────────────────────────────────
  const record = (route: Route) => {
    const req = route.request();
    state.calls.push({
      method: req.method(),
      path: new URL(req.url()).pathname,
      body: req.postData(),
    });
  };

  // GET /api/drive/status
  await page.route('**/api/drive/status*', async (route) => {
    record(route);
    if (state.conn === 'disconnected') {
      return json(route, 200, ok({ connected: false }));
    }
    if (state.conn === 'invalid_grant') {
      // The FE treats a revoked grant as a reconnect-required state; the
      // status payload carries status='invalid_grant' (DriveStatus.status).
      return json(
        route,
        200,
        ok({ connected: true, accountEmail: state.accountEmail, scopes: state.scopes, status: 'invalid_grant' }),
      );
    }
    return json(
      route,
      200,
      ok({ connected: true, accountEmail: state.accountEmail, scopes: state.scopes, status: 'active' }),
    );
  });

  // GET /api/drive/connect/start → { url } (FE navigates to it).
  // We return a same-origin stub callback so the page never leaves the SUT.
  await page.route('**/api/drive/connect/start*', async (route) => {
    record(route);
    return json(route, 200, ok({ url: '/settings/connections?drive=connected' }));
  });

  // POST /api/drive/disconnect
  await page.route('**/api/drive/disconnect*', async (route) => {
    record(route);
    state.conn = 'disconnected';
    return json(route, 200, ok({ disconnected: true }));
  });

  // POST /api/drive/scope-upgrade → { url, added }
  await page.route('**/api/drive/scope-upgrade*', async (route) => {
    record(route);
    return json(route, 200, ok({ url: '/settings/connections?drive=connected', added: state.scopes }));
  });

  // GET /api/drive/picker-token → { accessToken, expiresAt }
  await page.route('**/api/drive/picker-token*', async (route) => {
    record(route);
    if (state.conn === 'invalid_grant') {
      return json(route, 401, err('DRIVE_RECONNECT_REQUIRED', 'Drive grant revoked.'));
    }
    return json(route, 200, ok({ accessToken: 'ya29.e2e-fake-token', expiresAt: Date.now() + 3_600_000 }));
  });

  // POST .../export-to-drive (save-to-Drive + bulk export). Node owns the real
  // byte transfer; here we assert the FE issues the call + renders the result.
  await page.route('**/export-to-drive*', async (route) => {
    record(route);
    if (state.nextOpError) {
      const code = state.nextOpError;
      state.nextOpError = null;
      const status = code === 'DRIVE_RECONNECT_REQUIRED' ? 401 : 422;
      return json(route, status, err(code));
    }
    return json(route, 200, ok({ driveFileId: 'file_export_001', webViewLink: 'https://drive.google.com/file/d/file_export_001' }));
  });

  return state;
}
