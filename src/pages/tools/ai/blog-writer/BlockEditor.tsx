// BlockEditor (Track B4, Tier C) — the Notion-style block editor surface.
//
// This module is the ONLY place @blocknote/* is imported, and it is loaded
// exclusively via React.lazy (see BlockEditorMount) so the heavy
// TipTap/ProseMirror stack lands in its OWN async chunk — never in the main
// bundle or the AI / Tier-A markdown editor paths.
//
// Markdown stays canonical: the editor seeds ONCE from the draft's stored body
// markdown (tryParseMarkdownToBlocks) and, on every edit, serializes back to
// markdown (blocksToMarkdownLossy) into the SAME sectionsMarkdown['custom'] slot
// the Tier-A editor writes — so autosave, content_md assembly, and the publish
// path are byte-for-byte the shared Track-C flow. Title is a separate field
// (assembleDraftMarkdown prepends `# title`), exactly like the Tier-A editor.

import { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ImagePlus, Loader2, RotateCcw } from 'lucide-react';
import { useCreateBlockNote } from '@blocknote/react';
import { BlockNoteView } from '@blocknote/shadcn';

// BlockNote structural styles + bundled font — imported HERE (in the lazy chunk)
// so they never reach the main CSS/JS bundle. The shadcn variant ships no theme
// tokens of its own; it consumes the app's tweakcn CSS vars (index.css @source).
import '@blocknote/core/fonts/inter.css';
import '@blocknote/shadcn/style.css';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useThemeStore } from '@/stores/themeStore';
import { BLOG_TOPIC_MAX } from '@/lib/schemas/blog';

export interface BlockEditorProps {
  title: string;
  /** Initial body markdown — seeded ONCE on mount (the editor owns it after). */
  markdown: string;
  onTitleChange: (title: string) => void;
  onBodyChange: (markdown: string) => void;
  onFindImages: () => void;
  imagesBusy: boolean;
  onStartOver: () => void;
  /** Drop to the Tier-A markdown editor (shared surface-switch action). */
  onSwitchToMarkdown: () => void;
}

/** Debounce for serialize-to-markdown so we don't convert on every keystroke. */
const SERIALIZE_DEBOUNCE_MS = 400;

export default function BlockEditor({
  title,
  markdown,
  onTitleChange,
  onBodyChange,
  onFindImages,
  imagesBusy,
  onStartOver,
  onSwitchToMarkdown,
}: BlockEditorProps) {
  const { t } = useTranslation('tools');
  // The app's resolved colour mode ('light' | 'dark') — BlockNote forces the
  // matching editor theme so it never diverges from the surrounding chrome.
  const mode = useThemeStore((s) => s.mode);

  const editor = useCreateBlockNote();

  // Seed once from the stored body markdown, then allow onChange to dispatch.
  // `readyRef` gates the change handler so the seed's own replaceBlocks (which
  // fires onChange) does NOT immediately re-dispatch the same content.
  const readyRef = useRef(false);
  const debounceRef = useRef<number | undefined>(undefined);
  const seedRef = useRef(markdown);
  seedRef.current = markdown;

  useEffect(() => {
    let cancelled = false;
    const seed = seedRef.current.trim();
    if (!seed) {
      readyRef.current = true;
      return;
    }
    void (async () => {
      try {
        const blocks = await editor.tryParseMarkdownToBlocks(seed);
        if (cancelled) return;
        if (blocks.length > 0) editor.replaceBlocks(editor.document, blocks);
      } catch (e) {
        // A parse failure just leaves the blank editor — the body markdown is
        // still safe in reducer state and reachable via the markdown editor.
        console.warn('[blog] block editor seed failed:', e);
      } finally {
        if (!cancelled) readyRef.current = true;
      }
    })();
    return () => {
      cancelled = true;
    };
    // Seed strictly once per mount — never re-seed on later `markdown` changes
    // (those are our own serialized output flowing back → would fight the caret).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  // Clean up any pending debounce on unmount.
  useEffect(
    () => () => {
      if (debounceRef.current !== undefined) window.clearTimeout(debounceRef.current);
    },
    [],
  );

  const handleChange = useCallback(() => {
    if (!readyRef.current) return;
    if (debounceRef.current !== undefined) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      void (async () => {
        try {
          const md = await editor.blocksToMarkdownLossy(editor.document);
          onBodyChange(md);
        } catch (e) {
          console.warn('[blog] block editor serialize failed:', e);
        }
      })();
    }, SERIALIZE_DEBOUNCE_MS);
  }, [editor, onBodyChange]);

  return (
    <Card data-testid="blog-block-editor">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle className="flex items-center gap-2 text-lg">
          {t('blog_writer.block_heading', { defaultValue: 'Write your post' })}
          <Badge variant="secondary" data-testid="blog-block-beta">
            {t('blog_writer.block_beta_badge', { defaultValue: 'Beta' })}
          </Badge>
        </CardTitle>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5"
            onClick={onSwitchToMarkdown}
            data-testid="blog-block-switch-markdown"
          >
            {t('blog_writer.block_switch_markdown', { defaultValue: 'Switch to Markdown' })}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5"
            onClick={onStartOver}
            data-testid="blog-block-start-over"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {t('blog_writer.custom_start_over', { defaultValue: 'Start over' })}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="blog-block-title">
            {t('blog_writer.custom_title_label', { defaultValue: 'Title' })}
          </Label>
          <Input
            id="blog-block-title"
            data-testid="blog-block-title"
            value={title}
            maxLength={BLOG_TOPIC_MAX}
            placeholder={t('blog_writer.custom_title_placeholder', { defaultValue: 'Your post title' })}
            onChange={(e) => onTitleChange(e.target.value)}
          />
        </div>

        <div className="space-y-2">
          <span className="text-sm font-medium">
            {t('blog_writer.block_body_label', { defaultValue: 'Content' })}
          </span>
          <p className="text-xs text-muted-foreground">
            {t('blog_writer.block_body_help', {
              defaultValue:
                'Type "/" for blocks (headings, lists, quotes, code). Your post is saved as Markdown.',
            })}
          </p>
          {/* The editor renders inside a bordered surface; BlockNoteView adds the
              `.bn-shadcn` class the index.css base layer styles. role/aria-label
              give the WYSIWYG region an accessible name. */}
          <div
            className="rounded-md border bg-background p-2"
            role="group"
            aria-label={t('blog_writer.block_editor_aria', { defaultValue: 'Post content block editor' })}
          >
            <BlockNoteView
              editor={editor}
              theme={mode}
              onChange={handleChange}
              data-testid="blog-block-view"
            />
          </div>
        </div>

        <div>
          <Button
            variant="outline"
            className="gap-2"
            onClick={onFindImages}
            disabled={imagesBusy}
            data-testid="blog-block-find-images"
          >
            {imagesBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
            )}
            {imagesBusy
              ? t('blog_writer.custom_finding_images', { defaultValue: 'Finding photos…' })
              : t('blog_writer.custom_find_images', { defaultValue: 'Find photos on Unsplash' })}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
