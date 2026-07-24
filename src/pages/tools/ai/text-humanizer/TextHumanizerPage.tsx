// AI Text Humanizer (ai.text_humanizer) — Smart Humanizer (Plan 3, Task 4).
//
// Backend now returns structured outputs.data (HumanizerSchema). This page
// switches from AiPromptShell → StructuredToolShell and renders:
//   - already_human  → "reads natural" panel + metrics_before proof
//   - humanized      → Original (flagged spans amber) + Humanized text + before→after delta + Copy
//   - inconclusive   → short note (too short / corpus unavailable)
// Caveats always shown. Classification label is neutral; never "this is AI".
//
// HARD RULES:
//   • No binary "AI / Human" verdict text anywhere.
//   • All display strings via t(). Module-level sub-components.
//   • Conditionals via ternary, not &&-with-number (rendering-conditional-render).
//   • No inline components defined inside render (rerender-no-inline-components).

import { useTranslation } from 'react-i18next';
import { Copy, Check, Download, Upload, ClipboardType, Wand2, Layers, ChevronDown, PenLine, Fingerprint, ScanSearch, ArrowLeft, type LucideIcon } from 'lucide-react';
import { useState, useCallback, useEffect, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { StructuredToolShell } from '@/components/tools/StructuredToolShell';
import { FileTextInput } from '@/components/tools/FileTextInput';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { downloadBlob, textToHtml, textToPdfBlob } from '@/lib/tools/export-text';
import { cn } from '@/lib/utils';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import {
  humanizerFormSchema,
  wordCount,
  HUMANIZER_TEXT_MAX,
  HUMANIZER_STYLE_MAX,
  HUMANIZER_MIN_WORDS,
  type HumanizerFormData,
} from '@/lib/schemas/humanizer';
import { DocumentPreservePanel } from './DocumentPreservePanel';
import { MarkdownInputPreview } from './MarkdownInputPreview';
import { GuidedRewriteTab } from './GuidedRewriteTab';
import { CoachTab } from './CoachTab';
import { CoachInline } from './CoachInline';
import { AnchorEditTab } from './AnchorEditTab';
import { ClarityQuickAction } from './ClarityQuickAction';

type Register = 'auto' | 'academic' | 'web' | 'casual';
const REGISTERS: Register[] = ['auto', 'academic', 'web', 'casual'];

// Edit mode. 'auto' (Smart) is the DEFAULT: the backend detects how AI the input reads and routes it —
// a pure-AI paste → Full Rewrite (max transformation), your-own-writing → Precision Polish (surgical).
// 'humanize' (Full Rewrite) = the aggressive whole-doc rewrite (CENTO / best-of-N); 'polish' (Precision
// Polish) = the surgical minimal-edit that keeps most of your text (best for polishing your OWN writing,
// NOT for transforming a pure-AI paste). The backend routes on the OPTIONAL `mode` input: 'auto' and
// 'polish' are sent explicitly; 'humanize' OMITS `mode` (its default whole-doc path).
type EditMode = 'auto' | 'humanize' | 'polish';
const EDIT_MODES: EditMode[] = ['auto', 'humanize', 'polish'];

// Audience/TONE target — an explicit register for a chosen audience. Unlike `register` (which filters
// the human corpus and otherwise MATCHES the source's formality), a tone OVERRIDES source-matching to
// rewrite for that audience — facts/numbers/meaning are still preserved. 'auto' = no explicit tone
// (default source-matching). Sent as the optional `tone` input; 'auto' is omitted.
type Tone = 'auto' | 'academic' | 'professional' | 'conversational' | 'social' | 'simple';
const TONES: Tone[] = ['auto', 'academic', 'professional', 'conversational', 'social', 'simple'];

// DOCUMENT-TYPE (purpose) — what the user is writing. Shapes format conventions for the document type
// (an email reads like an email, an essay like an essay) while facts/numbers/meaning are preserved.
// 'general' = no document-type preset (default); sent as the optional `purpose` input, 'general' omitted.
type Purpose =
  | 'general' | 'essay' | 'academic' | 'business' | 'marketing' | 'email' | 'blog'
  | 'cover_letter' | 'legal' | 'report' | 'story' | 'social_post';
const PURPOSES: Purpose[] = [
  'general', 'essay', 'academic', 'business', 'marketing', 'email', 'blog',
  'cover_letter', 'legal', 'report', 'story', 'social_post',
];

// STRENGTH dial — how far the rewrite pushes. 'light' stays closest to the source, 'balanced' is the
// default, 'enhanced' restructures most (widest best-of-N + a sentence-rhythm finisher). Sent as the
// optional `strength` input; 'balanced' is omitted (it is the backend default).
type Strength = 'light' | 'balanced' | 'enhanced';
const STRENGTHS: Strength[] = ['light', 'balanced', 'enhanced'];

// OUTPUT MODE — RETIRED 2026-07-17. The "Max stealth" chip promised a detector bypass we proved we
// cannot deliver: its one 0% result sat inside GPTZero's own variance band (the SAME Finnish text
// scored 17% and 100% on separate scans), and the controlled NiuTrans run the same week returned
// 100% AI on faithful English. The engine's `flatten` path still exists and is reachable by API; we
// simply stop advertising stealth to students, who pay for a wrong promise with a misconduct
// hearing rather than a refund. Do not re-add without a measured, repeated result.
//
// (former) OUTPUT MODE — 'natural' (default) is the polished, best-quality rewrite. 'stealth' is the flat,
// plain, repetitive rewrite that reads like a basic textbook — it trades writing polish for maximum
// pass-through on AI detectors. Sent as the optional `flatten` input when 'stealth'.

// English dialect for the grammar polish. 'auto' → the backend auto-detects from the
// text's spellings. Dialect only affects deterministic grammar fixes (colour vs color);
// it never changes the humanized meaning or the evasion result.
type Dialect = 'auto' | 'american' | 'british' | 'australian' | 'canadian' | 'indian';
const DIALECTS: { value: Dialect; label: string }[] = [
  { value: 'auto', label: 'Auto-detect' },
  { value: 'american', label: 'American' },
  { value: 'british', label: 'British' },
  { value: 'australian', label: 'Australian' },
  { value: 'canadian', label: 'Canadian' },
  { value: 'indian', label: 'Indian' },
];

// ---------------------------------------------------------------------------
// Domain types (mirror HumanizerSchema from backend structured.ts)
// ---------------------------------------------------------------------------

type HumanizerStatus = 'already_human' | 'humanized' | 'inconclusive';
type HumanizerClassification = 'full_human' | 'mix' | 'full_ai' | 'inconclusive';

interface HumanizerChunk {
  index: number;
  char_start: number;
  char_end: number;
  text: string;
  atypicality: number;
  flagged: boolean;
  humanized?: string;
  // Meaning-preservation gate: kept as the user's original because rewriting
  // would have changed the meaning (mirrors backend HumanizerSchema).
  reverted?: boolean;
}

interface HumanizerData {
  status: HumanizerStatus;
  classification: HumanizerClassification;
  humanized_text?: string;
  chunks: HumanizerChunk[];
  metrics_before?: Record<string, number>;
  metrics_after?: Record<string, number>;
  caveats: string[];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isHumanizerData(v: unknown): v is HumanizerData {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o['status'] === 'string' &&
    typeof o['classification'] === 'string' &&
    Array.isArray(o['chunks']) &&
    Array.isArray(o['caveats'])
  );
}

/** Friendly metric name key in i18n. Falls back to the raw key. */
function metricLabel(key: string, t: ReturnType<typeof useTranslation>['t']): string {
  return t(`text_humanizer.metric_${key}`, { defaultValue: key.replace(/_/g, ' ') });
}

// Hoisted: set created once at module level (js-set-map-lookups, rerender-memo).
const HIGHER_IS_BETTER = new Set(['burstiness', 'lexical_diversity', 'sentence_length_variance', 'ttr']);

// Hoisted: object literal created once (rendering-hoist-jsx).
const CLASSIFICATION_DEFAULTS: Record<HumanizerClassification, string> = {
  full_human: 'Reads fully human',
  mix: 'Mixed authorship signals',
  full_ai: 'Reads largely machine-like',
  inconclusive: 'Inconclusive',
};

/** True if a higher value means "more human-like" for this metric. */
function higherIsBetter(key: string): boolean {
  return HIGHER_IS_BETTER.has(key);
}

// Headline "% converted": how far the machine-pattern signal dropped after
// humanizing. Prefers the trained-detector score (the live delegated path),
// falls back to the atypicality mean (per-chunk path). Both live in [0,1], so a
// simple relative drop gives an honest percentage. Returns null when neither
// snapshot carries a usable pair (older responses, or the detector was down).
const HEADLINE_KEYS = ['machine_pattern_score', 'atypicality_mean'] as const;

function computeReduction(
  before: Record<string, number> | undefined,
  after: Record<string, number> | undefined,
): { pct: number; beforePct: number; afterPct: number } | null {
  if (!before || !after) return null;
  for (const key of HEADLINE_KEYS) {
    const b = before[key];
    const a = after[key];
    if (typeof b === 'number' && typeof a === 'number' && b > 0) {
      const pct = Math.max(0, Math.min(100, Math.round(((b - a) / b) * 100)));
      return { pct, beforePct: Math.round(b * 100), afterPct: Math.round(a * 100) };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Sub-components (MODULE LEVEL — react-best-practices: rerender-no-inline-components)
// ---------------------------------------------------------------------------

// --- Caveats ---

interface CaveatsBlockProps {
  caveats: string[];
}

function CaveatsBlock({ caveats }: CaveatsBlockProps) {
  const { t } = useTranslation('tools');
  if (caveats.length === 0) return null;
  return (
    <div className="rounded-md border border-amber-200 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/30">
      <p className="mb-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
        {t('text_humanizer.caveats_heading', { defaultValue: 'Keep in mind' })}
      </p>
      <ul className="space-y-0.5 text-xs text-amber-800 dark:text-amber-300">
        {caveats.map((c, i) => (
          <li key={i} className="flex gap-1.5">
            <span aria-hidden>•</span>
            <span>{c}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// --- Classification badge ---

interface ClassificationBadgeProps {
  classification: HumanizerClassification;
}

function ClassificationBadge({ classification }: ClassificationBadgeProps) {
  const { t } = useTranslation('tools');
  const labelKey = `text_humanizer.classification_${classification}` as const;
  return (
    <Badge variant="outline" className="text-xs font-normal text-muted-foreground">
      {t(labelKey, { defaultValue: CLASSIFICATION_DEFAULTS[classification] })}
    </Badge>
  );
}

// --- Metrics table (before only, for already_human) ---

interface MetricsProofProps {
  metrics: Record<string, number>;
}

function MetricsProof({ metrics }: MetricsProofProps) {
  const { t } = useTranslation('tools');
  const entries = Object.entries(metrics);
  if (entries.length === 0) return null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th scope="col" className="py-1 pr-4 font-medium">
              {t('text_humanizer.metric_col_name', { defaultValue: 'Signal' })}
            </th>
            <th scope="col" className="py-1 font-medium">
              {t('text_humanizer.metric_col_value', { defaultValue: 'Value' })}
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.map(([key, val]) => (
            <tr key={key} className="border-t">
              <td className="py-1 pr-4 text-muted-foreground">{metricLabel(key, t)}</td>
              <td className="py-1 tabular-nums">{val.toFixed(3)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// --- Headline "% converted" stat (front-and-center analytics) ---

interface HumanizedHeadlineProps {
  before: Record<string, number> | undefined;
  after: Record<string, number> | undefined;
}

function HumanizedHeadline({ before, after }: HumanizedHeadlineProps) {
  const { t } = useTranslation('tools');
  const red = computeReduction(before, after);
  if (red === null) return null;
  return (
    <div
      className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/30"
      data-testid="hm-headline"
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-3xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
          −{red.pct}%
        </span>
        <span className="text-sm font-medium text-emerald-800 dark:text-emerald-300">
          {t('text_humanizer.headline_label', {
            defaultValue: 'machine-pattern signals reduced',
          })}
        </span>
      </div>
      <p className="mt-1 text-xs tabular-nums text-muted-foreground">
        {t('text_humanizer.headline_detail', {
          defaultValue: 'Signal score {before}% → {after}% — lower reads more natural.',
          before: red.beforePct,
          after: red.afterPct,
        })}
      </p>
    </div>
  );
}

// --- Before→After metrics delta ---

interface MetricsDeltaProps {
  before: Record<string, number>;
  after: Record<string, number>;
}

function MetricsDelta({ before, after }: MetricsDeltaProps) {
  const { t } = useTranslation('tools');
  // Only show metrics present in both snapshots
  const sharedKeys = Object.keys(before).filter((k) => k in after);
  if (sharedKeys.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-muted-foreground">
        {t('text_humanizer.metrics_delta_heading', { defaultValue: 'Before → After' })}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th scope="col" className="py-1 pr-4 font-medium">
                {t('text_humanizer.metric_col_name', { defaultValue: 'Signal' })}
              </th>
              <th scope="col" className="py-1 pr-4 font-medium">
                {t('text_humanizer.metric_col_before', { defaultValue: 'Before' })}
              </th>
              <th scope="col" className="py-1 pr-4 font-medium">
                {t('text_humanizer.metric_col_after', { defaultValue: 'After' })}
              </th>
              <th scope="col" className="py-1 font-medium">
                {t('text_humanizer.metric_col_trend', { defaultValue: 'Trend' })}
              </th>
            </tr>
          </thead>
          <tbody>
            {sharedKeys.map((key) => {
              const bVal = before[key] ?? 0;
              const aVal = after[key] ?? 0;
              const delta = aVal - bVal;
              const better = higherIsBetter(key) ? delta > 0 : delta < 0;
              const arrow = delta > 0.0001 ? '↑' : delta < -0.0001 ? '↓' : '—';
              return (
                <tr key={key} className="border-t">
                  <td className="py-1 pr-4 text-muted-foreground">{metricLabel(key, t)}</td>
                  <td className="py-1 pr-4 tabular-nums text-muted-foreground">{bVal.toFixed(3)}</td>
                  <td className="py-1 pr-4 tabular-nums">{aVal.toFixed(3)}</td>
                  <td
                    className={`py-1 tabular-nums font-semibold ${
                      Math.abs(delta) < 0.0001
                        ? 'text-muted-foreground'
                        : better
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-muted-foreground'
                    }`}
                  >
                    {arrow}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// --- Original text with flagged spans highlighted amber ---

interface OriginalHighlightProps {
  chunks: HumanizerChunk[];
}

function OriginalHighlight({ chunks }: OriginalHighlightProps) {
  const { t } = useTranslation('tools');
  return (
    <div className="space-y-1">
      <p className="text-xs font-semibold text-muted-foreground">
        {t('text_humanizer.original_heading', { defaultValue: 'Original' })}
      </p>
      <div className="rounded-md border bg-muted/30 p-3 text-sm leading-relaxed">
        {chunks.map((chunk) =>
          chunk.reverted ? (
            // Meaning-preservation gate kept this span as the user's original.
            <mark
              key={chunk.index}
              className="rounded bg-muted px-0.5 text-muted-foreground"
              title={t('text_humanizer.reverted_title', {
                defaultValue: 'Kept your original — rewriting would change the meaning',
              })}
            >
              {chunk.text}
            </mark>
          ) : chunk.flagged ? (
            <mark
              key={chunk.index}
              className="rounded bg-amber-100 px-0.5 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200"
              title={t('text_humanizer.flagged_title', { defaultValue: 'Reads atypical — humanized below' })}
            >
              {chunk.text}
            </mark>
          ) : (
            <span key={chunk.index}>{chunk.text}</span>
          ),
        )}
      </div>
      {chunks.some((c) => c.reverted) ? (
        <p className="text-xs text-muted-foreground">
          {t('text_humanizer.reverted_note', {
            defaultValue: 'Greyed spans were kept as your original — rewriting them would change the meaning.',
          })}
        </p>
      ) : null}
    </div>
  );
}

// --- Humanized text block with copy button ---

interface HumanizedBlockProps {
  humanizedText: string;
}

function HumanizedBlock({ humanizedText }: HumanizedBlockProps) {
  const { t } = useTranslation('tools');
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(humanizedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard not available; silent fail
    }
  }, [humanizedText]);

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-muted-foreground">
          {t('text_humanizer.humanized_heading', { defaultValue: 'Humanized' })}
        </p>
        <Button
          variant="ghost"
          size="sm"
          onClick={handleCopy}
          className="h-7 gap-1.5 text-xs"
          aria-label={t('text_humanizer.copy_aria', { defaultValue: 'Copy humanized text' })}
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-emerald-600" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          {copied
            ? t('text_humanizer.copied', { defaultValue: 'Copied' })
            : t('text_humanizer.copy_cta', { defaultValue: 'Copy' })}
        </Button>
      </div>
      <div className="rounded-md border bg-background p-3 text-sm leading-relaxed whitespace-pre-wrap">
        {humanizedText}
      </div>
    </div>
  );
}

// --- Status-specific result panels ---

interface AlreadyHumanPanelProps {
  data: HumanizerData;
}

function AlreadyHumanPanel({ data }: AlreadyHumanPanelProps) {
  const { t } = useTranslation('tools');
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
          {t('text_humanizer.already_human_message', {
            defaultValue: 'This already reads natural — nothing to humanize.',
          })}
        </p>
        <ClassificationBadge classification={data.classification} />
      </div>
      {data.metrics_before !== undefined && Object.keys(data.metrics_before).length > 0 ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">
              {t('text_humanizer.metrics_proof_heading', { defaultValue: 'Stylometric signals (why it passes)' })}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <MetricsProof metrics={data.metrics_before} />
          </CardContent>
        </Card>
      ) : null}
      <CaveatsBlock caveats={data.caveats} />
    </div>
  );
}

interface HumanizedPanelProps {
  data: HumanizerData;
}

function HumanizedPanel({ data }: HumanizedPanelProps) {
  const { t } = useTranslation('tools');
  const hasMetrics =
    data.metrics_before !== undefined &&
    data.metrics_after !== undefined &&
    Object.keys(data.metrics_before).length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs text-muted-foreground">
            {t('text_humanizer.humanized_status_note', {
              defaultValue: 'Atypical spans (amber) were rewritten for a more natural voice.',
            })}
          </p>
          <ClassificationBadge classification={data.classification} />
        </div>
        <ExportMenu data={data} />
      </div>

      <HumanizedHeadline before={data.metrics_before} after={data.metrics_after} />

      <div className="grid gap-6 lg:grid-cols-2">
        <OriginalHighlight chunks={data.chunks} />
        {data.humanized_text !== undefined ? (
          <HumanizedBlock humanizedText={data.humanized_text} />
        ) : null}
      </div>

      {/* BOTH-IN-ONE: the algorithm cleaned up the draft; now the client-side coach marks any AI tells
          that remain in that humanized text so the user can rewrite them into their own voice. Optional
          (collapsible), honest — the one step that actually makes text read as human. */}
      {data.humanized_text !== undefined ? (
        <CoachInline text={data.humanized_text} collapsible />
      ) : null}

      {hasMetrics ? (
        <>
          <Separator />
          <MetricsDelta
            before={data.metrics_before!}
            after={data.metrics_after!}
          />
        </>
      ) : null}

      <CaveatsBlock caveats={data.caveats} />
    </div>
  );
}

interface InconclusivePanelProps {
  data: HumanizerData;
}

function InconclusivePanel({ data }: InconclusivePanelProps) {
  const { t } = useTranslation('tools');
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">
          {t('text_humanizer.inconclusive_message', {
            defaultValue:
              'Not enough to analyse — try a longer passage, or the corpus may be temporarily unavailable.',
          })}
        </p>
        <ClassificationBadge classification={data.classification} />
      </div>
      <CaveatsBlock caveats={data.caveats} />
    </div>
  );
}

// --- Top-level renderer (render-prop for StructuredToolShell) ---

interface HumanizerResultProps {
  data: unknown;
}

function HumanizerResult({ data }: HumanizerResultProps) {
  const { t } = useTranslation('tools');

  if (!isHumanizerData(data)) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('text_humanizer.invalid_response', { defaultValue: 'Unexpected response shape — please try again.' })}
      </p>
    );
  }

  return data.status === 'already_human' ? (
    <AlreadyHumanPanel data={data} />
  ) : data.status === 'humanized' ? (
    <HumanizedPanel data={data} />
  ) : (
    <InconclusivePanel data={data} />
  );
}

// --- Export menu (download the humanized text in multiple formats) ---

interface ExportMenuProps {
  data: HumanizerData;
}

function ExportMenu({ data }: ExportMenuProps) {
  const { t } = useTranslation('tools');
  const humanized = data.humanized_text ?? '';
  if (!humanized) return null;

  const asJson = () =>
    JSON.stringify(
      {
        humanized_text: humanized,
        classification: data.classification,
        metrics_before: data.metrics_before ?? null,
        metrics_after: data.metrics_after ?? null,
        caveats: data.caveats,
      },
      null,
      2,
    );

  const exportPdf = () => {
    void (async () => {
      const blob = await textToPdfBlob(humanized);
      downloadBlob('humanized.pdf', blob, 'application/pdf');
    })();
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2" data-testid="hm-export">
          <Download className="h-4 w-4" aria-hidden="true" />
          {t('text_humanizer.export_cta', { defaultValue: 'Export' })}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => downloadBlob('humanized.txt', humanized, 'text/plain')}>
          {t('text_humanizer.export_txt', { defaultValue: 'Text (.txt)' })}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => downloadBlob('humanized.md', humanized, 'text/markdown')}>
          {t('text_humanizer.export_md', { defaultValue: 'Markdown (.md)' })}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => downloadBlob('humanized.html', textToHtml(humanized, 'Humanized text'), 'text/html')}>
          {t('text_humanizer.export_html', { defaultValue: 'HTML (.html)' })}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => downloadBlob('humanized.json', asJson(), 'application/json')}>
          {t('text_humanizer.export_json', { defaultValue: 'JSON + metadata (.json)' })}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={exportPdf}>
          {t('text_humanizer.export_pdf', { defaultValue: 'PDF (.pdf)' })}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// --- Input-mode tabs: paste text, or upload a file (client-side extraction) ---

interface InputModeTabsProps {
  mode: 'paste' | 'upload';
  onMode: (mode: 'paste' | 'upload') => void;
  onExtract: (text: string) => void;
}

function InputModeTabs({ mode, onMode, onExtract }: InputModeTabsProps) {
  const { t } = useTranslation('tools');
  return (
    <div className="space-y-3">
      <div className="inline-flex rounded-md border p-0.5">
        <button
          type="button"
          onClick={() => onMode('paste')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded px-3 py-1 text-xs font-medium transition-colors',
            mode === 'paste' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
          )}
          data-testid="hm-mode-paste"
        >
          <ClipboardType className="h-3.5 w-3.5" />
          {t('text_humanizer.mode_paste', { defaultValue: 'Paste text' })}
        </button>
        <button
          type="button"
          onClick={() => onMode('upload')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded px-3 py-1 text-xs font-medium transition-colors',
            mode === 'upload' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
          )}
          data-testid="hm-mode-upload"
        >
          <Upload className="h-3.5 w-3.5" />
          {t('text_humanizer.mode_upload', { defaultValue: 'Upload PDF / Word' })}
        </button>
      </div>
      {mode === 'upload' ? (
        <FileTextInput
          testidPrefix="hm-upload"
          onExtract={(text) => onExtract(text)}
        />
      ) : null}
    </div>
  );
}

// --- Input validation footer: live word/char counters + inline error/hint ---

// English fallbacks so a missing translation still shows a real message (the keys live in
// tools.json for all three locales; `{max}`/`{min}` are interpolated by i18next).
const VALIDATION_DEFAULTS: Record<string, string> = {
  required: 'Enter some text to humanize.',
  text_too_long: 'Text is too long — keep it under {max} characters.',
  no_letters: 'Add some words — there is nothing to humanize here.',
};

interface HumanizerInputFooterProps {
  text: string;
  /** The zod message KEY from RHF (e.g. 'required' | 'text_too_long' | 'no_letters'), or undefined. */
  errorKey?: string;
}

function HumanizerInputFooter({ text, errorKey }: HumanizerInputFooterProps) {
  const { t } = useTranslation('tools');
  const chars = text.length;
  const words = useMemo(() => wordCount(text), [text]);
  const over = chars > HUMANIZER_TEXT_MAX;
  // Non-blocking "too short" nudge — only when the input is otherwise valid.
  const short = !errorKey && words > 0 && words < HUMANIZER_MIN_WORDS;

  return (
    <div className="flex flex-col gap-1.5" data-testid="hm-input-footer">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
        <span className="tabular-nums text-muted-foreground" data-testid="hm-word-count">
          {t('text_humanizer.word_counter', { defaultValue: '{count} words', count: words })}
        </span>
        <span
          className={cn('tabular-nums', over ? 'font-medium text-destructive' : 'text-muted-foreground')}
          data-testid="hm-char-count"
        >
          {t('text_humanizer.char_counter', {
            defaultValue: '{count} / {max} characters',
            count: chars,
            max: HUMANIZER_TEXT_MAX,
          })}
        </span>
      </div>
      {errorKey ? (
        <p className="text-xs font-medium text-destructive" role="alert" data-testid="hm-input-error">
          {t(`text_humanizer.validation_${errorKey}`, {
            defaultValue: VALIDATION_DEFAULTS[errorKey] ?? 'Invalid input.',
            max: HUMANIZER_TEXT_MAX,
          })}
        </p>
      ) : short ? (
        <p className="text-xs text-muted-foreground" data-testid="hm-input-hint">
          {t('text_humanizer.short_hint', {
            defaultValue:
              'Around {min}+ words gives the most reliable rewrite — shorter text may come back inconclusive.',
            min: HUMANIZER_MIN_WORDS,
          })}
        </p>
      ) : null}
    </div>
  );
}

// --- Studio knobs: register + "match my voice" ---

/**
 * A single-select chip row built on shadcn `ToggleGroup` (shadcn rule: option sets of 2–7 use
 * ToggleGroup, not manual button loops). Wraps + aligns consistently, keeps a value always selected
 * (a deselect click is ignored), and lets each item render its own i18n label via `renderLabel`.
 */
function ChipGroup<T extends string>({
  label, value, onChange, options, testidPrefix, renderLabel,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: readonly T[];
  testidPrefix: string;
  renderLabel: (v: T) => string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <ToggleGroup
        type="single"
        value={value}
        onValueChange={(v) => { if (v) onChange(v as T); }}
        variant="outline"
        size="sm"
        className="flex flex-wrap justify-start gap-1"
      >
        {options.map((o) => (
          <ToggleGroupItem
            key={o}
            value={o}
            data-testid={`${testidPrefix}-${o}`}
            className="h-7 rounded-full px-3 text-xs font-medium"
          >
            {renderLabel(o)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

interface HumanizerKnobsProps {
  editMode: EditMode;
  onEditMode: (m: EditMode) => void;
  register: Register;
  onRegister: (r: Register) => void;
  tone: Tone;
  onTone: (t: Tone) => void;
  purpose: Purpose;
  onPurpose: (p: Purpose) => void;
  strength: Strength;
  onStrength: (s: Strength) => void;
  dialect: Dialect;
  onDialect: (d: Dialect) => void;
  styleOpen: boolean;
  onToggleStyle: () => void;
  styleSample: string;
  onStyleSample: (v: string) => void;
  /** zod message KEY for the style sample (e.g. 'style_too_long'), or undefined when valid. */
  styleError?: string;
  advancedOpen: boolean;
  onToggleAdvanced: (open: boolean) => void;
}

function HumanizerKnobs({
  editMode, onEditMode, register, onRegister, tone, onTone, purpose, onPurpose, strength, onStrength, dialect, onDialect, styleOpen, onToggleStyle, styleSample, onStyleSample, styleError, advancedOpen, onToggleAdvanced,
}: HumanizerKnobsProps) {
  const { t } = useTranslation('tools');
  return (
    <div className="space-y-3">
      {/* THE ONE VISIBLE CONTROL — Target. By default the user sees only paste + this + Humanize.
          It reuses the TONE options: 'auto' matches the source; any other choice rewrites for that
          audience (facts and meaning always kept). Every other knob lives one click away under
          Advanced, so the simple flow stays a single decision. */}
      <div className="space-y-1.5">
        <Label className="text-xs text-muted-foreground" htmlFor="hm-target-trigger">
          {t('text_humanizer.target_label', { defaultValue: 'Target' })}
        </Label>
        <Select value={tone} onValueChange={(v) => onTone(v as Tone)}>
          <SelectTrigger
            id="hm-target-trigger"
            className="h-9 w-full max-w-[260px] text-sm"
            data-testid="hm-target"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TONES.map((tn) => (
              <SelectItem key={tn} value={tn} className="text-sm">
                {t(`text_humanizer.tone_${tn}`, {
                  defaultValue: tn === 'auto' ? 'Auto' : tn.charAt(0).toUpperCase() + tn.slice(1),
                })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-[11px] text-muted-foreground">
          {t('text_humanizer.target_help', {
            defaultValue:
              'Who the writing is for. Auto matches your text; any other choice rewrites for that audience. Facts and meaning are always kept.',
          })}
        </p>
      </div>

      {/* ADVANCED — everything else, collapsed. The simple flow is one Target dropdown; power users
          keep purpose, mode, register, strength, dialect, and "match my voice" one click away. */}
      <Collapsible open={advancedOpen} onOpenChange={onToggleAdvanced}>
        <CollapsibleTrigger asChild>
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground" data-testid="hm-advanced-toggle">
            <ChevronDown className={cn('transition-transform', advancedOpen ? 'rotate-180' : '')} />
            {t('text_humanizer.advanced_label', { defaultValue: 'Advanced settings' })}
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-3 pt-3">
          <div className="flex flex-col gap-1.5">
            <ChipGroup
              label={t('text_humanizer.purpose_label', { defaultValue: 'What are you writing?' })}
              value={purpose}
              onChange={onPurpose}
              options={PURPOSES}
              testidPrefix="hm-purpose"
              renderLabel={(p) =>
                t(`text_humanizer.purpose_${p}`, {
                  defaultValue:
                    p === 'general' ? 'General'
                    : p === 'cover_letter' ? 'Cover letter'
                    : p === 'social_post' ? 'Social post'
                    : p.charAt(0).toUpperCase() + p.slice(1),
                })
              }
            />
            <p className="text-[11px] text-muted-foreground">
              {t('text_humanizer.purpose_help', {
                defaultValue: 'Shapes the format for the kind of document you are writing. Facts and meaning are always kept; it never invents names or details.',
              })}
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <ChipGroup
              label={t('text_humanizer.editmode_label', { defaultValue: 'Mode' })}
              value={editMode}
              onChange={onEditMode}
              options={EDIT_MODES}
              testidPrefix="hm-editmode"
              renderLabel={(m) =>
                t(`text_humanizer.editmode_${m}`, {
                  defaultValue: m === 'humanize' ? 'Full rewrite' : m === 'polish' ? 'Precision Polish' : 'Auto',
                })
              }
            />
            <p className="text-xs text-muted-foreground">
              {editMode === 'auto'
                ? t('text_humanizer.editmode_auto_help', {
                    defaultValue:
                      'Default. Detects how AI your text reads and picks the engine for you — a pasted AI draft gets a full rewrite, your own writing gets a light polish.',
                  })
                : editMode === 'polish'
                  ? t('text_humanizer.editmode_polish_help', {
                      defaultValue:
                        'Rewrites only the most AI-typical sentences and keeps the rest — best for polishing writing that is already mostly your own (it barely changes a pure-AI paste).',
                    })
                  : t('text_humanizer.editmode_humanize_help', {
                      defaultValue:
                        'Rewrites the whole text into a fully transformed version — best for turning AI-written text into something that reads differently.',
                    })}
            </p>
          </div>

          <ChipGroup
            label={t('text_humanizer.register_label', { defaultValue: 'Style register' })}
            value={register}
            onChange={onRegister}
            options={REGISTERS}
            testidPrefix="hm-register"
            renderLabel={(r) =>
              t(`text_humanizer.register_${r}`, {
                defaultValue: r === 'auto' ? 'Auto' : r.charAt(0).toUpperCase() + r.slice(1),
              })
            }
          />

          <div className="flex flex-col gap-1.5">
            <ChipGroup
              label={t('text_humanizer.strength_label', { defaultValue: 'Rewrite strength' })}
              value={strength}
              onChange={onStrength}
              options={STRENGTHS}
              testidPrefix="hm-strength"
              renderLabel={(s) =>
                t(`text_humanizer.strength_${s}`, {
                  defaultValue: s.charAt(0).toUpperCase() + s.slice(1),
                })
              }
            />
            <p className="text-[11px] text-muted-foreground">
              {t('text_humanizer.strength_help', {
                defaultValue: 'Light stays closest to your text, Balanced is the default, Enhanced restructures the most. Meaning is preserved at every level.',
              })}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground" htmlFor="hm-dialect-trigger">
              {t('text_humanizer.dialect_label', { defaultValue: 'English dialect' })}
            </Label>
            <Select value={dialect} onValueChange={(v) => onDialect(v as Dialect)}>
              <SelectTrigger
                id="hm-dialect-trigger"
                className="h-8 w-full max-w-[220px] text-xs"
                data-testid="hm-dialect"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DIALECTS.map((d) => (
                  <SelectItem key={d.value} value={d.value} className="text-xs">
                    {t(`text_humanizer.dialect_${d.value}`, { defaultValue: d.label })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {t('text_humanizer.dialect_help', {
                defaultValue: 'Only affects grammar polish — never changes the humanized meaning.',
              })}
            </p>
          </div>

          {/* "Match my voice" — moved into Advanced so the default view stays a single control. */}
          <div className="space-y-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onToggleStyle}
              className="h-7 gap-1.5 px-2 text-xs"
              data-testid="hm-style-toggle"
            >
              <Wand2 className="h-3.5 w-3.5" />
              {styleOpen
                ? t('text_humanizer.style_hide', { defaultValue: 'Hide "match my voice"' })
                : t('text_humanizer.style_show', { defaultValue: 'Match my writing voice (optional)' })}
            </Button>
            {styleOpen ? (
              <>
                <Textarea
                  rows={4}
                  value={styleSample}
                  onChange={(e) => onStyleSample(e.target.value)}
                  placeholder={t('text_humanizer.style_placeholder', {
                    defaultValue: 'Paste 1–3 paragraphs of your own writing. We mirror its rhythm and tone — never its content.',
                  })}
                  className="resize-y text-sm"
                  spellCheck={false}
                  aria-invalid={styleError ? true : undefined}
                  data-testid="hm-style-sample"
                />
                {styleError ? (
                  <p className="text-xs font-medium text-destructive" role="alert" data-testid="hm-style-error">
                    {t(`text_humanizer.validation_${styleError}`, {
                      defaultValue: 'Style sample is too long — keep it under {max} characters.',
                      max: HUMANIZER_STYLE_MAX,
                    })}
                  </p>
                ) : null}
              </>
            ) : null}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

// --- Page-mode tabs: humanize TEXT, or PRESERVE document formatting ---

// 'guide' = Guided Rewrite: we mark what reads as machine-written and the STUDENT rewrites it.
// It sits beside the one-click path rather than replacing it — settled 2026-07-16, no automated
// rewrite flips real GPTZero on faithful English prose, but text a student genuinely rewrites is
// human text and passes permanently. Both doors stay open; only this one makes an honest promise.
// 'coach' = Coach mode: a fully CLIENT-SIDE, deterministic detector (no backend, no LLM, no cost) that
// finds the AI fingerprint in each sentence and guides the user to rewrite those spots in their own
// words, re-checking live. Sibling to 'guide' (which calls the dormant backend) — the honest, offline
// path that always works.
type PageMode = 'text' | 'guide' | 'coach' | 'anchor' | 'document';

interface PageModeTabsProps {
  mode: PageMode;
  onMode: (mode: PageMode) => void;
}

// The alternate modes — everything EXCEPT the default one-click 'text' flow. They stay reachable, but
// tucked behind a single "Other tools" menu so the simple paste → Target → Humanize path leads.
interface OtherModeMeta {
  mode: Exclude<PageMode, 'text'>;
  icon: LucideIcon;
  labelKey: string;
  labelDefault: string;
}
const OTHER_MODES: OtherModeMeta[] = [
  { mode: 'guide', icon: PenLine, labelKey: 'pagemode_guide', labelDefault: 'Rewrite it yourself' },
  { mode: 'coach', icon: ScanSearch, labelKey: 'pagemode_coach', labelDefault: 'Find the AI tells' },
  { mode: 'anchor', icon: Fingerprint, labelKey: 'pagemode_anchor', labelDefault: 'Write like me' },
  { mode: 'document', icon: Layers, labelKey: 'pagemode_document', labelDefault: 'Preserve document formatting' },
];

function PageModeTabs({ mode, onMode }: PageModeTabsProps) {
  const { t } = useTranslation('tools');
  const activeOther = OTHER_MODES.find((m) => m.mode === mode);
  const ActiveIcon = activeOther?.icon;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left: the primary tool identity, with a back affordance when in a secondary mode. */}
        {mode === 'text' ? (
          <div className="inline-flex items-center gap-1.5 text-sm font-medium">
            <ClipboardType className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            {t('text_humanizer.pagemode_text', { defaultValue: 'Humanize text' })}
          </div>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 px-2 text-xs"
            onClick={() => onMode('text')}
            data-testid="hm-pagemode-text"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {t('text_humanizer.pagemode_back', { defaultValue: 'Humanize text' })}
          </Button>
        )}

        {/* Right: every other mode, one menu deep so it never competes with the simple flow. */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" data-testid="hm-othertools">
              {ActiveIcon && activeOther ? (
                <>
                  <ActiveIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  {t(`text_humanizer.${activeOther.labelKey}`, { defaultValue: activeOther.labelDefault })}
                </>
              ) : (
                t('text_humanizer.other_tools', { defaultValue: 'Other tools' })
              )}
              <ChevronDown className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {OTHER_MODES.map((m) => {
              const Icon = m.icon;
              return (
                <DropdownMenuItem
                  key={m.mode}
                  onClick={() => onMode(m.mode)}
                  data-testid={`hm-pagemode-${m.mode}`}
                  className="gap-2 text-xs"
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="flex-1">
                    {t(`text_humanizer.${m.labelKey}`, { defaultValue: m.labelDefault })}
                  </span>
                  {mode === m.mode ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Current-mode help. The honest 'text' note MUST stay visible — the algorithm is a fast first
          pass, not a detector bypass; the "Make it yours" coach under the output is the honest step. */}
      {mode === 'text' ? (
        <p className="text-xs text-muted-foreground">
          {t('text_humanizer.pagemode_text_help', {
            defaultValue:
              'A fast first pass — it cleans up an AI draft, but it cannot make the text read as human to a detector. Rewrite the flagged sentences in "Make it yours" (below the result) for that.',
          })}
        </p>
      ) : mode === 'guide' ? (
        <p className="text-xs text-muted-foreground">
          {t('text_humanizer.pagemode_guide_help', {
            defaultValue:
              'Recommended. We mark the sentences that read as machine-written, and you rewrite them in your own words — the only thing that reads as genuinely human, because it is.',
          })}
        </p>
      ) : mode === 'coach' ? (
        <p className="text-xs text-muted-foreground">
          {t('text_humanizer.pagemode_coach_help', {
            defaultValue:
              'Runs entirely in your browser — no upload, no cost. We flag the AI tells in each sentence and you rewrite them in your own voice, watching each fingerprint clear as you type.',
          })}
        </p>
      ) : mode === 'document' ? (
        <p className="text-xs text-muted-foreground">
          {t('text_humanizer.pagemode_document_help', {
            defaultValue:
              'Upload a Word / PowerPoint / PDF and keep its exact layout. We extract every block and losslessly rebuild the file, with a coverage preview of what would be humanized.',
          })}
        </p>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export interface TextHumanizerPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function TextHumanizerPage({ category, tool }: TextHumanizerPageProps) {
  const { t } = useTranslation('tools');
  // ONE simple flow is what the user sees first: paste → Target → Humanize → output, with the
  // client-side "Make it yours" coach folded UNDER that output (both-in-one). The other modes
  // (guide / coach / anchor / document) stay reachable behind a secondary "Other tools" menu, but
  // the algorithm-humanize path is the default landing so the tool reads as one thing, not five.
  const [pageMode, setPageMode] = useState<PageMode>('text');
  const [mode, setMode] = useState<'paste' | 'upload'>('paste');
  const [editMode, setEditMode] = useState<EditMode>('auto');
  const [register, setRegister] = useState<Register>('auto');
  const [tone, setTone] = useState<Tone>('auto');
  const [purpose, setPurpose] = useState<Purpose>('general');
  const [strength, setStrength] = useState<Strength>('balanced');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [dialect, setDialect] = useState<Dialect>('auto');
  const [styleOpen, setStyleOpen] = useState(false);

  // RHF + Zod own the two FREE-TEXT fields (text + styleSample) — the fields that carry
  // "unwanted things" and need validating. The primary textarea is rendered/owned by
  // StructuredToolShell, so both fields are driven in RHF's controlled-input mode
  // (register once → setValue/watch) rather than a native `{...register}` spread.
  // `mode: 'onChange'` gives live validation for the counters + the Run gate.
  const form = useForm<HumanizerFormData>({
    resolver: zodResolver(humanizerFormSchema),
    mode: 'onChange',
    defaultValues: { text: '', styleSample: '' },
  });
  // Aliased: the page already binds `register` to the STYLE register knob above.
  const { register: registerField, setValue, watch, formState } = form;
  const { errors, isValid } = formState; // read at top level so the proxy subscribes (RHF docs)

  useEffect(() => {
    registerField('text');
    registerField('styleSample');
  }, [registerField]);

  const text = watch('text');
  const styleSample = watch('styleSample');

  const setText = useCallback(
    (v: string) => setValue('text', v, { shouldValidate: true, shouldDirty: true }),
    [setValue],
  );
  const setStyleSample = useCallback(
    (v: string) => setValue('styleSample', v, { shouldValidate: true, shouldDirty: true }),
    [setValue],
  );

  // Only send set options; the backend defaults register + ignores empty style.
  // For editMode, only send `mode: 'polish'` for the surgical minimal-edit path;
  // omit `mode` entirely on 'humanize' so the default full-humanize is byte-identical.
  const extraInputs: Record<string, unknown> = {};
  // Opt into the HIP engine (local iterative-paraphrase that reads human to GPTZero's Basic scan).
  // Safe by default: the backend only uses it when HIP_ENABLED=1 and falls through to the standard
  // corpus-RAG humanizer on a gated/unreachable result — so this never changes behavior until HIP is live.
  extraInputs.hip = true;
  // Opt into async delivery (INFRA Layer 2). Safe by default: the backend only QUEUES when its
  // HUMANIZE_QUEUE is bound — otherwise it runs synchronously and returns the result inline exactly
  // as before. When the queue IS enabled (for scale), aiRunner transparently polls the job to
  // completion, so this never changes behavior until the queue is turned on.
  extraInputs.async = true;
  // 'auto' + 'polish' are sent explicitly; 'humanize' omits `mode` (backend's default whole-doc path).
  if (editMode === 'polish') extraInputs.mode = 'polish';
  else if (editMode === 'auto') extraInputs.mode = 'auto';
  if (register !== 'auto') extraInputs.register = register;
  // 'auto' → let the backend detect the content's writing style and pick the best-fit tone (and
  // return the detected style + honest detectability). Any explicit choice overrides that.
  if (tone !== 'auto') extraInputs.tone = tone;
  else extraInputs.auto_tone = true;
  if (purpose !== 'general') extraInputs.purpose = purpose;
  if (strength !== 'balanced') extraInputs.strength = strength;
  if (dialect !== 'auto') extraInputs.dialect = dialect;
  if (styleSample.trim()) extraInputs.style_sample = styleSample.trim();

  const handleExtract = useCallback((extracted: string) => {
    setText(extracted);
    if (extracted) setMode('paste'); // drop back to the editable textarea with the text filled
  }, [setText]);

  const toolFullSlug = `/tools/${category.slug}/${tool.slug}`;

  return (
    <ToolPageShell category={category} tool={tool}>
      <div className="mb-6">
        <PageModeTabs mode={pageMode} onMode={setPageMode} />
      </div>
      {pageMode === 'guide' ? (
        <GuidedRewriteTab />
      ) : pageMode === 'coach' ? (
        <CoachTab />
      ) : pageMode === 'anchor' ? (
        <AnchorEditTab />
      ) : pageMode === 'document' ? (
        <DocumentPreservePanel toolFullSlug={toolFullSlug} />
      ) : (
      <StructuredToolShell
        toolId="ai.text_humanizer"
        toolFullSlug={toolFullSlug}
        testidPrefix="hm"
        inputLabel={t('text_humanizer.text_label')}
        inputPlaceholder={t('text_humanizer.text_placeholder')}
        inputHelp={t('text_humanizer.text_help')}
        inputRows={10}
        value={text}
        onValueChange={setText}
        canSubmit={isValid}
        extraInputs={extraInputs}
        inputAccessory={<InputModeTabs mode={mode} onMode={setMode} onExtract={handleExtract} />}
        inputFooter={
          <>
            <HumanizerInputFooter text={text} errorKey={errors.text?.message} />
            <MarkdownInputPreview text={text} />
            <ClarityQuickAction text={text} />
          </>
        }
        knobs={
          <HumanizerKnobs
            editMode={editMode}
            onEditMode={setEditMode}
            register={register}
            onRegister={setRegister}
            tone={tone}
            onTone={setTone}
            purpose={purpose}
            onPurpose={setPurpose}
            strength={strength}
            onStrength={setStrength}
            advancedOpen={advancedOpen}
            onToggleAdvanced={setAdvancedOpen}
            dialect={dialect}
            onDialect={setDialect}
            styleOpen={styleOpen}
            onToggleStyle={() => setStyleOpen((o) => !o)}
            styleSample={styleSample}
            onStyleSample={setStyleSample}
            styleError={errors.styleSample?.message}
          />
        }
      >
        {(data) => <HumanizerResult data={data} />}
      </StructuredToolShell>
      )}
    </ToolPageShell>
  );
}
