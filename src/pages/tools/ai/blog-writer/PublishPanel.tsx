// PublishPanel — publish the bound server draft to a public /blog/:slug URL
// (Track C §4). Rendered on the draft/audit steps ONLY when persistence has
// bound a draftId (no backend → no panel, the tool degrades to pre-Track-B
// behavior).
//
//   • Slug input auto-derives from the post title (slugifyBlogTitle — same
//     lowercase/diacritics/collapse-dash rules as text.text_to_slug) until
//     the user edits it; a live validity hint mirrors BLOG_SLUG_REGEX.
//   • Visibility: public | unlisted (PATCHed just before publishing).
//   • Publish → POST /:id/publish {slug}. A 409 BLOG_SLUG_TAKEN (and a 4xx
//     BLOG_INVALID_SLUG) render INLINE under the slug field via the errors
//     namespace; other failures show a generic retry alert.
//   • Success → banner with the public URL: Copy, View live (new tab),
//     Unpublish.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
import { Check, Copy, ExternalLink, Globe, Loader2 } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { isValidBlogSlug, slugifyBlogTitle, BLOG_SLUG_MAX, type BlogTag } from '@/lib/schemas/blog';
import type { BlogPublishedInfo } from './BlogWriterContext';
import { BlogApiError, patchBlogPost, publishBlogPost, unpublishBlogPost } from './blog-api';
import { TagsInput } from './TagsInput';

/** Error codes rendered inline under the slug input (not as a page alert). */
const SLUG_ERROR_CODES = new Set(['BLOG_SLUG_TAKEN', 'BLOG_INVALID_SLUG']);

export type BlogVisibility = 'public' | 'unlisted' | 'teaser' | 'members' | 'private';

/**
 * The five publish modes, each with a one-line explanation of the READER
 * experience (teaser/members/private copy is honest about the paywall/gate).
 * Labels + hints resolve via t('blog_writer.<key>').
 */
const VISIBILITY_MODES: {
  value: BlogVisibility;
  labelKey: string;
  defaultLabel: string;
  hintKey: string;
  defaultHint: string;
}[] = [
  {
    value: 'public',
    labelKey: 'blog_writer.visibility_public',
    defaultLabel: 'Public',
    hintKey: 'blog_writer.visibility_public_hint',
    defaultHint: 'Anyone can find and read this — it appears on the blog index and in search.',
  },
  {
    value: 'unlisted',
    labelKey: 'blog_writer.visibility_unlisted',
    defaultLabel: 'Unlisted',
    hintKey: 'blog_writer.visibility_unlisted_hint',
    defaultHint: 'Only people with the link can read it — hidden from the blog index and search.',
  },
  {
    value: 'teaser',
    labelKey: 'blog_writer.visibility_teaser',
    defaultLabel: 'Teaser',
    hintKey: 'blog_writer.visibility_teaser_hint',
    defaultHint: 'Everyone sees the intro, then hits a sign-up prompt to read the rest.',
  },
  {
    value: 'members',
    labelKey: 'blog_writer.visibility_members',
    defaultLabel: 'Members only',
    hintKey: 'blog_writer.visibility_members_hint',
    defaultHint: 'Only signed-in members can read the full post; visitors see a sign-in prompt.',
  },
  {
    value: 'private',
    labelKey: 'blog_writer.visibility_private',
    defaultLabel: 'Private',
    hintKey: 'blog_writer.visibility_private_hint',
    defaultHint: 'Only you can read this — nobody else can open the link.',
  },
];

export interface PublishPanelProps {
  draftId: string;
  /** Current post title — the slug auto-derives from it until user-edited. */
  title: string;
  published: BlogPublishedInfo | null;
  onPublished: (info: BlogPublishedInfo) => void;
  onUnpublished: () => void;
  /** Tag chips (P2). When omitted, the tags field is not rendered. */
  tags?: BlogTag[];
  onTagsChange?: (tags: BlogTag[]) => void;
}

