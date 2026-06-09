// PodcastTranscribe (media.podcast_transcribe) — audio → transcript with
// speaker labels + timestamps. Backend AI tool: audio sent as a base64 data
// URL, transcript returned as outputs.text. Prompt lives on the backend.
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiAudioShell } from '@/components/tools/AiAudioShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface PodcastTranscribePageProps { category: PublicCategory; tool: PublicTool; }
export default function PodcastTranscribePage({ category, tool }: PodcastTranscribePageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiAudioShell
      toolId="media.podcast_transcribe"
      toolFullSlug={slug}
      testidPrefix="podcast_transcribe"
      downloadName="podcast-transcript"
      inputLabel={t('media_podcast_transcribe.audio_upload_label', { defaultValue: 'Upload your podcast audio' })}
      inputHelp={t('media_podcast_transcribe.audio_upload_help', {
        defaultValue: 'We transcribe your podcast with speaker labels and timestamps, so you can skim, quote, and repurpose each segment. Keep files under ~18 MB.',
      })}
    />
  );
}
