// MediaTranscribe (media.transcribe) — audio file → verbatim transcript.
// Backend AI tool: the audio is sent as a base64 data URL; the transcript
// comes back as outputs.text. Prompt lives on the backend (no FE prompt).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiAudioShell } from '@/components/tools/AiAudioShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface MediaTranscribePageProps { category: PublicCategory; tool: PublicTool; }
export default function MediaTranscribePage({ category, tool }: MediaTranscribePageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiAudioShell
      toolId="media.transcribe"
      toolFullSlug={slug}
      testidPrefix="transcribe"
      downloadName="transcript"
      inputLabel={t('media_transcribe.audio_upload_label', { defaultValue: 'Upload an audio file' })}
      inputHelp={t('media_transcribe.audio_upload_help', {
        defaultValue: 'We return a clean, verbatim transcript of your audio. MP3, WAV, and M4A all work — keep files under ~18 MB.',
      })}
    />
  );
}
