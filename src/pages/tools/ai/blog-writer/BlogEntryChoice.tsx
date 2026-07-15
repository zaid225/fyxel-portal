// BlogEntryChoice (Track C2 + B4) — the first fork on the blog writer:
// "Generate with AI" (the existing phased pipeline), "Write my own" (the blank
// Markdown editor, Tier A), and "Block editor" (the Notion-style block editor,
// Tier C / Batch 4 — beta). Three equal-weight choice cards.

import { useTranslation } from 'react-i18next';
import { Blocks, PenLine, Sparkles } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

interface BlogEntryChoiceProps {
  onChooseAI: () => void;
  onChooseCustom: () => void;
  onChooseBlock: () => void;
}

export function BlogEntryChoice({ onChooseAI, onChooseCustom, onChooseBlock }: BlogEntryChoiceProps) {
  const { t } = useTranslation('tools');
  return (
    <div className="space-y-3" data-testid="blog-entry-choice">
      <h2 className="text-lg font-semibold tracking-tight">
        {t('blog_writer.entry_choice_heading', { defaultValue: 'How do you want to start?' })}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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

        <Card className="flex flex-col border-2 transition-colors hover:border-primary/50">
          <CardContent className="flex flex-1 flex-col gap-3 p-5">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Blocks className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold">
                {t('blog_writer.entry_block_title', { defaultValue: 'Block editor' })}
              </h3>
              <Badge variant="secondary" data-testid="blog-entry-block-beta">
                {t('blog_writer.block_beta_badge', { defaultValue: 'Beta' })}
              </Badge>
            </div>
            <p className="flex-1 text-sm text-muted-foreground">
              {t('blog_writer.entry_block_desc', {
                defaultValue: 'Write in a Notion-style editor — type "/" for headings, lists, quotes, and code. Saved as Markdown.',
              })}
            </p>
            <Button variant="outline" onClick={onChooseBlock} className="gap-2" data-testid="blog-entry-block">
              <Blocks className="h-4 w-4" aria-hidden="true" />
              {t('blog_writer.entry_block_action', { defaultValue: 'Use the block editor' })}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
