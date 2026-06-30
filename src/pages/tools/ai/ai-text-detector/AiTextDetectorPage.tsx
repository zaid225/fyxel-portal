// AI Text Detector (ai.ai_text_detector).
// Structured output: band (low/medium/high/inconclusive) + signal breakdown + caveats.
// Hard rule: NO binary "AI" or "Human" verdict anywhere in this file.
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { StructuredToolShell } from '@/components/tools/StructuredToolShell';
import { Badge } from '@/components/ui/badge';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

type Band = 'low' | 'medium' | 'high' | 'inconclusive';

interface FeatureBreakdown {
  corpus_similarity: number;
  llm_judge: number;
}

interface DetectorData {
  band: Band;
  reason?: string;
  feature_breakdown?: FeatureBreakdown;
  caveats: string[];
}

// Band chip: neutral descriptive labels only — no "AI" or "Human" verdict words.
const BAND_VARIANT: Record<Band, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  low: 'secondary',
  medium: 'default',
  high: 'destructive',
  inconclusive: 'outline',
};

function SignalBar({ label, value }: { label: string; value: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)));
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-sm text-muted-foreground">
        <span>{label}</span>
        <span className="tabular-nums">{pct}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-foreground/40 transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function DetectorResult({ data }: { data: unknown }) {
  const { t } = useTranslation('tools');
  const d = data as DetectorData | null | undefined;
  if (!d?.band) {
    return null;
  }
  const bandLabel = t(`ai_text_detector.band_${d.band}`, { defaultValue: d.band });
  return (
    <div className="space-y-6">
      {/* Band chip — neutral label only */}
      <div className="flex items-center gap-3">
        <Badge variant={BAND_VARIANT[d.band]} className="text-base px-3 py-1">
          {bandLabel}
        </Badge>
      </div>

      {/* Per-signal breakdown bars (optional — only when backend provides them) */}
      {d.feature_breakdown ? (
        <div className="space-y-3">
          <p className="text-sm font-medium text-muted-foreground">
            {t('ai_text_detector.signals_heading', { defaultValue: 'Signal breakdown' })}
          </p>
          <SignalBar
            label={t('ai_text_detector.signal_corpus', { defaultValue: 'Corpus similarity' })}
            value={d.feature_breakdown.corpus_similarity}
          />
          <SignalBar
            label={t('ai_text_detector.signal_judge', { defaultValue: 'Model judgement' })}
            value={d.feature_breakdown.llm_judge}
          />
        </div>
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
        inputPlaceholder={t('ai_text_detector.text_placeholder', { defaultValue: 'Paste the text you want to analyse (minimum ~120 words for reliable results)…' })}
        inputHelp={t('ai_text_detector.text_help', { defaultValue: 'Results are a probabilistic signal, not a verdict. Always read the limitations below the result.' })}
      >
        {(data) => <DetectorResult data={data} />}
      </StructuredToolShell>
    </ToolPageShell>
  );
}
