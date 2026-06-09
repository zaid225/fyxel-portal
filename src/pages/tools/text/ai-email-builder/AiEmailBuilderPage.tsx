// AI Email Builder (text.ai_email_builder).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const TYPES = ['Cold Outreach', 'Follow-Up', 'Apology', 'Thank You', 'Job Application', 'Sales Pitch', 'Internal Update', 'Newsletter'];

export interface AiEmailBuilderPageProps { category: PublicCategory; tool: PublicTool; }
export default function AiEmailBuilderPage({ category, tool }: AiEmailBuilderPageProps) {
  return <ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>;
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [emailType, setEmailType] = useState('Cold Outreach');
  return (
    <AiPromptShell
      toolId="text.ai_email_builder"
      toolFullSlug={slug}
      testidPrefix="aeb"
      inputLabel={t('ai_email_builder.text_label', { defaultValue: 'Brief / context for the email' })}
      inputPlaceholder={t('ai_email_builder.text_placeholder', { defaultValue: 'Describe the recipient, your goal, and any key points…' })}
      inputRows={8}
      extraInputs={{ email_type: emailType }}
      knobs={
        <div className="space-y-2 sm:w-1/2">
          <Label htmlFor="aeb-type">{t('ai_email_builder.type_label', { defaultValue: 'Email type' })}</Label>
          <Select value={emailType} onValueChange={setEmailType}>
            <SelectTrigger id="aeb-type" data-testid="aeb-type"><SelectValue /></SelectTrigger>
            <SelectContent>{TYPES.map((typ) => <SelectItem key={typ} value={typ}>{typ}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      }
    />
  );
}
