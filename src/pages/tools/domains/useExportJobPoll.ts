// Shared export-job poll + download mechanics for the two `export_records`
// pipelines the Domain Valuation hub drives: CSV bulk valuation
// (`DomainsBulkTab.tsx`, tool `valuation_bulk`) and the portfolio PDF report
// (`DomainsPortfoliosTab.tsx`, tool `report_pdf`). Both intake through a
// fyxel-backend POST that creates a queued `export_records` row, enqueue the
// actual render via `createJob` on the node media API, and poll the SAME
// fyxel-backend endpoint — `GET /api/domains/bulk/:id` is format-agnostic
// despite the name (it reads `export_records` by id with no `format`
// filter — verified in routes/domains/index.ts), so both tools' export
// records poll through it. Presentation (what UI to show per phase, what
// state to keep) stays in each tab; this hook only owns the "ask the
// backend every ~3s until done/failed" loop and the on-demand presigned
// download, so neither tab re-implements the poll timer / cancellation-on-
// unmount / transient-poll-failure-retry logic.
import { useCallback, useEffect, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { getExportDownload } from '@/lib/mediaApi';
import { getBulkStatus, type BulkStatusResponseData } from '@/lib/domainsApi';

const POLL_MS = 3000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function useExportJobPoll() {
  const { getAuthToken } = useAuth();
  const cancelledRef = useRef(false);

  useEffect(
    () => () => {
      cancelledRef.current = true;
    },
    [],
  );

  /**
   * Polls `GET /api/domains/bulk/:exportRecordId` every ~3s, invoking
   * `onUpdate` after each successful poll, until the record reaches a
   * terminal status (`done` | `failed`) or the caller's component unmounts.
   * A single dropped poll request is swallowed and retried next tick rather
   * than surfaced as an error — only a genuinely terminal status ends the
   * loop. Requires a signed-in session; no-ops (resolves immediately) if
   * the caller has no token, mirroring every other domains fetch's posture.
   */
  const poll = useCallback(
    async (exportRecordId: string, onUpdate: (status: BulkStatusResponseData) => void): Promise<void> => {
      const token = await getAuthToken();
      if (!token) return;
      for (;;) {
        await sleep(POLL_MS);
        if (cancelledRef.current) return;
        let res: BulkStatusResponseData;
        try {
          res = await getBulkStatus(token, exportRecordId);
        } catch {
          continue;
        }
        if (cancelledRef.current) return;
        onUpdate(res);
        if (res.status === 'done' || res.status === 'failed') return;
      }
    },
    [getAuthToken],
  );

  /** Fetches a fresh presigned URL for a `done` export record and opens it in a new tab. Throws on failure — callers toast. */
  const download = useCallback(
    async (exportRecordId: string): Promise<void> => {
      const token = await getAuthToken();
      if (!token) throw new Error('not signed in');
      const dl = await getExportDownload(token, exportRecordId);
      window.open(dl.url, '_blank', 'noopener');
    },
    [getAuthToken],
  );

  return { poll, download };
}