export function PublishPanel({
  draftId,
  title,
  published,
  onPublished,
  onUnpublished,
  tags,
  onTagsChange,
}: PublishPanelProps) {
  const { t } = useTranslation('tools');
  const { t: tErrors } = useTranslation('errors');
  // null = untouched → auto-derive from the title on every render.
  const [slugOverride, setSlugOverride] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<BlogVisibility>('public');
  const [slugErrorCode, setSlugErrorCode] = useState<string | null>(null);
  const [generalError, setGeneralError] = useState(false);
  const [copied, setCopied] = useState(false);

  const slug = slugOverride ?? slugifyBlogTitle(title);
  const slugValid = isValidBlogSlug(slug);

  const publishMutation = useMutation({
    mutationFn: async () => {
      // Visibility rides on PATCH (the publish endpoint only takes the slug).
      await patchBlogPost(draftId, { visibility });
      return publishBlogPost(draftId, slug);
    },
    onSuccess: (projection) => {
      setSlugErrorCode(null);
      setGeneralError(false);
      const finalSlug = projection?.slug ?? slug;
      const publicUrl =
        projection?.publicUrl ??
        (typeof window !== 'undefined'
          ? `${window.location.origin}/blog/${finalSlug}`
          : `/blog/${finalSlug}`);
      onPublished({ slug: finalSlug, publicUrl });
    },
    onError: (e) => {
      if (e instanceof BlogApiError && SLUG_ERROR_CODES.has(e.code)) {
        setSlugErrorCode(e.code);
        setGeneralError(false);
        return;
      }
      setSlugErrorCode(null);
      setGeneralError(true);
    },
  });

  const unpublishMutation = useMutation({
    mutationFn: () => unpublishBlogPost(draftId),
    onSuccess: () => {
      setGeneralError(false);
      onUnpublished();
    },
    onError: () => setGeneralError(true),
  });

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard denied — non-fatal; the URL is visible in the banner.
    }
  };

  if (published) {
    return (
      <Card className="border-primary/40 bg-primary/5" data-testid="blog-published-banner">
        <CardContent className="space-y-3 py-4">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-primary" aria-hidden="true" />
            <p className="text-sm font-semibold">
              {t('blog_writer.published_title', { defaultValue: 'Your post is live' })}
            </p>
          </div>
          <p className="break-all font-mono text-xs text-muted-foreground" data-testid="blog-published-url">
            {published.publicUrl}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => void copyUrl(published.publicUrl)}
              data-testid="blog-published-copy"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied
                ? t('blog_writer.copied_url', { defaultValue: 'Copied' })
                : t('blog_writer.copy_url', { defaultValue: 'Copy link' })}
            </Button>
            <Button asChild variant="outline" size="sm" className="gap-1.5">
              <a href={published.publicUrl} target="_blank" rel="noopener noreferrer" data-testid="blog-view-live">
                <ExternalLink className="h-3.5 w-3.5" />
                {t('blog_writer.view_live', { defaultValue: 'View live' })}
              </a>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="gap-1.5"
              onClick={() => unpublishMutation.mutate()}
              disabled={unpublishMutation.isPending}
              data-testid="blog-unpublish"
            >
              {unpublishMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              {unpublishMutation.isPending
                ? t('blog_writer.unpublishing', { defaultValue: 'Unpublishing…' })
                : t('blog_writer.unpublish', { defaultValue: 'Unpublish' })}
            </Button>
          </div>
          {generalError ? (
            <p className="text-xs font-medium text-destructive" role="alert" data-testid="blog-unpublish-error">
              {t('blog_writer.unpublish_failed', { defaultValue: 'Could not unpublish. Please try again.' })}
            </p>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card data-testid="blog-publish-panel" className="overflow-hidden">
      <div aria-hidden="true" className="h-1 w-full bg-gradient-to-r from-primary via-primary/40 to-transparent" />
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5 text-lg">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-inset ring-primary/20">
            <Globe className="h-4 w-4" aria-hidden="true" />
          </span>
          {t('blog_writer.publish_heading', { defaultValue: 'Publish' })}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          {t('blog_writer.publish_description', {
            defaultValue: 'Put this post on a public Fyxel URL — you can unpublish at any time.',
          })}
        </p>

        <div className="grid gap-4 sm:grid-cols-[1fr_11rem]">
          <div className="space-y-2">
            <Label htmlFor="blog-publish-slug">
              {t('blog_writer.slug_label', { defaultValue: 'URL slug' })}
            </Label>
            <Input
              id="blog-publish-slug"
              data-testid="blog-publish-slug"
              value={slug}
              maxLength={BLOG_SLUG_MAX}
              onChange={(e) => {
                setSlugOverride(e.target.value.toLowerCase());
                setSlugErrorCode(null);
              }}
            />
            <p className="break-all text-xs text-muted-foreground">/blog/{slug}</p>
            {slug !== '' && !slugValid ? (
              <p className="text-xs font-medium text-destructive" role="alert" data-testid="blog-slug-invalid">
                {t('blog_writer.slug_invalid', {
                  defaultValue: 'Use lowercase letters and numbers, joined by single dashes.',
                })}
              </p>
            ) : null}
            {slugErrorCode !== null ? (
              <p className="text-xs font-medium text-destructive" role="alert" data-testid="blog-slug-error">
                {tErrors(slugErrorCode, { defaultValue: slugErrorCode })}
              </p>
            ) : null}
          </div>
          <div className="space-y-2">
            <Label htmlFor="blog-publish-visibility">
              {t('blog_writer.visibility_label', { defaultValue: 'Visibility' })}
            </Label>
            <Select value={visibility} onValueChange={(v) => setVisibility(v as BlogVisibility)}>
              <SelectTrigger id="blog-publish-visibility" data-testid="blog-publish-visibility">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {VISIBILITY_MODES.map((m) => (
                  <SelectItem key={m.value} value={m.value}>
                    {t(m.labelKey, { defaultValue: m.defaultLabel })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* One-line explanation of the reader experience for the chosen mode. */}
        {(() => {
          const mode = VISIBILITY_MODES.find((m) => m.value === visibility);
          if (!mode) return null;
          return (
            <p className="text-xs text-muted-foreground" data-testid="blog-publish-visibility-hint">
              {t(mode.hintKey, { defaultValue: mode.defaultHint })}
            </p>
          );
        })()}

        {/* Tags (P2) — chip create/select, validated + capped before publish. */}
        {onTagsChange ? <TagsInput value={tags ?? []} onChange={onTagsChange} /> : null}

        {generalError ? (
          <Alert variant="destructive" data-testid="blog-publish-error">
            <AlertTitle>
              {t('blog_writer.publish_failed', { defaultValue: 'Publishing failed. Please try again.' })}
            </AlertTitle>
            <AlertDescription />
          </Alert>
        ) : null}

        <Button
          className="gap-2"
          onClick={() => publishMutation.mutate()}
          disabled={!slugValid || publishMutation.isPending}
          data-testid="blog-publish-run"
        >
          {publishMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Globe className="h-4 w-4" />}
          {publishMutation.isPending
            ? t('blog_writer.publishing', { defaultValue: 'Publishing…' })
            : t('blog_writer.publish_action', { defaultValue: 'Publish' })}
        </Button>
      </CardContent>
    </Card>
  );
}
