// Text Rewriter (ai.text_rewriter).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const TONES = ['professional', 'casual', 'friendly', 'formal', 'persuasive', 'humorous', 'concise', 'academic'] as const;
type Tone = (typeof TONES)[number];

export interface TextRewriterPageProps { category: PublicCategory; tool: PublicTool; }
export default function TextRewriterPage({ category, tool }: TextRewriterPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [tone, setTone] = useState<Tone>('professional');
  return (
    <AiPromptShell
      toolId="ai.text_rewriter"
      toolFullSlug={slug}
      testidPrefix="tr"
      inputLabel={t('text_rewriter.text_label')}
      inputPlaceholder={t('text_rewriter.text_placeholder')}
      inputRows={10}
      extraInputs={{ tone }}
      knobs={
        <div className="space-y-2 sm:w-1/3">
          <Label htmlFor="tr-tone">{t('text_rewriter.tone_label')}</Label>
          <Select value={tone} onValueChange={(v) => setTone(v as Tone)}>
            <SelectTrigger id="tr-tone" data-testid="tr-tone"><SelectValue /></SelectTrigger>
            <SelectContent>
              {TONES.map((t2) => <SelectItem key={t2} value={t2}>{t(`text_rewriter.tone_options.${t2}`)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      }
    />
  );
}
