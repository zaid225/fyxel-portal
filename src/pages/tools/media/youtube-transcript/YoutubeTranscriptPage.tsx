// YoutubeTranscript (media.youtube_transcript) — server-bound proxy.
import { useTranslation } from 'react-i18next';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import { UrlInputField } from '@/components/tools/UrlInputField';
import { useToolTextForm } from '@/hooks/useToolTextForm';
import { toolUrlSchema } from '@/lib/schemas/tool-input';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface AvailableLanguage { code: string; name: string }

export interface YoutubeTranscriptPageProps { category: PublicCategory; tool: PublicTool; }
export default function YoutubeTranscriptPage({ category, tool }: YoutubeTranscriptPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

type FormValues = { url: string };
const youtubeTranscriptSchema = z.object({ url: toolUrlSchema });

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const { values, setField, errors, isValid, getSubmitValues } = useToolTextForm<FormValues>({
    schema: youtubeTranscriptSchema,
    defaultValues: { url: '' },
  });
  return (
    <ProxyToolShell
      toolId="media.youtube_transcript"
      toolFullSlug={slug}
      testidPrefix="youtube_transcript"
      canRun={isValid}
      buildInputs={() => ({ url: getSubmitValues().url })}
      inputs={
        <div className="space-y-2">
          <UrlInputField
            id="youtube_transcript-in"
            labelKey="youtube_transcript.input_label"
            value={values.url}
            onChange={(v) => setField('url', v)}
            errorKey={errors.url}
            testid="youtube_transcript-in"
            placeholder={t('youtube_transcript.input_placeholder')}
          />
          <p className="text-xs text-muted-foreground">{t('youtube_transcript.input_help')}</p>
        </div>
      }
      renderOutputs={(outputs) => {
        const language = outputs.language as string | undefined;
        const availableLanguages = (outputs.available_languages as AvailableLanguage[] | undefined) ?? [];
        const text = (outputs.text as string | undefined) ?? '';
        const languageName = availableLanguages.find((l) => l.code === language)?.name ?? language;

        const handleCopy = async () => {
          try {
            await navigator.clipboard.writeText(text);
            toast.success(t('shell.copied'));
          } catch {
            toast.error(t('shell.copy_failed'));
          }
        };

        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2" data-testid="youtube_transcript-languages">
              {languageName ? (
                <Badge data-testid="youtube_transcript-language">
                  {t('youtube_transcript.language_badge', { language: languageName })}
                </Badge>
              ) : null}
              {availableLanguages
                .filter((l) => l.code !== language)
                .map((l) => (
                  <Badge key={l.code} variant="outline">{l.name}</Badge>
                ))}
            </div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium">{t('youtube_transcript.transcript_heading')}</h3>
              <Button
                variant="outline"
                size="sm"
                onClick={handleCopy}
                className="gap-2"
                data-testid="youtube_transcript-copy"
                disabled={!text}
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                {t('shell.copy_output')}
              </Button>
            </div>
            <div
              className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-md border bg-muted/20 p-3 text-sm"
              data-testid="youtube_transcript-text"
            >
              {text || t('youtube_transcript.empty_transcript')}
            </div>
          </div>
        );
      }}
    />
  );
}
