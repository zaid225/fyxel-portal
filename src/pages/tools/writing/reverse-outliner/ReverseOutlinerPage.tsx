// Writing — Reverse Outliner (writing.reverse_outliner).
// Maps what each paragraph claims vs. actually delivers. Read-only diagnosis;
// no rewrite/apply affordance per the platform invariant.
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { StructuredToolShell } from '@/components/tools/StructuredToolShell';
import { Badge } from '@/components/ui/badge';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Para {
  index: number;
  claimed_point: string;
  actual_point: string;
  drift_note: string;
  repetition_flag: boolean;
}

function ReverseOutlineResult({ data }: { data: unknown }) {
  const { t } = useTranslation('tools');
  const paragraphs = (data as { paragraphs?: Para[] })?.paragraphs ?? [];
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-muted-foreground">
          <tr>
            <th scope="col" className="p-2">#</th>
            <th scope="col" className="p-2">{t('reverse_outliner.col_claimed', { defaultValue: 'Claims to be about' })}</th>
            <th scope="col" className="p-2">{t('reverse_outliner.col_actual', { defaultValue: 'Actually delivers' })}</th>
            <th scope="col" className="p-2">{t('reverse_outliner.col_drift', { defaultValue: 'Drift' })}</th>
          </tr>
        </thead>
        <tbody>
          {paragraphs.map((p) => (
            <tr key={p.index} className="border-t align-top">
              {/* `index` is already 1-based per the schema/prompt contract
                  (structured.ts ReverseOutlineSchema; prompt "first paragraph = 1").
                  Rendering `index + 1` double-counted every paragraph. */}
              <td className="p-2 tabular-nums">{p.index}</td>
              <td className="p-2">{p.claimed_point}</td>
              <td className="p-2">{p.actual_point}</td>
              <td className="p-2">
                <span className="text-muted-foreground">{p.drift_note}</span>
                {p.repetition_flag ? (
                  <Badge variant="outline" className="ml-2">
                    {t('reverse_outliner.repeats', { defaultValue: 'Repeats earlier' })}
                  </Badge>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface ReverseOutlinerPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function ReverseOutlinerPage({ category, tool }: ReverseOutlinerPageProps) {
  const { t } = useTranslation('tools');
  return (
    <ToolPageShell category={category} tool={tool}>
      <StructuredToolShell
        toolId="writing.reverse_outliner"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        testidPrefix="ro"
        inputLabel={t('reverse_outliner.text_label', { defaultValue: 'Your draft' })}
        inputPlaceholder={t('reverse_outliner.text_placeholder', { defaultValue: 'Paste your draft (at least two paragraphs)…' })}
        inputHelp={t('reverse_outliner.text_help', { defaultValue: 'We map what each paragraph promises vs. delivers. We never rewrite your work.' })}
      >
        {(data) => <ReverseOutlineResult data={data} />}
      </StructuredToolShell>
    </ToolPageShell>
  );
}
