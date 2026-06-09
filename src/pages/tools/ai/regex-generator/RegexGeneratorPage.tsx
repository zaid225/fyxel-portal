// Regex Generator (ai.regex_generator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const FLAVORS = ['javascript', 'python', 'pcre', 'posix', 'rust'] as const;
type Flavor = (typeof FLAVORS)[number];

export interface RegexGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function RegexGeneratorPage({ category, tool }: RegexGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [flavor, setFlavor] = useState<Flavor>('javascript');
  return (
    <AiPromptShell
      toolId="ai.regex_generator"
      toolFullSlug={slug}
      testidPrefix="rg"
      inputLabel={t('regex_generator.description_label')}
      inputPlaceholder={t('regex_generator.description_placeholder')}
      inputRows={5}
      extraInputs={{ flavor }}
      knobs={
        <div className="space-y-2 sm:w-1/3">
          <Label htmlFor="rg-flavor">{t('regex_generator.flavor_label')}</Label>
          <Select value={flavor} onValueChange={(v) => setFlavor(v as Flavor)}>
            <SelectTrigger id="rg-flavor" data-testid="rg-flavor"><SelectValue /></SelectTrigger>
            <SelectContent>
              {FLAVORS.map((f) => <SelectItem key={f} value={f}>{f.toUpperCase()}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      }
    />
  );
}
