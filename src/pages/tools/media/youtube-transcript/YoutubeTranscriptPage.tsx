// YoutubeTranscript (media.youtube_transcript) — server-bound proxy.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface YoutubeTranscriptPageProps { category: PublicCategory; tool: PublicTool; }
export default function YoutubeTranscriptPage({ category, tool }: YoutubeTranscriptPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [v, setV] = useState('');
  return (
    <ProxyToolShell toolId="media.youtube_transcript" toolFullSlug={slug} testidPrefix="youtube_transcript"
      canRun={v.trim().length > 0} buildInputs={() => ({ url: v.trim() })}
      inputs={<div className="space-y-2">
        <Label htmlFor="youtube_transcript-in">{t('youtube_transcript.input_label')}</Label>
        <Input id="youtube_transcript-in" data-testid="youtube_transcript-in" type="url" value={v} onChange={(e) => setV(e.target.value)} placeholder={t('youtube_transcript.input_placeholder')} />
        <p className="text-xs text-muted-foreground">{t('youtube_transcript.input_help')}</p>
      </div>}
      renderOutputs={(outputs) => (
        <pre className="max-h-96 overflow-auto rounded-md border bg-muted/20 p-3 font-mono text-xs" data-testid="youtube_transcript-out">{JSON.stringify(outputs, null, 2)}</pre>
      )}
    />
  );
}
