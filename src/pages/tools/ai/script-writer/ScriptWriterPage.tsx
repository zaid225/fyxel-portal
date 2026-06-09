// Script Writer (ai.script_writer).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const FORMATS = ['youtube', 'tiktok', 'reels', 'podcast', 'ad', 'explainer'] as const;
type Format = (typeof FORMATS)[number];

export interface ScriptWriterPageProps { category: PublicCategory; tool: PublicTool; }
export default function ScriptWriterPage({ category, tool }: ScriptWriterPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [format, setFormat] = useState<Format>('youtube');
  const [duration, setDuration] = useState('60 seconds');
  return (
    <AiPromptShell
      toolId="ai.script_writer"
      toolFullSlug={slug}
      testidPrefix="sw"
      inputLabel={t('script_writer.topic_label')}
      inputPlaceholder={t('script_writer.topic_placeholder')}
      inputRows={4}
      extraInputs={{ format, duration }}
      knobs={
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2"><Label htmlFor="sw-format">{t('script_writer.format_label')}</Label>
            <Select value={format} onValueChange={(v) => setFormat(v as Format)}>
              <SelectTrigger id="sw-format" data-testid="sw-format"><SelectValue /></SelectTrigger>
              <SelectContent>{FORMATS.map((f) => <SelectItem key={f} value={f}>{t(`script_writer.format_options.${f}`)}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2"><Label htmlFor="sw-duration">{t('script_writer.duration_label')}</Label>
            <Input id="sw-duration" data-testid="sw-duration" type="text" value={duration} onChange={(e) => setDuration(e.target.value)} />
          </div>
        </div>
      }
    />
  );
}
