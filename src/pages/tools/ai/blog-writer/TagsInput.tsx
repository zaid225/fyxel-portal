// TagsInput (P2-B) — chip-style tag create/select for the publish flow.
//
//   • Type a label + Enter/comma/blur → slugified into the frozen tag charset
//     (^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])$) and added as a chip.
//   • Backspace on an empty input removes the last chip; each chip has an X.
//   • A live slug preview + inline validity hint mirror the regex; duplicates
//     are ignored; the input disables at the 8-tag cap.
//   • Existing tags are suggested from GET /api/blog/public/tags (feature-
//     detected — a missing backend just hides suggestions; creation still works).
//
// Controlled: owns no tag state — `value` + `onChange` come from the caller
// (the blog writer wires them to BlogWriterContext.tags / SET_TAGS).

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { TruncateWithTooltip } from '@/components/blog/TruncateWithTooltip';
import {
  BLOG_TAGS_MAX,
  isValidTagSlug,
  slugifyTag,
  type BlogTag,
} from '@/lib/schemas/blog';
import { listBlogTags } from './blog-api';

export interface TagsInputProps {
  value: BlogTag[];
  onChange: (tags: BlogTag[]) => void;
}

export function TagsInput({ value, onChange }: TagsInputProps) {
  const { t } = useTranslation('tools');
  const [draft, setDraft] = useState('');

  const atMax = value.length >= BLOG_TAGS_MAX;
  const previewSlug = slugifyTag(draft);
  // A non-empty draft that can't become a valid slug is surfaced as invalid.
  const draftInvalid = draft.trim().length > 0 && !isValidTagSlug(previewSlug);
  const hasSlug = (slug: string) => value.some((tg) => tg.slug === slug);

  // Suggestions — feature-detected; failure = empty (creation still works).
  const suggestQuery = useQuery({
    queryKey: ['blog', 'tags', 'directory'],
    queryFn: () => listBlogTags(60),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
  const suggestions = useMemo(() => {
    const all = suggestQuery.data ?? [];
    const q = previewSlug;
    return all
      .filter((tg) => !hasSlug(tg.slug) && (q === '' || tg.slug.includes(q) || tg.name.toLowerCase().includes(draft.trim().toLowerCase())))
      .slice(0, 8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestQuery.data, previewSlug, draft, value]);

  const addTag = (raw: string) => {
    const name = raw.trim();
    if (name.length === 0) return;
    const slug = slugifyTag(name);
    if (!isValidTagSlug(slug) || hasSlug(slug) || atMax) return;
    onChange([...value, { slug, name }]);
    setDraft('');
  };

  const addExisting = (tag: BlogTag) => {
    if (hasSlug(tag.slug) || atMax) return;
    onChange([...value, tag]);
    setDraft('');
  };

  const removeAt = (idx: number) => onChange(value.filter((_, i) => i !== idx));

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(draft);
    } else if (e.key === 'Backspace' && draft === '' && value.length > 0) {
      e.preventDefault();
      removeAt(value.length - 1);
    }
  };

  return (
    <div className="space-y-2" data-testid="blog-tags-input">
      <Label htmlFor="blog-tags-field">{t('blog_writer.tags_label', { defaultValue: 'Tags' })}</Label>

      {/* Chips + input in one bordered well */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-input bg-background p-1.5 focus-within:ring-2 focus-within:ring-ring">
        {value.map((tag, idx) => (
          <Badge key={tag.slug} variant="secondary" className="max-w-[12rem] gap-1 pr-1" data-testid={`blog-tag-chip-${tag.slug}`}>
            <TruncateWithTooltip as="span" className="min-w-0" text={tag.name} />
            <button
              type="button"
              onClick={() => removeAt(idx)}
              className="rounded-sm opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              aria-label={t('blog_writer.tags_remove', { name: tag.name, defaultValue: 'Remove {name}' })}
              data-testid={`blog-tag-remove-${tag.slug}`}
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </Badge>
        ))}
        <input
          id="blog-tags-field"
          data-testid="blog-tags-field"
          value={draft}
          disabled={atMax}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => addTag(draft)}
          placeholder={
            atMax
              ? t('blog_writer.tags_max_reached', { max: BLOG_TAGS_MAX, defaultValue: 'Maximum {max} tags' })
              : value.length === 0
                ? t('blog_writer.tags_placeholder', { defaultValue: 'Add a tag and press Enter' })
                : t('blog_writer.tags_placeholder_more', { defaultValue: 'Add another…' })
          }
          className="min-w-[8rem] flex-1 bg-transparent px-1 py-0.5 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
        />
      </div>

      {/* Slug preview / validity hint */}
      {draft.trim().length > 0 ? (
        draftInvalid ? (
          <p className="text-xs font-medium text-destructive" role="alert" data-testid="blog-tags-invalid">
            {t('blog_writer.tags_invalid', {
              defaultValue: 'Tags are 2–40 lowercase letters, numbers, and dashes.',
            })}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground" data-testid="blog-tags-preview">
            {t('blog_writer.tags_preview', { slug: previewSlug, defaultValue: 'Adds #{slug}' })}
          </p>
        )
      ) : (
        <p className="text-xs text-muted-foreground">
          {t('blog_writer.tags_help', {
            count: value.length,
            max: BLOG_TAGS_MAX,
            defaultValue: '{count} of {max} tags — help readers and search engines find this post.',
          })}
        </p>
      )}

      {/* Existing-tag suggestions (feature-detected) */}
      {!atMax && suggestions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5" data-testid="blog-tags-suggestions">
          <span className="text-xs text-muted-foreground">
            {t('blog_writer.tags_suggestions', { defaultValue: 'Suggestions:' })}
          </span>
          {suggestions.map((tag) => (
            <Button
              key={tag.slug}
              type="button"
              variant="outline"
              size="sm"
              className="h-6 px-2 text-xs"
              onClick={() => addExisting(tag)}
              data-testid={`blog-tag-suggestion-${tag.slug}`}
            >
              {tag.name}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
