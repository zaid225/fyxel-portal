// Multi-format report export for the AI Video Detector result.
//
//   Markdown  → structured .md (verdict, tiers, segments, evidence, caveat)
//   Word      → styled HTML saved as .doc (Word/Google-Docs open it natively)
//   PDF       → designed A4 via pdf-lib: verdict-colored header band, large
//               score, ruled sections, tier table (Helvetica is Latin-1 only,
//               so non-Latin chars degrade to '?' — MD/DOC/JSON keep them all)
//   JSON      → raw result object (handled by the page directly)
//
// All labels arrive from the page (built with t()) so exports follow the UI
// locale; the builders never hardcode display copy beyond structural glyphs.

import { downloadBlob, sanitizeForWinAnsi } from '@/lib/tools/export-text';
import type { VideoDetectDetail } from '@/lib/videoDetectApi';

export interface ReportLabels {
  title: string;
  generated: string;
  verdict: string;
  score: string;
  framesAnalyzed: string;
  tiersHeading: string;
  tierNames: Record<string, string>;
  tierStatus: Record<'ran' | 'skipped' | 'unavailable', string>;
  /** Specific skip-reason labels keyed by tier note (e.g. no_audio_stream). */
  tierNotes: Record<string, string>;
  segmentsHeading: string;
  noSegments: string;
  evidenceHeading: string;
  provenanceLine: string; // contains {generator}
  caveatHeading: string;
  caveat: string;
}

export interface ReportInput {
  aiPercent: number;
  bandLabel: string;
  band: 'likely-ai' | 'uncertain' | 'likely-real';
  framesAnalyzed?: number;
  onnxScored?: number;
  detail?: VideoDetectDetail;
  /** Original source filename, if any — drives a unique, descriptive report name. */
  sourceName?: string;
  /** 'image' skips video-only sections (flagged segments). Default 'video'. */
  kind?: 'video' | 'image';
  raw: unknown;
}

