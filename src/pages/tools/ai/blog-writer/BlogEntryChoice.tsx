// BlogEntryChoice (Track C2, Tier A) — the first fork on the blog writer:
// "Generate with AI" (the existing phased pipeline) vs "Write my own" (the
// blank custom editor). Two large, equal-weight choice cards.

import { useTranslation } from 'react-i18next';
import { PenLine, Sparkles } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

interface BlogEntryChoiceProps {
  onChooseAI: () => void;
  onChooseCustom: () => void;
}

export function BlogEntryChoice({ onChooseAI, onChooseCustom }: BlogEntryChoiceProps) {
  const { t } = useTranslation('tools');
  return (
    <div className="space-y-3" data-testid="blog-entry-choice">
      <h2 className="text-lg font-semibold tracking-tight">
        {t('blog_writer.entry_choice_heading', { defaultValue: 'How do you want to start?' })}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="flex flex-col border-2 transition-colors hover:border-primary/50">
          <CardContent className="flex flex-1 flex-col gap-3 p-5">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="text-base font-semibold">
              {t('blog_writer.entry_ai_title', { defaultValue: 'Generate with AI' })}
            </h3>
            <p className="flex-1 text-sm text-muted-foreground">
              {t('blog_writer.entry_ai_desc', {
                defaultValue: 'Research a topic on the live web, shape an outline, then draft it section by section.',
              })}
            </p>
            <Button onClick={onChooseAI} className="gap-2" data-testid="blog-entry-ai">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {t('blog_writer.entry_ai_action', { defaultValue: 'Generate with AI' })}
            </Button>
          </CardContent>
        </Card>

        <Card className="flex flex-col border-2 transition-colors hover:border-primary/50">
          <CardContent className="flex flex-1 flex-col gap-3 p-5">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <PenLine className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="text-base font-semibold">
              {t('blog_writer.entry_custom_title', { defaultValue: 'Write my own' })}
            </h3>
            <p className="flex-1 text-sm text-muted-foreground">
              {t('blog_writer.entry_custom_desc', {
                defaultValue: 'Start from a blank editor — write in Markdown with a live preview, add photos, and publish.',
              })}
            </p>
            <Button variant="outline" onClick={onChooseCustom} className="gap-2" data-testid="blog-entry-custom">
              <PenLine className="h-4 w-4" aria-hidden="true" />
              {t('blog_writer.entry_custom_action', { defaultValue: 'Write my own' })}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
