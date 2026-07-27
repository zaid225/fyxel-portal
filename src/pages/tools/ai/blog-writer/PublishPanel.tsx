// PublishPanel — publish (now or scheduled) the bound server draft to a public
// /blog/:slug URL (Track C §4 + scheduling). Rendered on the draft/audit steps
// ONLY when persistence has bound a draftId (no backend → no panel, the tool
// degrades to pre-Track-B behavior).
//
// Three exclusive states:
//   • Unpublished — slug + visibility + tags + a monthly-quota meter, then two
//     actions: "Publish now" and "Schedule" (a datetime-local picker, min
//     now+10min, the reader's timezone shown, a "Will publish …" confirmation).
//   • Scheduled — a prominent "Scheduled for …" banner + Unschedule + Publish
//     now.
//   • Live — a "Live" banner whose PRIMARY action is "Save & republish"
//     (idempotent: same slug + published_at, consumes NO quota — so editing a
//     published post never forces an unpublish/draft dance). Copy + View live +
//     Unpublish stay as secondary actions.
//
// A 409 BLOG_SLUG_TAKEN / a 4xx BLOG_INVALID_SLUG render INLINE under the slug
// field; other failures show a generic retry alert. The Worker is being built
// in parallel — missing endpoints degrade via BlogApiUnavailableError, never an
// error at the user.

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calendar as CalendarIcon,
  CalendarClock,
  Check,
  Coins,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  Send,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { isValidBlogSlug, slugifyBlogTitle, BLOG_SLUG_MAX, type BlogTag } from '@/lib/schemas/blog';
import type { BlogPublishedInfo, BlogScheduledInfo } from './BlogWriterContext';
import {
  BlogApiError,
  getBlogMonthlyQuota,
  getBlogPost,
  patchBlogPost,
  publishBlogPost,
  restoreBlogPost,
  scheduleBlogPost,
  unpublishBlogPost,
  unscheduleBlogPost,
} from './blog-api';
import { TagsInput } from './TagsInput';

/** Error codes rendered inline under the slug input (not as a page alert). */
const SLUG_ERROR_CODES = new Set(['BLOG_SLUG_TAKEN', 'BLOG_INVALID_SLUG']);

/** The Worker rejects a schedule sooner than +5min; we require +10min of headroom. */
const MIN_SCHEDULE_LEAD_MS = 10 * 60 * 1000;

export type BlogVisibility = 'public' | 'unlisted' | 'teaser' | 'members' | 'private';

/**
 * The five publish modes, each with a one-line explanation of the READER
 * experience (teaser/members/private copy is honest about the paywall/gate).
 * Labels + hints resolve via t('blog_writer.<key>').
 */
const VISIBILITY_MODES: {
  value: BlogVisibility;
  icon: LucideIcon;
  labelKey: string;
  defaultLabel: string;
  hintKey: string;
  defaultHint: string;
}[] = [
  {
    value: 'public',
    icon: Globe,
    labelKey: 'blog_writer.visibility_public',
    defaultLabel: 'Public',
    hintKey: 'blog_writer.visibility_public_hint',
    defaultHint: 'Anyone can find and read this — it appears on the blog index and in search.',
  },
  {
    value: 'unlisted',
    icon: Link2,
    labelKey: 'blog_writer.visibility_unlisted',
    defaultLabel: 'Unlisted',
    hintKey: 'blog_writer.visibility_unlisted_hint',
    defaultHint: 'Only people with the link can read it — hidden from the blog index and search.',
  },
  {
    value: 'members',
    icon: Users,
    labelKey: 'blog_writer.visibility_members',
    defaultLabel: 'Members only',
    hintKey: 'blog_writer.visibility_members_hint',
    defaultHint: 'Only signed-in members can read the full post; visitors see a sign-in prompt.',
  },
  {
    value: 'teaser',
    icon: Eye,
    labelKey: 'blog_writer.visibility_teaser',
    defaultLabel: 'Teaser',
    hintKey: 'blog_writer.visibility_teaser_hint',
    defaultHint: 'Everyone sees the intro, then hits a sign-up prompt to read the rest.',
  },
  {
    value: 'private',
    icon: Lock,
    labelKey: 'blog_writer.visibility_private',
    defaultLabel: 'Private',
    hintKey: 'blog_writer.visibility_private_hint',
    defaultHint: 'Only you can read this — nobody else can open the link.',
  },
];

