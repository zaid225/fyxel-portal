// nexvert-portal/src/pages/tools/writing/clarity-pass/ClarityPassPage.tsx
//
// Clarity Pass — LOCATE/EXPLAIN only, no rewrite affordance.
// Renders the AI's structured ClarityPassSchema output as flagged-sentence cards.
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { StructuredToolShell } from '@/components/tools/StructuredToolShell';
import { Card, CardContent } from '@/components/ui/card';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Flag { sentence: string; why_hard: string; reader_experience: string }

function ClarityResult({ data }: { data: unknown }) {
  const { t } = useTranslation('tools');
  const flags = (data as { flags?: Flag[] })?.flags ?? [];
  if (flags.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('clarity_pass.none')}
      </p>
    );
  }
  return (
    <div className="space-y-3">
      {flags.map((f, i) => (
        <Card key={i}>
          <CardContent className="space-y-2 p-4 text-sm">
            {/* i18n-allow: decorative quotation marks */}
            <p className="border-l-2 border-amber-500/60 pl-3 italic">"{f.sentence}"</p>
            <p className="text-muted-foreground">
              <span className="font-medium text-foreground">{t('clarity_pass.why_hard')}: </span>
              {f.why_hard}
            </p>
            <p className="text-muted-foreground">
              <span className="font-medium text-foreground">{t('clarity_pass.reader')}: </span>
              {f.reader_experience}
            </p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export interface ClarityPassPageProps { category: PublicCategory; tool: PublicTool }

export default function ClarityPassPage({ category, tool }: ClarityPassPageProps) {
  const { t } = useTranslation('tools');
  return (
    <ToolPageShell category={category} tool={tool}>
      <StructuredToolShell
        toolId="writing.clarity_pass"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        testidPrefix="cp"
        inputLabel={t('clarity_pass.text_label')}
        inputPlaceholder={t('clarity_pass.text_placeholder')}
        inputHelp={t('clarity_pass.text_help')}
      >
        {(data) => <ClarityResult data={data} />}
      </StructuredToolShell>
    </ToolPageShell>
  );
}
