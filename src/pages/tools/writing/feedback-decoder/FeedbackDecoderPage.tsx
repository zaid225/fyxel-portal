// Writing — Feedback Decoder (writing.feedback_decoder).
// Locates and explains each feedback comment in the user's draft.
// Read-only diagnosis; no rewrite/apply affordance per the platform invariant.
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { StructuredToolShell } from '@/components/tools/StructuredToolShell';
import { Card, CardContent } from '@/components/ui/card';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Item {
  comment: string;
  located_span: string;
  why_a_reader_sees_this: string;
  kind_of_evidence_that_would_help: string;
}

function FeedbackResult({ data }: { data: unknown }) {
  const { t } = useTranslation('tools');
  const items = (data as { items?: Item[] })?.items ?? [];
  return (
    <div className="space-y-3">
      {items.map((it, i) => (
        <Card key={i}>
          <CardContent className="space-y-2 p-4 text-sm">
            <p className="font-medium">{it.comment}</p>
            <p className="text-muted-foreground">
              <span className="font-medium text-foreground">
                {t('feedback_decoder.where', { defaultValue: 'Where' })}:{' '}
              </span>
              &ldquo;{it.located_span}&rdquo;
            </p>
            <p className="text-muted-foreground">
              <span className="font-medium text-foreground">
                {t('feedback_decoder.why', { defaultValue: 'Why a reader sees this' })}:{' '}
              </span>
              {it.why_a_reader_sees_this}
            </p>
            <p className="text-muted-foreground">
              <span className="font-medium text-foreground">
                {t('feedback_decoder.evidence', { defaultValue: 'What would help' })}:{' '}
              </span>
              {it.kind_of_evidence_that_would_help}
            </p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export interface FeedbackDecoderPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function FeedbackDecoderPage({ category, tool }: FeedbackDecoderPageProps) {
  const { t } = useTranslation('tools');
  return (
    <ToolPageShell category={category} tool={tool}>
      <StructuredToolShell
        toolId="writing.feedback_decoder"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        testidPrefix="fd"
        inputRows={14}
        inputLabel={t('feedback_decoder.text_label', { defaultValue: 'Your draft, then the feedback' })}
        inputPlaceholder={t('feedback_decoder.text_placeholder', { defaultValue: 'Paste your draft, then put each feedback comment on its own line starting with FEEDBACK:' })}
        inputHelp={t('feedback_decoder.text_help', { defaultValue: "Prefix each comment with FEEDBACK:. We locate and explain each one — we don't write the fix." })}
      >
        {(data) => <FeedbackResult data={data} />}
      </StructuredToolShell>
    </ToolPageShell>
  );
}
