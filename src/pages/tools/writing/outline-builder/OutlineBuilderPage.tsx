// Writing — Outline Builder (writing.outline_builder).
// Organises raw notes into a headed outline and flags content gaps.
// Read-only diagnosis; no rewrite/apply affordance per the platform invariant.
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { StructuredToolShell } from '@/components/tools/StructuredToolShell';
import { Badge } from '@/components/ui/badge';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Section {
  heading: string;
  supporting_points: string[];
  gaps_to_fill: string[];
}

function OutlineResult({ data }: { data: unknown }) {
  const { t } = useTranslation('tools');
  const sections = (data as { sections?: Section[] })?.sections ?? [];
  return (
    <div className="space-y-5">
      {sections.map((s, i) => (
        <div key={i} className="space-y-2">
          <h3 className="font-semibold">{s.heading}</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {s.supporting_points.map((p, j) => (
              <li key={j}>{p}</li>
            ))}
          </ul>
          {s.gaps_to_fill.length ? (
            <div className="flex flex-wrap gap-2 pt-1">
              <span className="text-xs text-muted-foreground">
                {t('outline_builder.gaps', { defaultValue: 'Gaps to fill:' })}
              </span>
              {s.gaps_to_fill.map((g, k) => (
                <Badge key={k} variant="outline" className="border-amber-500/50">
                  {g}
                </Badge>
              ))}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export interface OutlineBuilderPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function OutlineBuilderPage({ category, tool }: OutlineBuilderPageProps) {
  const { t } = useTranslation('tools');
  return (
    <ToolPageShell category={category} tool={tool}>
      <StructuredToolShell
        toolId="writing.outline_builder"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        testidPrefix="ob"
        inputLabel={t('outline_builder.text_label', { defaultValue: 'Your notes' })}
        inputPlaceholder={t('outline_builder.text_placeholder', { defaultValue: 'Dump your raw notes, bullet points, half-ideas…' })}
        inputHelp={t('outline_builder.text_help', { defaultValue: 'We organize only your ideas and flag gaps — we never invent content for you.' })}
      >
        {(data) => <OutlineResult data={data} />}
      </StructuredToolShell>
    </ToolPageShell>
  );
}
