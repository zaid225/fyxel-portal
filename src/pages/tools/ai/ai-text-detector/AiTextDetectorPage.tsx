// AI Text Detector (ai.ai_text_detector).
// Structured output: band + classification + signal bars + per-chunk heatmap + grammar findings + caveats.
// Hard rule: NO binary "AI" or "Human" verdict anywhere in this file.
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { StructuredToolShell } from '@/components/tools/StructuredToolShell';
import { Badge } from '@/components/ui/badge';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// ── Types ────────────────────────────────────────────────────────────────────

type Band = 'low' | 'medium' | 'high' | 'inconclusive';
type Classification = 'full_human' | 'mix' | 'full_ai' | 'inconclusive';

interface ChunkSignals {
  corpus_semantic?: number;
  ngram?: number;
  stylometric?: number;
}

interface DetectorChunk {
  index: number;
  text?: string;
  char_start: number;
  char_end: number;
  atypicality: number;
  signals: ChunkSignals;
}

interface DetectorData {
  band: Band;
  reason?: string;
  classification?: Classification;
  overall_signals?: Record<string, number>;
  feature_breakdown?: { corpus_similarity: number; llm_judge: number };
  chunks?: DetectorChunk[];
  grammar_findings?: string[];
  caveats: string[];
}

// ── Constants ─────────────────────────────────────────────────────────────────

const BAND_VARIANT: Record<Band, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  low: 'secondary',
  medium: 'default',
  high: 'destructive',
  inconclusive: 'outline',
};

// Known signal keys → i18n sub-key (the component looks up label + explanation).
// Set for O(1) membership checks (js-set-map-lookups).
const KNOWN_SIGNAL_KEYS = new Set(['corpus_semantic', 'ngram', 'stylometric', 'judge']);

// ── Module-level sub-components ───────────────────────────────────────────────

interface ClassificationChipProps {
  classification: Classification;
}

function ClassificationChip({ classification }: ClassificationChipProps) {
  const { t } = useTranslation('tools');
  const label = t(`ai_text_detector.classification_${classification}`, {
    defaultValue: classification,
  });
  return (
    <p className="text-sm text-muted-foreground">
      <span className="font-medium text-foreground">{label}</span>
    </p>
  );
}

interface SignalBarRowProps {
  signalKey: string;
  /** 0–1 raw value from backend. */
  rawValue: number;
}

