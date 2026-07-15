// CustomBlogEditor (Track C2, Tier A) — the blank "Write my own" editor.
//
// Title input + Markdown textarea with a live BlogMarkdownPreview. Photos are
// added on demand via the EXISTING Unsplash images side-track (onFindImages →
// the page's fetchImages; results render in the shared BlogImagesPanel below).
// Autosave + publish are the shared Track-C path — this component only owns the
// text editing surface. No AI endpoints (assists come later).

import { useTranslation } from 'react-i18next';
import { ImagePlus, Loader2, RotateCcw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { BLOG_TOPIC_MAX } from '@/lib/schemas/blog';
import { BlogMarkdownPreview } from './BlogMarkdownPreview';

interface CustomBlogEditorProps {
  title: string;
  markdown: string;
  onTitleChange: (title: string) => void;
  onBodyChange: (markdown: string) => void;
  onFindImages: () => void;
  imagesBusy: boolean;
  onStartOver: () => void;
}

export function CustomBlogEditor({
  title,
  markdown,
  onTitleChange,
  onBodyChange,
  onFindImages,
  imagesBusy,
  onStartOver,
}: CustomBlogEditorProps) {
  const { t } = useTranslation('tools');
  // Assemble a preview that mirrors the published shape: `# title` then body.
  const previewMarkdown = `${title.trim() ? `# ${title.trim()}\n\n` : ''}${markdown}`;

  return (
    <Card data-testid="blog-custom-editor">
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-lg">
          {t('blog_writer.custom_heading', { defaultValue: 'Write your post' })}
        </CardTitle>
        <Button variant="ghost" size="sm" className="gap-1.5" onClick={onStartOver} data-testid="blog-custom-start-over">
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          {t('blog_writer.custom_start_over', { defaultValue: 'Start over' })}
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="blog-custom-title">
            {t('blog_writer.custom_title_label', { defaultValue: 'Title' })}
          </Label>
          <Input
            id="blog-custom-title"
            data-testid="blog-custom-title"
            value={title}
            maxLength={BLOG_TOPIC_MAX}
            placeholder={t('blog_writer.custom_title_placeholder', { defaultValue: 'Your post title' })}
            onChange={(e) => onTitleChange(e.target.value)}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="blog-custom-body">
              {t('blog_writer.custom_body_label', { defaultValue: 'Content (Markdown)' })}
            </Label>
            <Textarea
              id="blog-custom-body"
              data-testid="blog-custom-body"
              value={markdown}
              rows={18}
              className="font-mono text-sm"
              placeholder={t('blog_writer.custom_body_placeholder', {
                defaultValue: 'Write your post in Markdown — ## headings, **bold**, - lists, [links](https://…), and more.',
              })}
              onChange={(e) => onBodyChange(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <span className="text-sm font-medium">
              {t('blog_writer.custom_preview_label', { defaultValue: 'Preview' })}
            </span>
            {previewMarkdown.trim() ? (
              <BlogMarkdownPreview markdown={previewMarkdown} />
            ) : (
              <div className="flex min-h-[10rem] items-center justify-center rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">
                {t('blog_writer.custom_empty_preview', { defaultValue: 'Your formatted post will appear here.' })}
              </div>
            )}
          </div>
        </div>

        <div>
          <Button variant="outline" className="gap-2" onClick={onFindImages} disabled={imagesBusy} data-testid="blog-custom-find-images">
            {imagesBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ImagePlus className="h-4 w-4" aria-hidden="true" />}
            {imagesBusy
              ? t('blog_writer.custom_finding_images', { defaultValue: 'Finding photos…' })
              : t('blog_writer.custom_find_images', { defaultValue: 'Find photos on Unsplash' })}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
