// CTA Generator (generators.cta_generator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface CtaGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function CtaGeneratorPage({ category, tool }: CtaGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [count, setCount] = useState('5');
  const [goal, setGoal] = useState('signup');
  const [tone, setTone] = useState('urgent');
  return (
    <AiPromptShell
      toolId="generators.cta_generator"
      toolFullSlug={slug}
      testidPrefix="cta"
      inputLabel={t('cta_generator.text_label')}
      inputPlaceholder={t('cta_generator.text_placeholder')}
      inputHelp={t('cta_generator.text_help')}
      inputRows={5}
      extraInputs={{ count: Number(count), goal, tone }}
      knobs={
        <div className="flex flex-wrap gap-4">
          <div className="space-y-2 sm:w-1/4">
            <Label htmlFor="cta-count">{t('cta_generator.count_label')}</Label>
            <Select value={count} onValueChange={setCount}>
              <SelectTrigger id="cta-count" data-testid="cta-count"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="3">3</SelectItem>
                <SelectItem value="5">5</SelectItem>
                <SelectItem value="8">8</SelectItem>
                <SelectItem value="10">10</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2 sm:w-1/4">
            <Label htmlFor="cta-goal">{t('cta_generator.goal_label')}</Label>
            <Select value={goal} onValueChange={setGoal}>
              <SelectTrigger id="cta-goal" data-testid="cta-goal"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="signup">{t('cta_generator.goal_options.signup')}</SelectItem>
                <SelectItem value="buy">{t('cta_generator.goal_options.buy')}</SelectItem>
                <SelectItem value="download">{t('cta_generator.goal_options.download')}</SelectItem>
                <SelectItem value="contact">{t('cta_generator.goal_options.contact')}</SelectItem>
                <SelectItem value="subscribe">{t('cta_generator.goal_options.subscribe')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2 sm:w-1/4">
            <Label htmlFor="cta-tone">{t('cta_generator.tone_label')}</Label>
            <Select value={tone} onValueChange={setTone}>
              <SelectTrigger id="cta-tone" data-testid="cta-tone"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="urgent">{t('cta_generator.tone_options.urgent')}</SelectItem>
                <SelectItem value="friendly">{t('cta_generator.tone_options.friendly')}</SelectItem>
                <SelectItem value="professional">{t('cta_generator.tone_options.professional')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      }
    />
  );
}