function nowStamp(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

/** Compact UTC stamp for filenames: YYYYMMDD-HHMM. */
function fileStamp(): string {
  return new Date().toISOString().replace(/[-:T]/g, '').slice(0, 13).replace(/(\d{8})(\d{4})/, '$1-$2');
}

/**
 * Unique, descriptive report basename derived from the analysed file, the
 * verdict, the score, and a timestamp — so every download is distinct AND
 * self-describing (e.g. `ai-report_my-clip_likely-real_36pct_20260723-1305`).
 */
export function reportBasename(input: ReportInput): string {
  const stem = (input.sourceName ?? 'video')
    .replace(/\.[a-z0-9]{1,6}$/i, '') // drop extension
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'video';
  return `ai-report_${stem}_${input.band}_${input.aiPercent}pct_${fileStamp()}`;
}

function clock(s: number): string {
  const total = Math.max(0, Math.round(s));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function pct(p: number | null | undefined): string {
  return typeof p === 'number' ? `${Math.round((p <= 1 ? p * 100 : p))}%` : '—';
}

// ── Markdown ─────────────────────────────────────────────────────────────────

export function buildMarkdownReport(input: ReportInput, L: ReportLabels): string {
  const d = input.detail;
  const lines: string[] = [
    `# ${L.title}`,
    '',
    `_${L.generated}: ${nowStamp()}_`,
    '',
    `## ${L.verdict}: ${input.bandLabel}`,
    '',
    `**${L.score}: ${input.aiPercent}%**`,
    typeof input.framesAnalyzed === 'number' ? `${L.framesAnalyzed}: ${input.framesAnalyzed}` : '',
    '',
  ];

  if (d?.provenance.c2pa_manifest && d.provenance.generator) {
    lines.push(`> ${L.provenanceLine.replace('{generator}', d.provenance.generator)}`, '');
  }

  if (d?.tiers.length) {
    lines.push(`## ${L.tiersHeading}`, '', '| | | |', '|---|---|---|');
    for (const tier of d.tiers) {
      const name = L.tierNames[tier.engine] ?? tier.engine;
      lines.push(`| ${name} | ${(L.tierNotes[tier.note] ?? L.tierStatus[tier.status])} | ${tier.status === 'ran' ? pct(tier.p_ai) : '—'} |`);
    }
    lines.push('');
  }

  if (input.kind !== 'image') {
    lines.push(`## ${L.segmentsHeading}`, '');
    if (d?.segments.length) {
      for (const s of d.segments) {
        lines.push(`- ${clock(s.start_s)}–${clock(s.end_s)} · ${pct(s.mean_score)} (${s.frame_count})`);
      }
    } else {
      lines.push(`_${L.noSegments}_`);
    }
    lines.push('');
  }

  if (d?.llm.evidence.length) {
    lines.push(`## ${L.evidenceHeading}`, '');
    for (const e of d.llm.evidence) lines.push(`- ${e}`);
    lines.push('');
  }

  lines.push(`## ${L.caveatHeading}`, '', L.caveat, '');
  return lines.filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
}

export function downloadMarkdownReport(input: ReportInput, L: ReportLabels): void {
  downloadBlob(`${reportBasename(input)}.md`, buildMarkdownReport(input, L), 'text/markdown');
}

// ── Word (.doc via HTML) ─────────────────────────────────────────────────────

const BAND_HEX: Record<ReportInput['band'], string> = {
  'likely-ai': '#b91c1c',
  uncertain: '#b45309',
  'likely-real': '#047857',
};

export function buildDocReport(input: ReportInput, L: ReportLabels): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const d = input.detail;
  const accent = BAND_HEX[input.band];

  const tierRows = (d?.tiers ?? [])
    .map(
      (t) =>
        `<tr><td>${esc(L.tierNames[t.engine] ?? t.engine)}</td>` +
        `<td>${esc((L.tierNotes[t.note] ?? L.tierStatus[t.status]))}</td>` +
        `<td style="text-align:right">${t.status === 'ran' ? pct(t.p_ai) : '—'}</td></tr>`,
    )
    .join('');

  const segments =
    input.kind === 'image'
      ? ''
      : `<h2>${esc(L.segmentsHeading)}</h2>` +
        (d?.segments.length
          ? `<ul>${d.segments
              .map((s) => `<li>${clock(s.start_s)}–${clock(s.end_s)} · ${pct(s.mean_score)} (${s.frame_count})</li>`)
              .join('')}</ul>`
          : `<p><i>${esc(L.noSegments)}</i></p>`);

  const evidence = d?.llm.evidence.length
    ? `<h2>${esc(L.evidenceHeading)}</h2><ul>${d.llm.evidence.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`
    : '';

  const provenance =
    d?.provenance.c2pa_manifest && d.provenance.generator
      ? `<p style="border-left:4px solid ${accent};padding-left:10px"><b>${esc(
          L.provenanceLine.replace('{generator}', d.provenance.generator),
        )}</b></p>`
      : '';

  return (
    `<!doctype html><html><head><meta charset="utf-8"><title>${esc(L.title)}</title><style>` +
    `body{font-family:Calibri,Segoe UI,sans-serif;color:#1a1a1a;max-width:44rem;margin:1.5rem auto}` +
    `h1{border-bottom:3px solid ${accent};padding-bottom:6px}` +
    `h2{color:#333;margin-top:22px}` +
    `.score{font-size:44px;font-weight:700;color:${accent}}` +
    `table{border-collapse:collapse;width:100%}td{border:1px solid #ddd;padding:6px 10px}` +
    `.muted{color:#666;font-size:12px}` +
    `</style></head><body>` +
    `<h1>${esc(L.title)}</h1>` +
    `<p class="muted">${esc(L.generated)}: ${nowStamp()}</p>` +
    `<p><span class="score">${input.aiPercent}%</span><br><b>${esc(L.verdict)}: ${esc(input.bandLabel)}</b>` +
    (typeof input.framesAnalyzed === 'number'
      ? `<br><span class="muted">${esc(L.framesAnalyzed)}: ${input.framesAnalyzed}</span>`
      : '') +
    `</p>` +
    provenance +
    (tierRows ? `<h2>${esc(L.tiersHeading)}</h2><table>${tierRows}</table>` : '') +
    segments +
    evidence +
    `<h2>${esc(L.caveatHeading)}</h2><p>${esc(L.caveat)}</p>` +
    `</body></html>`
  );
}

export function downloadDocReport(input: ReportInput, L: ReportLabels): void {
  downloadBlob(`${reportBasename(input)}.doc`, buildDocReport(input, L), 'application/msword');
}

// ── PDF (pdf-lib, designed) ──────────────────────────────────────────────────

const BAND_RGB: Record<ReportInput['band'], [number, number, number]> = {
  'likely-ai': [0.73, 0.11, 0.11],
  uncertain: [0.71, 0.45, 0.04],
  'likely-real': [0.02, 0.47, 0.34],
};

export async function downloadPdfReport(input: ReportInput, L: ReportLabels): Promise<void> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const W = 595.28;
  const H = 841.89; // A4
  const M = 52;
  const maxW = W - M * 2;
  const [ar, ag, ab] = BAND_RGB[input.band];
  const accent = rgb(ar, ag, ab);
  const ink = rgb(0.12, 0.12, 0.13);
  const mut = rgb(0.42, 0.42, 0.46);

  // Shared WinAnsi sanitizer — the old `[^\x00-\xFF]` filter let tabs/control
  // chars and the 0x80-0x9F gap through, crashing pdf-lib on LLM evidence text.
  const safe = sanitizeForWinAnsi;
  let page = doc.addPage([W, H]);
  let y = H;

  const ensure = (need: number) => {
    if (y - need < M) {
      page = doc.addPage([W, H]);
      y = H - M;
    }
  };
  const wrap = (text: string, f = font, size = 10.5): string[] => {
    const words = safe(text).split(/\s+/).filter(Boolean);
    const out: string[] = [];
    let cur = '';
    for (const w of words) {
      const t = cur ? `${cur} ${w}` : w;
      if (cur && f.widthOfTextAtSize(t, size) > maxW - 14) {
        out.push(cur);
        cur = w;
      } else cur = t;
    }
    if (cur) out.push(cur);
    return out;
  };
  const heading = (text: string) => {
    ensure(40);
    y -= 26;
    page.drawText(safe(text), { x: M, y, size: 12.5, font: bold, color: ink });
    y -= 7;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.7, color: accent });
    y -= 12;
  };
  const bullet = (text: string) => {
    for (const [i, line] of wrap(text).entries()) {
      ensure(16);
      if (i === 0) page.drawCircle({ x: M + 3, y: y + 3.5, size: 1.6, color: accent });
      page.drawText(line, { x: M + 12, y, size: 10.5, font, color: ink });
      y -= 15;
    }
  };

  // ── Header band ──
  page.drawRectangle({ x: 0, y: H - 96, width: W, height: 96, color: accent });
  page.drawText(safe(L.title), { x: M, y: H - 44, size: 19, font: bold, color: rgb(1, 1, 1) });
  page.drawText(`${safe(L.generated)}: ${nowStamp()}`, {
    x: M, y: H - 66, size: 9.5, font, color: rgb(1, 1, 1),
  });
  y = H - 96;

  // ── Score block ──
  y -= 64;
  page.drawText(`${input.aiPercent}%`, { x: M, y, size: 46, font: bold, color: accent });
  const scoreW = bold.widthOfTextAtSize(`${input.aiPercent}%`, 46);
  page.drawText(safe(input.bandLabel), { x: M + scoreW + 16, y: y + 26, size: 14, font: bold, color: ink });
  page.drawText(safe(`${L.score}`), { x: M + scoreW + 16, y: y + 8, size: 9.5, font, color: mut });
  if (typeof input.framesAnalyzed === 'number') {
    page.drawText(safe(`${L.framesAnalyzed}: ${input.framesAnalyzed}`), {
      x: M + scoreW + 16, y: y - 8, size: 9.5, font, color: mut,
    });
  }
  y -= 14;

  const d = input.detail;

  if (d?.provenance.c2pa_manifest && d.provenance.generator) {
    heading(safe(L.provenanceLine.replace('{generator}', d.provenance.generator)));
  }

  // ── Tier table ──
  if (d?.tiers.length) {
    heading(L.tiersHeading);
    for (const tier of d.tiers) {
      ensure(18);
      const name = L.tierNames[tier.engine] ?? tier.engine;
      page.drawText(safe(name), { x: M, y, size: 10.5, font: bold, color: ink });
      page.drawText(safe((L.tierNotes[tier.note] ?? L.tierStatus[tier.status])), { x: M + 220, y, size: 10.5, font, color: mut });
      page.drawText(tier.status === 'ran' ? pct(tier.p_ai) : '—', {
        x: W - M - 40, y, size: 10.5, font: bold, color: tier.status === 'ran' ? accent : mut,
      });
      y -= 17;
    }
  }

  // ── Segments (video only) ──
  if (input.kind !== 'image') {
    heading(L.segmentsHeading);
    if (d?.segments.length) {
      for (const s of d.segments) {
        bullet(`${clock(s.start_s)}–${clock(s.end_s)} · ${pct(s.mean_score)} (${s.frame_count})`);
      }
    } else {
      ensure(16);
      page.drawText(safe(L.noSegments), { x: M, y, size: 10.5, font, color: mut });
      y -= 15;
    }
  }

  // ── Evidence ──
  if (d?.llm.evidence.length) {
    heading(L.evidenceHeading);
    for (const e of d.llm.evidence) bullet(e);
  }

  // ── Caveat ──
  heading(L.caveatHeading);
  for (const line of wrap(L.caveat)) {
    ensure(16);
    page.drawText(line, { x: M, y, size: 10, font, color: mut });
    y -= 14;
  }

  const bytes = await doc.save();
  downloadBlob(`${reportBasename(input)}.pdf`, new Blob([bytes as BlobPart], { type: 'application/pdf' }), 'application/pdf');
}