function SignalBarRow({ signalKey, rawValue }: SignalBarRowProps) {
  const { t } = useTranslation('tools');
  const pct = Math.max(0, Math.min(100, Math.round(rawValue * 100)));
  const isKnown = KNOWN_SIGNAL_KEYS.has(signalKey);
  const label = isKnown
    ? t(`ai_text_detector.signal_${signalKey}_label`, { defaultValue: signalKey })
    : signalKey;
  const explanation = isKnown
    ? t(`ai_text_detector.signal_${signalKey}_explanation`, { defaultValue: '' })
    : '';

  return (
    <div className="space-y-1">
      <div className="flex justify-between text-sm">
        <span className="font-medium text-foreground">{label}</span>
        <span className="tabular-nums text-muted-foreground">{pct}%</span>
      </div>
      {explanation ? (
        <p className="text-xs text-muted-foreground">{explanation}</p>
      ) : null}
      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-foreground/40 transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

interface SignalBarsProps {
  overallSignals: Record<string, number>;
}

function SignalBars({ overallSignals }: SignalBarsProps) {
  const { t } = useTranslation('tools');
  const entries = Object.entries(overallSignals);
  if (entries.length === 0) {
    return null;
  }
  return (
    <div className="space-y-4">
      <p className="text-sm font-medium text-muted-foreground">
        {t('ai_text_detector.signals_heading', { defaultValue: 'Signal breakdown' })}
      </p>
      <div className="space-y-4">
        {entries.map(([key, value]) => (
          <SignalBarRow key={key} signalKey={key} rawValue={value} />
        ))}
      </div>
    </div>
  );
}

/** Maps atypicality (0–1) to a CSS rgba background. Green→Amber→Red. */
function atypicalityToBg(atypicality: number): string {
  const clamped = Math.max(0, Math.min(1, atypicality));
  if (clamped < 0.4) {
    // green tint, opacity scaled by clamped
    const alpha = clamped * 0.5;
    return `rgba(34,197,94,${alpha.toFixed(2)})`;
  }
  if (clamped < 0.7) {
    // amber tint
    const alpha = 0.2 + (clamped - 0.4) * 0.6;
    return `rgba(234,179,8,${alpha.toFixed(2)})`;
  }
  // red tint
  const alpha = 0.3 + (clamped - 0.7) * 0.7;
  return `rgba(239,68,68,${alpha.toFixed(2)})`;
}

interface ChunkHeatmapProps {
  chunks: DetectorChunk[];
  originalText?: string;
}

function ChunkHeatmap({ chunks, originalText }: ChunkHeatmapProps) {
  const { t } = useTranslation('tools');
  if (chunks.length === 0) {
    return null;
  }
  return (
    <div className="space-y-3">
      <p className="text-sm font-medium text-muted-foreground">
        {t('ai_text_detector.chunks_heading', { defaultValue: 'Passage breakdown' })}
      </p>
      <div className="space-y-2">
        {chunks.map((chunk, idx) => (
          <ChunkHeatmapCard
            key={chunk.index}
            chunk={chunk}
            displayIndex={idx}
            originalText={originalText}
          />
        ))}
      </div>
    </div>
  );
}

interface ChunkHeatmapCardProps {
  chunk: DetectorChunk;
  displayIndex: number;
  originalText?: string;
}

function ChunkHeatmapCard({ chunk, displayIndex, originalText }: ChunkHeatmapCardProps) {
  const { t } = useTranslation('tools');
  const pct = Math.round(chunk.atypicality * 100);
  const bg = atypicalityToBg(chunk.atypicality);

  // Prefer the chunk's own text field (now present from backend).
  // Fall back to slicing originalText by char offsets for backward compat,
  // then to null (renders just the "Chunk N / atypicality" header).
  const snippetFromText = typeof chunk.text === 'string' && chunk.text.length > 0
    ? chunk.text
    : null;

  const hasValidOffsets =
    snippetFromText === null &&
    typeof originalText === 'string' &&
    chunk.char_end > chunk.char_start &&
    chunk.char_end <= originalText.length;

  const snippet = snippetFromText ?? (hasValidOffsets ? originalText!.slice(chunk.char_start, chunk.char_end) : null);

  const label = t('ai_text_detector.chunk_label', {
    defaultValue: 'Chunk {{n}}',
    n: displayIndex + 1,
  });
  const atypLabel = t('ai_text_detector.chunk_atypicality', {
    defaultValue: 'Atypicality: {{pct}}%',
    pct,
  });

  return (
    <div
      className="rounded-md border border-border p-3 space-y-1 text-sm"
      style={{ backgroundColor: bg }}
    >
      <div className="flex items-center justify-between">
        <span className="font-medium text-foreground">{label}</span>
        <span className="text-xs text-muted-foreground tabular-nums">{atypLabel}</span>
      </div>
      {snippet !== null ? (
        <p className="text-foreground/80 leading-relaxed whitespace-pre-wrap break-words">
          {snippet}
        </p>
      ) : null}
    </div>
  );
}

interface GrammarFindingsProps {
  findings: string[];
}

function GrammarFindings({ findings }: GrammarFindingsProps) {
  const { t } = useTranslation('tools');
  if (findings.length === 0) {
    return null;
  }
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-foreground">
        {t('ai_text_detector.grammar_heading', { defaultValue: 'Grammar & punctuation observations' })}
      </p>
      <ul className="space-y-1 list-disc list-inside text-sm text-muted-foreground">
        {findings.map((finding, i) => (
          <li key={i}>{finding}</li>
        ))}
      </ul>
    </div>
  );
}

// ── Main result renderer ──────────────────────────────────────────────────────

interface DetectorResultProps {
  data: unknown;
}

function DetectorResult({ data }: DetectorResultProps) {
  const { t } = useTranslation('tools');
  const d = data as DetectorData | null | undefined;
  if (!d?.band) {
    return null;
  }
  const bandLabel = t(`ai_text_detector.band_${d.band}`, { defaultValue: d.band });

  return (
    <div className="space-y-6">
      {/* Band chip + classification — neutral labels only, no binary verdict */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <Badge variant={BAND_VARIANT[d.band]} className="text-base px-3 py-1">
            {bandLabel}
          </Badge>
        </div>
        {d.classification ? (
          <ClassificationChip classification={d.classification} />
        ) : null}
      </div>

      {/* Signal bars — overall_signals (new shape) or legacy feature_breakdown */}
      {d.overall_signals && Object.keys(d.overall_signals).length > 0 ? (
        <SignalBars overallSignals={d.overall_signals} />
      ) : d.feature_breakdown ? (
        <div className="space-y-4">
          <p className="text-sm font-medium text-muted-foreground">
            {t('ai_text_detector.signals_heading', { defaultValue: 'Signal breakdown' })}
          </p>
          <SignalBarRow signalKey="corpus_semantic" rawValue={d.feature_breakdown.corpus_similarity} />
          <SignalBarRow signalKey="judge" rawValue={d.feature_breakdown.llm_judge} />
        </div>
      ) : null}

      {/* Per-chunk heatmap */}
      {d.chunks && d.chunks.length > 0 ? (
        <ChunkHeatmap chunks={d.chunks} />
      ) : null}

      {/* Grammar findings */}
      {d.grammar_findings && d.grammar_findings.length > 0 ? (
        <GrammarFindings findings={d.grammar_findings} />
      ) : null}

      {/* Caveats — rendered prominently as the honesty disclaimer */}
      {d.caveats.length > 0 ? (
        <div className="rounded-md border border-border bg-muted/40 p-4 space-y-2">
          <p className="text-sm font-semibold">
            {t('ai_text_detector.caveats_heading', { defaultValue: 'Important limitations' })}
          </p>
          <ul className="space-y-1 list-disc list-inside text-sm text-muted-foreground">
            {d.caveats.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

// ── Page export ───────────────────────────────────────────────────────────────

export interface AiTextDetectorPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function AiTextDetectorPage({ category, tool }: AiTextDetectorPageProps) {
  const { t } = useTranslation('tools');
  return (
    <ToolPageShell category={category} tool={tool}>
      <StructuredToolShell
        toolId="ai.ai_text_detector"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        testidPrefix="det"
        inputLabel={t('ai_text_detector.text_label', { defaultValue: 'Text to analyse' })}
        inputPlaceholder={t('ai_text_detector.text_placeholder', {
          defaultValue: 'Paste the text you want to analyse (minimum ~120 words for reliable results)…',
        })}
        inputHelp={t('ai_text_detector.text_help', {
          defaultValue:
            'Results are a probabilistic signal, not a verdict. Always read the limitations below the result.',
        })}
      >
        {(data) => <DetectorResult data={data} />}
      </StructuredToolShell>
    </ToolPageShell>
  );
}
