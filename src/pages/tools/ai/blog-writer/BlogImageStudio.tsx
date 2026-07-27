// BlogImageStudio — the image SOURCE picker for the writer + blank editors.
// One surface, three sources:
//   • Unsplash (free) — the existing auto-matched photo panel; this tab just
//     kicks the search (onFindImages) so the sibling BlogImagesPanel populates.
//   • AI-generated (Pro) — POST /api/blog/images/generate; pro-gated in the UI
//     (server re-checks + enforces the 8/day cap). Free users see it disabled
//     with an upgrade hint, never a dead button.
//   • Your image — upload (file picker + drag-and-drop, client-side type/size
//     pre-checks) or import-from-link (the Worker copies the image so the post
//     never breaks if the source disappears).
//
// AI/upload/import results become a "pending" preview with a nudged alt field;
// Include commits them into the shared customImages flow (source: ai|upload|
// external) that rides buildPatchBody + the {v:1} snapshot. Already-added images
// are listed with alt-edit / section / remove controls.

import { useCallback, useMemo, useRef, useState, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Check, ImagePlus, Link2, Loader2, RefreshCw, Sparkles, Trash2, Upload, X } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { usePlan } from '@/hooks/usePlan';
import { usePermissions } from '@/hooks/usePermissions';
import {
  BLOG_IMAGE_AI_PROMPT_MAX,
  BLOG_IMAGE_ALT_MAX,
  BLOG_IMAGE_UPLOAD_MIME,
  type BlogCustomImage,
  type BlogImageSource,
} from '@/lib/schemas/blog';
import { TruncateWithTooltip } from '@/components/blog/TruncateWithTooltip';
import { useBlogWriter } from './BlogWriterContext';
import {
  BlogApiError,
  BlogApiUnavailableError,
  generateBlogImage,
  importBlogImage,
  uploadBlogImage,
} from './blog-api';

type StudioTab = 'unsplash' | 'ai' | 'yours';
type PendingSource = Extract<BlogImageSource, 'ai' | 'upload' | 'external'>;

interface PendingImage {
  url: string;
  alt: string;
  source: PendingSource;
}

const COVER = '__cover__';

// Mirror the Worker's multipart author-upload cap (BLOG_AUTHOR_UPLOAD_MAX_BYTES
// on POST /api/blog/images) — deliberately stricter than the legacy 8MB path.
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

function newImageId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
}

interface SectionOption {
  id: string;
  heading: string;
}

interface BlogImageStudioProps {
  /** Kick the Unsplash auto-search (the BlogImagesPanel renders the results). */
  onFindImages?: () => void;
  /** True while the Unsplash search is in flight. */
  imagesBusy?: boolean;
}

