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
import { Copy, Check } from 'lucide-react';
import { useState, useCallback } from 'react';

import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { StructuredToolShell } from '@/components/tools/StructuredToolShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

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
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs text-muted-foreground">
          {t('text_humanizer.humanized_status_note', {
            defaultValue: 'Atypical spans (amber) were rewritten for a more natural voice.',
          })}
        </p>
        <ClassificationBadge classification={data.classification} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <OriginalHighlight chunks={data.chunks} />
        {data.humanized_text !== undefined ? (
          <HumanizedBlock humanizedText={data.humanized_text} />
        ) : null}
      </div>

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

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export interface TextHumanizerPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function TextHumanizerPage({ category, tool }: TextHumanizerPageProps) {
  const { t } = useTranslation('tools');
  return (
    <ToolPageShell category={category} tool={tool}>
      <StructuredToolShell
        toolId="ai.text_humanizer"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        testidPrefix="hm"
        inputLabel={t('text_humanizer.text_label')}
        inputPlaceholder={t('text_humanizer.text_placeholder')}
        inputHelp={t('text_humanizer.text_help')}
        inputRows={10}
      >
        {(data) => <HumanizerResult data={data} />}
      </StructuredToolShell>
    </ToolPageShell>
  );
}