/** A `datetime-local` value string (`YYYY-MM-DDTHH:mm`) in LOCAL wall-clock time. */
export function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

const LOCAL_INPUT_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** Split a local `YYYY-MM-DDTHH:mm` string into its day (local midnight) + `HH:mm`. */
function splitLocalInput(value: string): { day: Date | null; time: string } {
  const m = LOCAL_INPUT_RE.exec(value);
  if (!m) return { day: null, time: '' };
  const [, y, mo, d, hh, mm] = m;
  return { day: new Date(Number(y), Number(mo) - 1, Number(d)), time: `${hh}:${mm}` };
}

/** Recompose a local `YYYY-MM-DDTHH:mm` string from a day + `HH:mm` (round-trip safe). */
function composeLocalInput(day: Date, time: string): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const [hh = '00', mm = '00'] = (time || '00:00').split(':');
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}T${hh}:${mm}`;
}

/** Local midnight of the given day (used as the schedule-picker's "no past days" floor). */
function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export interface PublishPanelProps {
  draftId: string;
  /** Current post title — the slug auto-derives from it until user-edited. */
  title: string;
  published: BlogPublishedInfo | null;
  /** Non-null when the draft is queued to publish later. */
  scheduled: BlogScheduledInfo | null;
  onPublished: (info: BlogPublishedInfo) => void;
  onUnpublished: () => void;
  onScheduled: (info: BlogScheduledInfo) => void;
  onUnscheduled: () => void;
  /** Tag chips (P2). When omitted, the tags field is not rendered. */
  tags?: BlogTag[];
  onTagsChange?: (tags: BlogTag[]) => void;
  /**
   * True while autosave has NOT yet flushed the latest edits to the server.
   * Publishing/republishing bakes the last-SAVED server copy, so every
   * content-baking action (Publish now, Schedule, Save & republish) is blocked
   * until this clears — otherwise a fast click would push STALE content.
   */
  saving?: boolean;
}

export function PublishPanel({
  draftId,
  title,
  published,
  scheduled,
  onPublished,
  onUnpublished,
  onScheduled,
  onUnscheduled,
  tags,
  onTagsChange,
  saving = false,
}: PublishPanelProps) {
  const { t, i18n } = useTranslation('tools');
  const { t: tErrors } = useTranslation('errors');
  const queryClient = useQueryClient();
  // null = untouched → auto-derive from the title on every render.
  const [slugOverride, setSlugOverride] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<BlogVisibility>('public');
  const [slugErrorCode, setSlugErrorCode] = useState<string | null>(null);
  const [generalError, setGeneralError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [timing, setTiming] = useState<'now' | 'schedule'>('now');
  const [scheduleValue, setScheduleValue] = useState(() =>
    toLocalInputValue(new Date(Date.now() + 60 * 60 * 1000)),
  );
  // Set on a live-post "Save & republish" so we can show "Updated {time}".
  const [republishedAt, setRepublishedAt] = useState<number | null>(null);
  // Credits-overflow confirm dialog (opens when publishing/scheduling over quota).
  const [confirmOpen, setConfirmOpen] = useState(false);

  const slug = slugOverride ?? slugifyBlogTitle(title);
  const slugValid = isValidBlogSlug(slug);

  // Schedule picker: the canonical value stays the local `YYYY-MM-DDTHH:mm`
  // string (so the toISOString round-trip is unchanged) — the calendar + time
  // input just decompose/recompose it. Past days are disabled at local midnight.
  const { day: scheduleDay, time: scheduleTime } = splitLocalInput(scheduleValue);
  const [calMonth, setCalMonth] = useState<Date>(() => scheduleDay ?? new Date());
  const todayFloor = useMemo(() => startOfDay(new Date()), []);
  const setScheduleDay = (day: Date | undefined) => {
    if (!day) return;
    setCalMonth(day);
    setScheduleValue(composeLocalInput(day, scheduleTime || '09:00'));
  };
  const setScheduleTime = (time: string) => {
    if (!time) return;
    setScheduleValue(composeLocalInput(scheduleDay ?? todayFloor, time));
  };
  const applySchedulePreset = (offsetDays: number) => {
    const base = startOfDay(new Date());
    base.setDate(base.getDate() + offsetDays);
    setCalMonth(base);
    // Keep the chosen time-of-day; default to a sensible mid-morning slot.
    setScheduleValue(composeLocalInput(base, scheduleTime || '09:00'));
  };

  const timeZone = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      return '';
    }
  }, []);

  const scheduleDate = useMemo(() => {
    if (!scheduleValue) return null;
    const d = new Date(scheduleValue);
    return Number.isNaN(d.getTime()) ? null : d;
  }, [scheduleValue]);
  const scheduleValid =
    scheduleDate !== null && scheduleDate.getTime() >= Date.now() + MIN_SCHEDULE_LEAD_MS - 1000;

  // Monthly publish usage (own-list counts.monthly) — self-hides when the
  // backend doesn't report it. Only relevant while unpublished/unscheduled.
  const quotaQuery = useQuery({
    queryKey: ['blog', 'posts', 'monthly-quota'],
    enabled: published === null && scheduled === null,
    retry: false,
    staleTime: 30_000,
    queryFn: async () => {
      try {
        return await getBlogMonthlyQuota();
      } catch {
        // Missing endpoint / transient failure → hide the meter, never error.
        return null;
      }
    },
  });
  const quota = quotaQuery.data ?? null;
  const showQuota = quota !== null && quota.limit !== null;
  const overLimit = showQuota && quota!.limit !== null && quota!.used >= quota!.limit;
  // Credits-overflow: once over limit, one more post costs `overflowCost` credits
  // (charged against `creditBalance`). Both default 0 on backends that don't
  // report them → no overflow offered (the primary action stays hard-blocked).
  const overflowCost = quota?.overflowCost ?? 0;
  const creditBalance = quota?.creditBalance ?? 0;
  const overflowAvailable = overLimit && overflowCost > 0;
  const canAffordOverflow = creditBalance >= overflowCost;

  const branchError = (e: unknown) => {
    if (e instanceof BlogApiError && SLUG_ERROR_CODES.has(e.code)) {
      setSlugErrorCode(e.code);
      setGeneralError(false);
      return;
    }
    setSlugErrorCode(null);
    setGeneralError(true);
  };

  // Live-post visibility (site-audit batch): the published state previously had
  // NO way to change Public/Private — the selector only existed pre-publish
  // (user-reported "visibility options completely missing"). The server value
  // seeds the select; changes PATCH immediately (the Worker accepts the full
  // union on live posts). Fail-soft: a failed load just hides the control.
  const liveVisQuery = useQuery({
    queryKey: ['blog', 'post-visibility', draftId],
    enabled: published !== null && !!draftId,
    retry: false,
    staleTime: 30_000,
    queryFn: async () => {
      try {
        const { projection } = await getBlogPost(draftId!);
        const v = projection?.visibility;
        return v && VISIBILITY_MODES.some((o) => o.value === v) ? (v as BlogVisibility) : null;
      } catch {
        return null;
      }
    },
  });
  const [liveVisOverride, setLiveVisOverride] = useState<BlogVisibility | null>(null);
  const liveVisibility = liveVisOverride ?? liveVisQuery.data ?? null;
  const liveVisMutation = useMutation({
    mutationFn: async (next: BlogVisibility) => {
      await patchBlogPost(draftId!, { visibility: next });
      return next;
    },
    onSuccess: (next) => {
      setLiveVisOverride(next);
      void queryClient.invalidateQueries({ queryKey: ['blog', 'post-visibility', draftId] });
    },
    onError: () => setGeneralError(true),
  });

  const refreshQuota = () => {
    void queryClient.invalidateQueries({ queryKey: ['blog', 'posts', 'monthly-quota'] });
    void queryClient.invalidateQueries({ queryKey: ['blog', 'posts', 'mine'] });
  };

  const publishMutation = useMutation({
    // withVisibility PATCHes the chosen visibility first (a fresh publish);
    // a republish of a live post keeps its existing visibility/slug.
    mutationFn: async (opts: {
      slug: string;
      withVisibility: boolean;
      republish: boolean;
      allowCreditOverflow?: boolean;
    }) => {
      if (opts.withVisibility) await patchBlogPost(draftId, { visibility });
      const doPublish = () =>
        opts.allowCreditOverflow
          ? publishBlogPost(draftId, opts.slug, true)
          : publishBlogPost(draftId, opts.slug);
      try {
        return await doPublish();
      } catch (e) {
        // The post sits in the TRASH (deleted, status 'archived') — publishing
        // from there 409s (BLOG_NOT_PUBLISHABLE). The user's click means "make
        // it live", so hop the designed restore→draft→publish path for them:
        // restore, then retry ONCE (the retry re-runs every gate/quota check).
        if (e instanceof BlogApiError && e.code === 'BLOG_NOT_PUBLISHABLE' && /archived/i.test(e.message)) {
          await restoreBlogPost(draftId);
          void queryClient.invalidateQueries({ queryKey: ['blog', 'posts', 'mine'] });
          return await doPublish();
        }
        throw e;
      }
    },
    onSuccess: (projection, vars) => {
      setSlugErrorCode(null);
      setGeneralError(false);
      if (vars.republish) setRepublishedAt(Date.now());
      const finalSlug = projection?.slug ?? vars.slug;
      const publicUrl =
        projection?.publicUrl ??
        (typeof window !== 'undefined'
          ? `${window.location.origin}/blog/${finalSlug}`
          : `/blog/${finalSlug}`);
      onPublished({ slug: finalSlug, publicUrl });
      refreshQuota();
    },
    onError: branchError,
  });

  const scheduleMutation = useMutation({
    mutationFn: async (opts: { allowCreditOverflow?: boolean }) => {
      await patchBlogPost(draftId, { visibility });
      const iso = new Date(scheduleValue).toISOString();
      return opts.allowCreditOverflow
        ? scheduleBlogPost(draftId, slug, iso, true)
        : scheduleBlogPost(draftId, slug, iso);
    },
    onSuccess: (res) => {
      setSlugErrorCode(null);
      setGeneralError(false);
      onScheduled({ slug: res.slug, scheduledAt: res.scheduledAt });
      refreshQuota();
    },
    onError: branchError,
  });

  const unpublishMutation = useMutation({
    mutationFn: () => unpublishBlogPost(draftId),
    onSuccess: () => {
      setGeneralError(false);
      onUnpublished();
      refreshQuota();
    },
    onError: () => setGeneralError(true),
  });

  const unscheduleMutation = useMutation({
    mutationFn: () => unscheduleBlogPost(draftId),
    onSuccess: () => {
      setGeneralError(false);
      onUnscheduled();
      refreshQuota();
    },
    onError: () => setGeneralError(true),
  });

  const busy =
    publishMutation.isPending ||
    scheduleMutation.isPending ||
    unpublishMutation.isPending ||
    unscheduleMutation.isPending;

  // Shown under any content-baking action while autosave hasn't flushed the
  // latest edits — explains why the button is momentarily disabled.
  const savingHint =
    saving && !busy ? (
      <p className="text-xs text-muted-foreground" data-testid="blog-publish-saving-hint">
        {t('blog_writer.publish_waiting_autosave', {
          defaultValue: 'Saving your latest edits — one moment…',
        })}
      </p>
    ) : null;

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard denied — non-fatal; the URL is visible in the banner.
    }
  };

  const formatDateTime = (value: Date | string) => {
    const d = typeof value === 'string' ? new Date(value) : value;
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' });
  };

  // ── Scheduled state ────────────────────────────────────────────────────────
  if (scheduled) {
    return (
      <Card className="border-primary/40 bg-primary/5" data-testid="blog-scheduled-banner">
        <CardContent className="space-y-3 py-4">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-primary" aria-hidden="true" />
            <p className="text-sm font-semibold" data-testid="blog-scheduled-title">
              {t('blog_writer.scheduled_for', {
                datetime: formatDateTime(scheduled.scheduledAt),
                defaultValue: 'Scheduled for {datetime}',
              })}
            </p>
          </div>
          <p className="text-xs text-muted-foreground">
            {t('blog_writer.scheduled_hint', {
              defaultValue:
                'This post goes live automatically at the time above. You can publish it now or cancel the schedule.',
            })}
          </p>
          <p className="break-all font-mono text-xs text-muted-foreground">/blog/{scheduled.slug}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              className="gap-1.5"
              onClick={() => publishMutation.mutate({ slug: scheduled.slug, withVisibility: false, republish: false })}
              disabled={busy || saving}
              data-testid="blog-publish-now"
            >
              {publishMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              {t('blog_writer.publish_now', { defaultValue: 'Publish now' })}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="gap-1.5"
              onClick={() => unscheduleMutation.mutate()}
              disabled={busy}
              data-testid="blog-unschedule"
            >
              {unscheduleMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}
              {t('blog_writer.unschedule', { defaultValue: 'Cancel schedule' })}
            </Button>
          </div>
          {savingHint}
          {generalError ? (
            <p className="text-xs font-medium text-destructive" role="alert" data-testid="blog-schedule-action-error">
              {t('blog_writer.schedule_action_failed', { defaultValue: "That didn't work. Please try again." })}
            </p>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  // ── Live state (published) ──────────────────────────────────────────────────
  if (published) {
    return (
      <Card className="border-primary/40 bg-primary/5" data-testid="blog-published-banner">
        <CardContent className="space-y-3 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary ring-1 ring-inset ring-primary/20">
              <span aria-hidden="true" className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full rounded-full bg-primary/60 motion-safe:animate-ping" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-primary" />
              </span>
              {t('blog_writer.live_label', { defaultValue: 'Live' })}
            </span>
            {republishedAt !== null ? (
              <span className="text-xs text-muted-foreground" data-testid="blog-live-updated">
                {t('blog_writer.live_updated', {
                  time: formatDateTime(new Date(republishedAt)),
                  defaultValue: 'Updated {time}',
                })}
              </span>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            {t('blog_writer.live_edit_hint', {
              defaultValue:
                'Keep editing below — your changes autosave. Republish to push them to the live post (same link, no extra publish used).',
            })}
          </p>
          <p className="break-all font-mono text-xs text-muted-foreground" data-testid="blog-published-url">
            {published.publicUrl}
          </p>
          {/* Visibility on a LIVE post (site-audit batch): PATCHes immediately;
              the public page picks it up within the ~5-minute edge cache. */}
          {liveVisibility !== null ? (
            <div className="flex flex-wrap items-center gap-2" data-testid="blog-live-visibility">
              <span className="text-xs font-medium text-muted-foreground">
                {t('blog_writer.visibility_label', { defaultValue: 'Visibility' })}
              </span>
              <Select
                value={liveVisibility}
                onValueChange={(v) => {
                  // Clear any prior success/error first so a stale green "Saved"
                  // can't sit beside a freshly-picked value before this mutation
                  // settles.
                  liveVisMutation.reset();
                  liveVisMutation.mutate(v as BlogVisibility);
                }}
                disabled={liveVisMutation.isPending}
              >
                <SelectTrigger className="h-8 w-44 text-xs" data-testid="blog-live-visibility-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VISIBILITY_MODES.map((o) => (
                    <SelectItem key={o.value} value={o.value} className="text-xs">
                      {t(o.labelKey, { defaultValue: o.defaultLabel })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {liveVisMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-hidden="true" />
              ) : liveVisMutation.isSuccess ? (
                <span className="inline-flex items-center gap-1 text-xs text-primary" data-testid="blog-live-visibility-saved">
                  <Check className="h-3 w-3" aria-hidden="true" />
                  {t('blog_writer.visibility_saved', { defaultValue: 'Saved — live within ~5 min' })}
                </span>
              ) : null}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              className="gap-1.5"
              onClick={() => publishMutation.mutate({ slug: published.slug, withVisibility: false, republish: true })}
              disabled={busy || saving}
              data-testid="blog-republish"
            >
              {publishMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              {publishMutation.isPending
                ? t('blog_writer.republishing', { defaultValue: 'Republishing…' })
                : t('blog_writer.republish', { defaultValue: 'Save & republish' })}
            </Button>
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
              disabled={busy}
              data-testid="blog-unpublish"
            >
              {unpublishMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              {unpublishMutation.isPending
                ? t('blog_writer.unpublishing', { defaultValue: 'Unpublishing…' })
                : t('blog_writer.unpublish', { defaultValue: 'Unpublish' })}
            </Button>
          </div>
          {savingHint}
          {generalError ? (
            <p className="text-xs font-medium text-destructive" role="alert" data-testid="blog-unpublish-error">
              {t('blog_writer.republish_failed', { defaultValue: "That didn't work. Please try again." })}
            </p>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  // ── Unpublished form ────────────────────────────────────────────────────────
  // With credits-overflow live, being over limit no longer hard-blocks the
  // primary action — it routes through a confirm dialog that charges credits.
  // It only stays disabled when over limit AND no overflow is offered (older
  // backend that doesn't report a cost).
  const primaryDisabled =
    busy ||
    saving ||
    !slugValid ||
    (timing === 'schedule' && !scheduleValid) ||
    (timing === 'now' && overLimit && !overflowAvailable) ||
    // Scheduling over quota with no overflow offered would only 4xx at the
    // server, so block it here the same way "Publish now" is blocked.
    (timing === 'schedule' && overLimit && !overflowAvailable);

  const runPublish = (allowCreditOverflow: boolean) =>
    publishMutation.mutate({ slug, withVisibility: true, republish: false, allowCreditOverflow });
  const runSchedule = (allowCreditOverflow: boolean) => scheduleMutation.mutate({ allowCreditOverflow });

  // Primary action: over quota (with an overflow offer) → confirm the credit
  // spend first; otherwise publish/schedule straight away.
  const onPrimary = () => {
    if (overflowAvailable) {
      setConfirmOpen(true);
      return;
    }
    if (timing === 'now') runPublish(false);
    else runSchedule(false);
  };
  const confirmOverflow = () => {
    setConfirmOpen(false);
    if (timing === 'now') runPublish(true);
    else runSchedule(true);
  };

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
            {slug === '' ? (
              <p className="text-xs font-medium text-destructive" role="alert" data-testid="blog-slug-required">
                {t('blog_writer.slug_required', { defaultValue: 'Enter a URL slug to publish.' })}
              </p>
            ) : null}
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

        {/* Monthly quota meter — self-hides when the backend doesn't report it. */}
        {showQuota ? (
          <div className="space-y-1.5" data-testid="blog-quota-meter">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-foreground">
                {t('blog_writer.quota_heading', { defaultValue: 'Monthly posts' })}
              </span>
              <span className="tabular-nums text-muted-foreground" data-testid="blog-quota-count">
                {t('blog_writer.quota_meter', {
                  used: quota!.used,
                  limit: quota!.limit,
                  defaultValue: '{used} of {limit} posts this month',
                })}
              </span>
            </div>
            <Progress value={Math.min(100, (quota!.used / (quota!.limit || 1)) * 100)} />
            {overLimit ? (
              overflowAvailable ? (
                <p className="text-xs font-medium text-primary" data-testid="blog-quota-over">
                  {t('blog_writer.quota_over_credits', {
                    limit: quota!.limit,
                    cost: overflowCost,
                    defaultValue:
                      "You've used all {limit} posts this month — publishing now spends {cost} credits.",
                  })}
                </p>
              ) : (
                <p className="text-xs font-medium text-destructive" role="alert" data-testid="blog-quota-over">
                  {tErrors('BLOG_MONTHLY_LIMIT_REACHED', {
                    defaultValue:
                      "You've reached your monthly publishing limit. Upgrade for more, or try again next month.",
                  })}
                </p>
              )
            ) : null}
          </div>
        ) : null}

        {/* Timing: publish now vs schedule for later. */}
        <div className="space-y-3">
          <div
            className="inline-flex rounded-lg border bg-muted/40 p-0.5"
            role="group"
            aria-label={t('blog_writer.timing_label', { defaultValue: 'When to publish' })}
            data-testid="blog-timing-toggle"
          >
            <button
              type="button"
              onClick={() => setTiming('now')}
              aria-pressed={timing === 'now'}
              className={`inline-flex items-center gap-1.5 rounded-[0.4rem] px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                timing === 'now' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
              data-testid="blog-timing-now"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {t('blog_writer.publish_now', { defaultValue: 'Publish now' })}
            </button>
            <button
              type="button"
              onClick={() => setTiming('schedule')}
              aria-pressed={timing === 'schedule'}
              className={`inline-flex items-center gap-1.5 rounded-[0.4rem] px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                timing === 'schedule' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
              data-testid="blog-timing-schedule"
            >
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
              {t('blog_writer.schedule', { defaultValue: 'Schedule' })}
            </button>
          </div>

          {timing === 'schedule' ? (
            <div className="space-y-2 rounded-lg border border-dashed p-3">
              <Label htmlFor="blog-schedule-date-trigger">
                {t('blog_writer.schedule_time_label', { defaultValue: 'Publish date & time' })}
              </Label>
              <div className="flex flex-wrap items-center gap-2">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      id="blog-schedule-date-trigger"
                      type="button"
                      variant="outline"
                      className="min-w-[12rem] justify-start gap-2 font-normal"
                      data-testid="blog-schedule-date-trigger"
                    >
                      <CalendarIcon className="h-4 w-4 opacity-70" aria-hidden="true" />
                      {scheduleDay
                        ? scheduleDay.toLocaleDateString(i18n.language, {
                            year: 'numeric',
                            month: 'long',
                            day: 'numeric',
                          })
                        : t('blog_writer.schedule_pick_date', { defaultValue: 'Pick a date' })}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <div className="border-b p-2">
                      <Select value="" onValueChange={(v) => applySchedulePreset(Number(v))}>
                        <SelectTrigger
                          className="h-8 text-xs"
                          data-testid="blog-schedule-preset"
                          aria-label={t('blog_writer.schedule_preset_label', { defaultValue: 'Quick date' })}
                        >
                          <SelectValue
                            placeholder={t('blog_writer.schedule_preset_placeholder', {
                              defaultValue: 'Quick pick…',
                            })}
                          />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="0">
                            {t('blog_writer.schedule_preset_today', { defaultValue: 'Today' })}
                          </SelectItem>
                          <SelectItem value="1">
                            {t('blog_writer.schedule_preset_tomorrow', { defaultValue: 'Tomorrow' })}
                          </SelectItem>
                          <SelectItem value="3">
                            {t('blog_writer.schedule_preset_in3', { defaultValue: 'In 3 days' })}
                          </SelectItem>
                          <SelectItem value="7">
                            {t('blog_writer.schedule_preset_nextweek', { defaultValue: 'Next week' })}
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <Calendar
                      mode="single"
                      selected={scheduleDay ?? undefined}
                      onSelect={setScheduleDay}
                      month={calMonth}
                      onMonthChange={setCalMonth}
                      disabled={{ before: todayFloor }}
                      autoFocus
                    />
                  </PopoverContent>
                </Popover>
                <Input
                  id="blog-schedule-time"
                  data-testid="blog-schedule-time"
                  type="time"
                  value={scheduleTime}
                  onChange={(e) => setScheduleTime(e.target.value)}
                  className="w-32"
                  aria-label={t('blog_writer.schedule_time_only_label', { defaultValue: 'Publish time' })}
                />
              </div>
              {timeZone ? (
                <p className="text-xs text-muted-foreground">
                  {t('blog_writer.schedule_tz', { tz: timeZone, defaultValue: 'Times shown in {tz}' })}
                </p>
              ) : null}
              {scheduleValid && scheduleDate ? (
                <p className="text-xs font-medium text-foreground" data-testid="blog-schedule-confirm">
                  {t('blog_writer.schedule_confirm', {
                    date: scheduleDate.toLocaleDateString(i18n.language, {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                    }),
                    time: scheduleDate.toLocaleTimeString(i18n.language, { hour: 'numeric', minute: '2-digit' }),
                    defaultValue: 'Will publish {date} at {time}',
                  })}
                </p>
              ) : (
                <p className="text-xs font-medium text-destructive" role="alert" data-testid="blog-schedule-invalid">
                  {t('blog_writer.schedule_invalid', {
                    defaultValue: 'Pick a time at least 10 minutes from now.',
                  })}
                </p>
              )}
            </div>
          ) : null}
        </div>

        {generalError ? (
          <Alert variant="destructive" data-testid="blog-publish-error">
            <AlertTitle>
              {t('blog_writer.publish_failed', { defaultValue: 'Publishing failed. Please try again.' })}
            </AlertTitle>
            <AlertDescription />
          </Alert>
        ) : null}

        {timing === 'now' ? (
          <Button
            className="gap-2"
            onClick={onPrimary}
            disabled={primaryDisabled}
            data-testid="blog-publish-run"
          >
            {publishMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Globe className="h-4 w-4" />}
            {publishMutation.isPending
              ? t('blog_writer.publishing', { defaultValue: 'Publishing…' })
              : t('blog_writer.publish_action', { defaultValue: 'Publish' })}
          </Button>
        ) : (
          <Button
            className="gap-2"
            onClick={onPrimary}
            disabled={primaryDisabled}
            data-testid="blog-schedule-run"
          >
            {scheduleMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarClock className="h-4 w-4" />}
            {scheduleMutation.isPending
              ? t('blog_writer.scheduling', { defaultValue: 'Scheduling…' })
              : t('blog_writer.schedule_action', { defaultValue: 'Schedule publish' })}
          </Button>
        )}
        {savingHint}

        {/* Credits-overflow confirm — opened by the primary action when the
            author is over their monthly quota and the backend offers an
            overflow. Confirm re-issues the same publish/schedule with credits. */}
        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogContent data-testid="blog-credits-confirm">
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <Coins className="h-4 w-4 text-primary" aria-hidden="true" />
                {t('blog_writer.credits_confirm_title', {
                  defaultValue: 'Publish over your monthly limit?',
                })}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {t('blog_writer.credits_confirm_body', {
                  limit: quota?.limit ?? 0,
                  cost: overflowCost,
                  balance: creditBalance,
                  defaultValue:
                    "You've used all {limit} posts this month. This one costs {cost} credits. Balance: {balance}.",
                })}
              </AlertDialogDescription>
            </AlertDialogHeader>

            {!canAffordOverflow ? (
              <div
                className="rounded-lg border border-destructive/40 bg-destructive/5 p-3"
                data-testid="blog-credits-insufficient"
              >
                <p className="text-sm font-medium text-destructive">
                  {t('blog_writer.credits_insufficient', { defaultValue: 'Not enough credits' })}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t('blog_writer.credits_insufficient_hint', {
                    cost: overflowCost,
                    balance: creditBalance,
                    defaultValue: 'This publish needs {cost} credits but you have {balance}.',
                  })}
                </p>
              </div>
            ) : null}

            <AlertDialogFooter>
              <AlertDialogCancel data-testid="blog-credits-cancel">
                {t('blog_writer.credits_confirm_cancel', { defaultValue: 'Cancel' })}
              </AlertDialogCancel>
              {canAffordOverflow ? (
                <AlertDialogAction
                  className="gap-1.5"
                  onClick={confirmOverflow}
                  data-testid="blog-credits-approve"
                >
                  <Coins className="h-4 w-4" aria-hidden="true" />
                  {timing === 'now'
                    ? t('blog_writer.credits_confirm_approve', {
                        cost: overflowCost,
                        defaultValue: 'Publish for {cost} credits',
                      })
                    : t('blog_writer.credits_confirm_approve_schedule', {
                        cost: overflowCost,
                        defaultValue: 'Schedule for {cost} credits',
                      })}
                </AlertDialogAction>
              ) : (
                <Button asChild className="gap-1.5" data-testid="blog-credits-buy">
                  <Link to="/billing">
                    <Coins className="h-4 w-4" aria-hidden="true" />
                    {t('blog_writer.credits_buy', { defaultValue: 'Buy credits' })}
                  </Link>
                </Button>
              )}
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}