export function BlogImageStudio({ onFindImages, imagesBusy = false }: BlogImageStudioProps) {
  const { t } = useTranslation('tools');
  const { state, dispatch } = useBlogWriter();
  const { planKey, isLoaded } = usePlan();
  const { isSuperAdmin } = usePermissions();
  const isProUnlocked = isSuperAdmin || (isLoaded && planKey !== 'free');
  const draftId = state.draftId;

  const [tab, setTab] = useState<StudioTab>('unsplash');
  // Drag-and-drop upload: a visual ring while a file hovers the upload zone; the
  // drop routes the first dropped File through the SAME handleFile path (with its
  // client-side type/size pre-checks) as the file picker. DnD only — no paste.
  const [dragActive, setDragActive] = useState(false);

  const sections: SectionOption[] = useMemo(
    () => (state.outline?.sections ?? []).map((s) => ({ id: s.id, heading: s.heading })),
    [state.outline],
  );

  // ── Shared "pending" preview (produced by AI/upload/import, committed by Include)
  const [pending, setPending] = useState<PendingImage | null>(null);
  const [pendingSection, setPendingSection] = useState<string>(COVER);
  const [busy, setBusy] = useState(false);

  const errorToast = useCallback(
    (e: unknown, fallbackCode: string) => {
      const code =
        e instanceof BlogApiError
          ? e.code
          : e instanceof BlogApiUnavailableError
            ? 'NOT_IMPLEMENTED'
            : fallbackCode;
      toast.error(t(`errors.${code}`, { defaultValue: t('errors.UNKNOWN', { defaultValue: 'Something went wrong.' }) }));
    },
    [t],
  );

  const resetPending = () => {
    setPending(null);
    setPendingSection(COVER);
  };

  const includePending = () => {
    if (!pending) return;
    const image: BlogCustomImage = {
      id: newImageId(),
      sectionId: pendingSection === COVER ? null : pendingSection,
      url: pending.url,
      thumbUrl: pending.url,
      alt: pending.alt.trim().slice(0, BLOG_IMAGE_ALT_MAX),
      color: null,
      source: pending.source,
    };
    dispatch({ type: 'ADD_CUSTOM_IMAGE', image });
    toast.success(t('blog_writer.image_added', { defaultValue: 'Image added to your post.' }));
    resetPending();
  };

  // ── AI generation ──────────────────────────────────────────────────────────
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiAspect, setAiAspect] = useState<'wide' | 'square'>('wide');

  const runGenerate = useCallback(async () => {
    if (!draftId || aiPrompt.trim().length === 0) return;
    setBusy(true);
    try {
      const res = await generateBlogImage({ draftId, prompt: aiPrompt.trim(), aspect: aiAspect });
      setPending({ url: res.url, alt: res.alt ?? aiPrompt.trim().slice(0, BLOG_IMAGE_ALT_MAX), source: 'ai' });
    } catch (e) {
      errorToast(e, 'AI_IMAGE_GENERATION_FAILED');
    } finally {
      setBusy(false);
    }
  }, [aiAspect, aiPrompt, draftId, errorToast]);

  // ── Upload ───────────────────────────────────────────────────────────────
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFile = useCallback(
    async (file: File) => {
      if (!draftId) return;
      // Client-side pre-checks BEFORE the network round-trip: type allowlist +
      // 4MB cap, mirroring the Worker's multipart contract. i18n'd toast on fail.
      if (!(BLOG_IMAGE_UPLOAD_MIME as readonly string[]).includes(file.type)) {
        toast.error(t('blog_writer.image_upload_bad_type', { defaultValue: "That file type isn't supported." }));
        return;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        toast.error(
          t('blog_writer.image_upload_too_large', {
            defaultValue: 'That image is over 4MB — please pick a smaller one.',
          }),
        );
        return;
      }
      setBusy(true);
      try {
        const res = await uploadBlogImage(file);
        // Uploaded images ride the SAME pending → Include → customImages flow as
        // AI/Unsplash/import, so they can be placed as the cover or a section image.
        setPending({ url: res.url, alt: res.alt ?? '', source: 'upload' });
        toast.success(t('blog_writer.image_upload_success', { defaultValue: 'Image uploaded.' }));
      } catch (e) {
        // Fail-soft: branch the toast by backend status/code, never crash the studio.
        if (e instanceof BlogApiError && (e.status === 413 || e.code === 'PAYLOAD_TOO_LARGE')) {
          toast.error(
            t('blog_writer.image_upload_too_large', {
              defaultValue: 'That image is over 4MB — please pick a smaller one.',
            }),
          );
        } else if (e instanceof BlogApiError && e.status === 401) {
          toast.error(t('errors.UNAUTHORIZED', { defaultValue: 'You need to sign in to do that.' }));
        } else {
          toast.error(
            t('blog_writer.image_upload_failed', {
              defaultValue: "Couldn't upload the image — please try again.",
            }),
          );
        }
      } finally {
        setBusy(false);
      }
    },
    [draftId, t],
  );

  const onDropFile = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setDragActive(false);
      const file = e.dataTransfer.files?.[0];
      if (file) void handleFile(file);
    },
    [handleFile],
  );

  // ── Import from link ───────────────────────────────────────────────────────
  const [importUrl, setImportUrl] = useState('');
  const runImport = useCallback(async () => {
    if (!draftId) return;
    const url = importUrl.trim();
    // Strengthened client gate (the backend still sniffs the actual bytes, so we
    // deliberately do NOT require an image extension): the value must parse as a
    // URL, be https, and point at a real dotted host. This rejects obvious
    // non-URLs early instead of round-tripping them to the importer.
    let validUrl = false;
    try {
      const parsed = new URL(url);
      validUrl = parsed.protocol === 'https:' && parsed.hostname.includes('.');
    } catch {
      validUrl = false;
    }
    if (!validUrl) {
      toast.error(t('errors.INVALID_URL', { defaultValue: 'Enter a valid https:// image URL.' }));
      return;
    }
    setBusy(true);
    try {
      const res = await importBlogImage(draftId, url);
      setPending({ url: res.url, alt: res.alt ?? '', source: 'external' });
      setImportUrl('');
    } catch (e) {
      errorToast(e, 'BLOG_IMAGE_IMPORT_FAILED');
    } finally {
      setBusy(false);
    }
  }, [draftId, errorToast, importUrl, t]);

  return (
    <Card data-testid="blog-image-studio" className="overflow-hidden">
      <div aria-hidden="true" className="h-1 w-full bg-gradient-to-r from-primary via-primary/40 to-transparent" />
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5 text-lg">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-inset ring-primary/20">
            <ImagePlus className="h-4 w-4" aria-hidden="true" />
          </span>
          {t('blog_writer.image_studio_heading', { defaultValue: 'Add images' })}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <Tabs value={tab} onValueChange={(v) => setTab(v as StudioTab)}>
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="unsplash" data-testid="blog-image-tab-unsplash">
              {t('blog_writer.image_source_unsplash', { defaultValue: 'Unsplash' })}
            </TabsTrigger>
            <TabsTrigger value="ai" data-testid="blog-image-tab-ai" className="gap-1">
              {t('blog_writer.image_source_ai', { defaultValue: 'AI' })}
              <Badge variant="secondary" className="hidden px-1 py-0 text-[10px] sm:inline-flex">
                {t('blog_writer.pro_badge', { defaultValue: 'Pro' })}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="yours" data-testid="blog-image-tab-yours">
              {t('blog_writer.image_source_yours', { defaultValue: 'Your image' })}
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {/* Unsplash — kick the free auto-search. */}
        {tab === 'unsplash' ? (
          <div className="space-y-3" data-testid="blog-image-unsplash">
            <p className="text-sm text-muted-foreground">
              {t('blog_writer.image_unsplash_hint', {
                defaultValue: 'Free Unsplash photos matched to your post — each embeds with its author credit below.',
              })}
            </p>
            {onFindImages ? (
              <Button variant="outline" size="sm" className="gap-2" onClick={onFindImages} disabled={imagesBusy} data-testid="blog-image-find">
                {imagesBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {t('blog_writer.image_find_photos', { defaultValue: 'Find matching photos' })}
              </Button>
            ) : null}
          </div>
        ) : null}

        {/* AI-generated (Pro). */}
        {tab === 'ai' ? (
          <div className="space-y-3" data-testid="blog-image-ai">
            {!isProUnlocked ? (
              <div className="rounded-lg border border-dashed bg-muted/30 p-4 text-sm" data-testid="blog-image-ai-locked">
                <p className="font-medium">{t('blog_writer.image_ai_locked_title', { defaultValue: 'AI images are a Pro feature' })}</p>
                <p className="mt-1 text-muted-foreground">
                  {t('blog_writer.image_ai_locked_hint', {
                    defaultValue: 'Upgrade to generate original images from a prompt — or use Unsplash and your own images for free.',
                  })}
                </p>
                <Button asChild variant="outline" size="sm" className="mt-3">
                  <a href="/pricing">{t('blog_writer.upgrade_cta', { defaultValue: 'See plans' })}</a>
                </Button>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="blog-ai-prompt">{t('blog_writer.image_ai_prompt_label', { defaultValue: 'Describe the image' })}</Label>
                  <Textarea
                    id="blog-ai-prompt"
                    data-testid="blog-ai-prompt"
                    rows={2}
                    maxLength={BLOG_IMAGE_AI_PROMPT_MAX}
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder={t('blog_writer.image_ai_prompt_placeholder', {
                      defaultValue: 'e.g. a minimal flat-lay of a laptop and coffee, soft morning light',
                    })}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="blog-ai-aspect" className="text-xs">{t('blog_writer.image_ai_aspect_label', { defaultValue: 'Aspect' })}</Label>
                    <Select value={aiAspect} onValueChange={(v) => setAiAspect(v as 'wide' | 'square')}>
                      <SelectTrigger id="blog-ai-aspect" className="w-40" data-testid="blog-ai-aspect">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="wide">{t('blog_writer.image_ai_aspect_wide', { defaultValue: 'Wide (16:9)' })}</SelectItem>
                        <SelectItem value="square">{t('blog_writer.image_ai_aspect_square', { defaultValue: 'Square (1:1)' })}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <Button
                    className="mt-auto gap-2"
                    onClick={() => void runGenerate()}
                    disabled={busy || aiPrompt.trim().length === 0}
                    data-testid="blog-ai-generate"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    {t('blog_writer.image_ai_generate', { defaultValue: 'Generate' })}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('blog_writer.image_ai_limit_note', { defaultValue: 'AI images are limited to 8 per day.' })}
                </p>
              </>
            )}
          </div>
        ) : null}

        {/* Your image — upload + import-from-link. */}
        {tab === 'yours' ? (
          <div className="space-y-4" data-testid="blog-image-yours">
            {/* Upload your own image — drop zone + file picker + client-side
                pre-checks. The Button is the keyboard-reachable trigger; the
                sr-only input is labelled by the same copy so assistive tech
                announces it. Dragging a file over the zone rings it and drops
                route through the SAME handleFile path. */}
            <div
              className={cn(
                'space-y-2 rounded-xl border border-dashed p-4 transition-colors',
                dragActive ? 'border-primary bg-primary/5 ring-2 ring-primary/40' : 'border-border',
              )}
              onDragEnter={(e) => {
                e.preventDefault();
                if (!busy) setDragActive(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (!busy) setDragActive(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                setDragActive(false);
              }}
              onDrop={onDropFile}
              data-testid="blog-image-dropzone"
            >
              <Button
                type="button"
                variant="outline"
                className="gap-2"
                onClick={() => fileInputRef.current?.click()}
                disabled={busy}
                data-testid="blog-image-upload-btn"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="h-4 w-4" aria-hidden="true" />
                )}
                {t('blog_writer.image_upload_cta', { defaultValue: 'Upload image' })}
              </Button>
              <p className="text-xs text-muted-foreground">
                {t('blog_writer.image_upload_dnd_hint', {
                  defaultValue: 'Drag an image here, or use the button. JPEG, PNG, WebP or GIF — up to 4MB.',
                })}
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="sr-only"
                aria-label={t('blog_writer.image_upload_cta', { defaultValue: 'Upload image' })}
                data-testid="blog-image-file"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFile(file);
                  e.target.value = ''; // allow re-selecting the same file
                }}
              />
            </div>

            {/* Import from link. */}
            <div className="space-y-1.5">
              <Label htmlFor="blog-image-import">{t('blog_writer.image_import_label', { defaultValue: 'Or import from a link' })}</Label>
              <div className="flex gap-2">
                <Input
                  id="blog-image-import"
                  data-testid="blog-image-import-url"
                  type="url"
                  inputMode="url"
                  value={importUrl}
                  onChange={(e) => setImportUrl(e.target.value)}
                  placeholder="https://example.com/photo.jpg"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void runImport();
                    }
                  }}
                />
                <Button
                  variant="outline"
                  className="shrink-0 gap-2"
                  onClick={() => void runImport()}
                  disabled={busy || importUrl.trim().length === 0}
                  data-testid="blog-image-import-run"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
                  {t('blog_writer.image_import_run', { defaultValue: 'Import' })}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                {t('blog_writer.image_import_hint', {
                  defaultValue: 'The image is copied to Fyxel, so your post never breaks if the original disappears.',
                })}
              </p>
            </div>
          </div>
        ) : null}

        {/* Pending preview — alt + section, then Include / Regenerate / Discard. */}
        {pending ? (
          <div className="space-y-3 rounded-xl border bg-card p-4" data-testid="blog-image-pending">
            <div className="flex items-start gap-3">
              <img
                src={pending.url}
                alt={pending.alt || t('blog_writer.image_pending_alt', { defaultValue: 'Preview of the image to include' })}
                className="h-24 w-32 shrink-0 rounded-lg border object-cover"
              />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="space-y-1">
                  <Label htmlFor="blog-image-alt" className="text-xs">
                    {t('blog_writer.image_alt_label', { defaultValue: 'Alt text (recommended for accessibility & SEO)' })}
                  </Label>
                  <Input
                    id="blog-image-alt"
                    data-testid="blog-image-alt"
                    value={pending.alt}
                    maxLength={BLOG_IMAGE_ALT_MAX}
                    placeholder={t('blog_writer.image_alt_placeholder', { defaultValue: 'Describe the image in a few words' })}
                    onChange={(e) => setPending((p) => (p ? { ...p, alt: e.target.value } : p))}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="blog-image-section" className="text-xs">
                    {t('blog_writer.image_section_label', { defaultValue: 'Place at' })}
                  </Label>
                  <Select value={pendingSection} onValueChange={setPendingSection}>
                    <SelectTrigger id="blog-image-section" className="w-full" data-testid="blog-image-section">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={COVER}>{t('blog_writer.image_place_cover', { defaultValue: 'Cover (top of post)' })}</SelectItem>
                      {sections.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.heading || s.id}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" className="gap-1.5" onClick={includePending} data-testid="blog-image-include">
                <Check className="h-4 w-4" />
                {t('blog_writer.image_include_btn', { defaultValue: 'Include' })}
              </Button>
              {pending.source === 'ai' ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => void runGenerate()}
                  disabled={busy}
                  data-testid="blog-image-regenerate"
                >
                  <RefreshCw className="h-4 w-4" />
                  {t('blog_writer.image_regenerate', { defaultValue: 'Regenerate' })}
                </Button>
              ) : null}
              <Button variant="ghost" size="sm" className="gap-1.5" onClick={resetPending} data-testid="blog-image-discard">
                <X className="h-4 w-4" />
                {t('blog_writer.image_discard', { defaultValue: 'Discard' })}
              </Button>
            </div>
            {pending.source === 'ai' ? (
              <p className="text-xs text-muted-foreground">
                {t('blog_writer.image_regenerate_warn', { defaultValue: 'Regenerating counts against your daily AI image limit.' })}
              </p>
            ) : null}
          </div>
        ) : null}

        {/* Already-added custom images. */}
        {state.customImages.length > 0 ? (
          <ul className="space-y-2" data-testid="blog-custom-images">
            {state.customImages.map((img) => {
              const sectionHeading =
                img.sectionId === null
                  ? t('blog_writer.image_place_cover', { defaultValue: 'Cover (top of post)' })
                  : (sections.find((s) => s.id === img.sectionId)?.heading ?? img.sectionId);
              return (
                <li
                  key={img.id}
                  className="flex items-center gap-3 rounded-lg border bg-card p-3"
                  data-testid={`blog-custom-image-${img.id}`}
                >
                  <img src={img.thumbUrl} alt={img.alt} className="h-12 w-16 shrink-0 rounded object-cover" />
                  <div className="min-w-0 flex-1">
                    <TruncateWithTooltip as="p" className="text-sm font-medium" text={img.alt || t('blog_writer.image_no_alt', { defaultValue: 'No alt text' })} />
                    <div className="mt-0.5 flex items-center gap-2">
                      <Badge variant="outline" className="px-1.5 py-0 text-[10px] uppercase">
                        {img.source === 'ai'
                          ? t('blog_writer.image_badge_ai', { defaultValue: 'AI' })
                          : img.source === 'upload'
                            ? t('blog_writer.image_badge_upload', { defaultValue: 'Upload' })
                            : t('blog_writer.image_badge_external', { defaultValue: 'Imported' })}
                      </Badge>
                      <TruncateWithTooltip as="span" className="min-w-0 text-xs text-muted-foreground" text={sectionHeading} />
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 shrink-0 p-0 text-destructive hover:text-destructive"
                    onClick={() => dispatch({ type: 'REMOVE_CUSTOM_IMAGE', id: img.id })}
                    aria-label={t('blog_writer.image_remove', { defaultValue: 'Remove image' })}
                    data-testid={`blog-custom-image-remove-${img.id}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : null}

        {draftId === null ? (
          <p className="text-xs text-muted-foreground" data-testid="blog-image-studio-unbound">
            {t('blog_writer.image_studio_unbound', { defaultValue: 'Start writing to attach images to your draft.' })}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
