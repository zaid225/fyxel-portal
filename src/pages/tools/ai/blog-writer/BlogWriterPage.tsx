// AI Blog Writer (ai.blog_writer) — phased research → outline → write → audit
// pipeline against the dedicated Worker endpoint POST /api/ai/blog/:phase.
//
// Flow (one backend call per phase; the FE drives the pipeline):
//   1. Topic + options form            → POST /blog/research
//   2. Research review (sources/finds) → user continues
//   3. EDITABLE outline                → POST /blog/outline, then user edits
//   4. Sequential section writing      → POST /blog/write ×N (abortable)
//   5. Draft (markdown + preview)      → export md/html/pdf/txt
//   6. Audit                           → POST /blog/audit (coverage + detector)
//
// HARD RULES:
//   • All display strings via t() (single-brace ICU). Module-level
//     sub-components only; conditionals via ternary.
//   • Error handling mirrors AiTextDetectorPage: PLAN_LIMIT_CODES →
//     QuotaUpsellActions upsell; other codes map to localized copy.
//   • Detector output is a probabilistic signal — rendered via the shared
//     <DetectionResult /> (never a binary verdict).

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  FileText,
  ImageIcon,
  ImageOff,
  Loader2,
  Maximize2,
  Monitor,
  Plus,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';

import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { QuotaUpsellActions } from '@/components/tools/QuotaUpsellActions';
import { DetectionResult } from '@/components/tools/detection/DetectionResult';
import type { DetectorV2Result } from '@/components/tools/detection/types';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';
import { backendFetch } from '@/lib/runners/backend-fetch';
import { recordToolRun } from '@/lib/sharing/share-snapshot';
import { useToolRestore } from '@/hooks/useToolRestore';
import { usePlan } from '@/hooks/usePlan';
import { toast } from 'sonner';
import { downloadBlob, textToHtml, textToPdfBlob } from '@/lib/tools/export-text';
import { printDraftAsPdf } from './blog-pdf-print';
import {
  BLOG_AUDIENCE_MAX,
  BLOG_PRIOR_TAIL_MAX,
  BLOG_TARGET_WORDS_DEFAULT,
  BLOG_TARGET_WORDS_MAX,
  BLOG_TARGET_WORDS_MIN,
  BLOG_TONE_MAX,
  BLOG_TOPIC_MAX,
  assembleDraftMarkdown,
  blogTopicFormSchema,
  isBlogAuditResult,
  isBlogImagesResult,
  isBlogOutlineResult,
  isBlogResearchResult,
  isBlogWriteResult,
  type BlogAuditResult,
  type BlogImageSlot,
  type BlogOutlineResult,
  type BlogOutlineSection,
  type BlogResearchResult,
  type BlogTopicFormData,
} from '@/lib/schemas/blog';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import {
  BLOG_CUSTOM_SECTION_ID,
  BlogWriterProvider,
  includedBlogImages,
  isBlankEditorMode,
  useBlogWriter,
  type BlogImageSelection,
  type BlogImagesStatus,
  type BlogOptions,
  type BlogStageLogEntry,
  type BlogStagePhase,
} from './BlogWriterContext';
import { GenerationTimeline } from './GenerationTimeline';
import { BlogImageStudio } from './BlogImageStudio';
import { BlogPreviewShell } from './BlogPreviewShell';
import { ScaledPreviewCanvas } from './ScaledPreviewCanvas';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { BlogPhaseError, MODERATION_CODES, PLAN_LIMIT_CODES, postBlogPhase } from './blog-api';
import { LiveDraftPreview } from './LiveDraftPreview';
import { AppearancePanel } from './AppearancePanel';
import { TargetingPanel } from './TargetingPanel';
import { AeoGeoPreview } from './AeoGeoPreview';
import { FaqEditor } from './FaqEditor';
import { PublishPanel } from './PublishPanel';
import { BlogEntryChoice } from './BlogEntryChoice';
import { CustomBlogEditor } from './CustomBlogEditor';
import { BlockEditorMount } from './BlockEditorMount';
import { UsernameClaim } from '@/pages/blog/engagement/UsernameClaim';
import { ResumeDraftCard } from './ResumeDraftCard';
import { SectionTools } from './SectionTools';
import { useBlogDraftPersistence } from './useBlogDraftPersistence';

/** Loose runtime guard for the shared detector payload inside the audit. */
function isDetectorV2Result(v: unknown): v is DetectorV2Result {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.band === 'string' &&
    typeof o.classification === 'string' &&
    Array.isArray(o.sentences) &&
    typeof o.caveat === 'string'
  );
}

/** Filename slug for exports, derived from the post title. */
function draftFilename(title: string, ext: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${slug || 'blog-post'}.${ext}`;
}

/** Fresh unique id for a user-added outline section. */
function newSectionId(existing: readonly BlogOutlineSection[]): string {
  let n = existing.length + 1;
  // Guard against collisions with model-assigned ids (s1, s2, …).
  while (existing.some((s) => s.id === `custom-${n}`)) n += 1;
  return `custom-${n}`;
}

// ── Stepper ────────────────────────────────────────────────────────────────────

const STEPS = ['research', 'outline', 'write', 'audit'] as const;
type Step = (typeof STEPS)[number];

/** Which stepper column each pipeline phase belongs to. */
function activeStep(phase: string): Step {
  if (phase === 'idle' || phase === 'researching' || phase === 'research_ready') return 'research';
  if (phase === 'outlining' || phase === 'outline_ready') return 'outline';
  if (phase === 'writing' || phase === 'draft_ready') return 'write';
  return 'audit';
}

function PhaseStepper({ phase }: { phase: string }) {
  const { t } = useTranslation('tools');
  const labels: Record<Step, string> = {
    research: t('blog_writer.step_research', { defaultValue: 'Research' }),
    outline: t('blog_writer.step_outline', { defaultValue: 'Outline' }),
    write: t('blog_writer.step_write', { defaultValue: 'Write' }),
    audit: t('blog_writer.step_audit', { defaultValue: 'Audit' }),
  };
  const current = activeStep(phase === 'error' ? 'idle' : phase);
  const currentIdx = STEPS.indexOf(current);
  return (
    <ol className="flex flex-wrap items-center gap-2" data-testid="blog-stepper">
      {STEPS.map((step, idx) => (
        <li key={step} className="flex items-center gap-2">
          <Badge
            variant={idx === currentIdx ? 'default' : idx < currentIdx ? 'secondary' : 'outline'}
            data-testid={`blog-step-${step}`}
          >
            {idx + 1}. {labels[step]}
          </Badge>
          {idx < STEPS.length - 1 ? <span className="text-muted-foreground">→</span> : null}
        </li>
      ))}
    </ol>
  );
}

// ── Error panel (mirrors AiTextDetectorPage's DetectErrorPanel) ────────────────

interface BlogErrorPanelProps {
  errorCode: string;
  errorMessage: string | null;
  planName: string;
  onDismiss: () => void;
}

function BlogErrorPanel({ errorCode, errorMessage, planName, onDismiss }: BlogErrorPanelProps) {
  const { t } = useTranslation('tools');
  const isPlanLimit = PLAN_LIMIT_CODES.has(errorCode);
  const isRateLimit = errorCode === 'RATE_LIMIT_EXCEEDED';

  if (isPlanLimit) {
    const limitTitle =
      errorCode === 'PAYLOAD_TOO_LARGE'
        ? t('shell.limit_payload_title', { plan: planName, defaultValue: 'Your input is a bit too long for the {plan} plan' })
        : errorCode === 'QUOTA_EXCEEDED'
          ? t('shell.limit_quota_title', { plan: planName, defaultValue: "You've used up your {plan} plan AI runs" })
          : t('shell.limit_rate_title', { defaultValue: "You're going a little fast" });
    const limitBody = isRateLimit
      ? t('shell.limit_body_rate', {
          plan: planName,
          defaultValue: "You're sending requests very quickly. Wait a few seconds and try again — or upgrade for higher limits.",
        })
      : t('shell.limit_body', {
          plan: planName,
          defaultValue: 'The {plan} plan has a smaller limit. Upgrade to Pro for longer inputs, more daily AI runs, and priority models.',
        });
    return (
      <Alert data-testid="blog-limit" className="border-primary/40 bg-primary/5 text-foreground [&>svg]:text-primary">
        <AlertTitle>{limitTitle}</AlertTitle>
        <AlertDescription className="space-y-3">
          <p className="text-muted-foreground">{limitBody}</p>
          <QuotaUpsellActions errorCode={errorCode} />
          <Button variant="outline" size="sm" onClick={onDismiss} data-testid="blog-error-dismiss">
            {t('blog_writer.dismiss_error', { defaultValue: 'Dismiss' })}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const blurb = MODERATION_CODES.has(errorCode)
    ? errorCode === 'ACCOUNT_SUSPENDED'
      ? t('blog_writer.error_suspended', {
          defaultValue: 'Your account has been suspended for repeated content-policy violations.',
        })
      : t('blog_writer.error_moderation', {
          defaultValue: 'This input was flagged by the content policy — please rephrase it and try again.',
        })
    : errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation', { defaultValue: 'Please check your input and try again.' })
      : errorCode === 'NOT_IMPLEMENTED'
        ? t('shell.error_not_implemented', { defaultValue: 'This tool is not available yet.' })
        : errorCode === 'MODEL_UNAVAILABLE'
          ? t('blog_writer.error_unavailable', {
              defaultValue: 'The blog writer is temporarily unavailable. Please try again in a moment.',
            })
          : t('shell.error_unknown', { defaultValue: 'Something went wrong. Please try again.' });

  return (
    <Alert variant="destructive" data-testid="blog-error">
      <AlertTitle>{blurb}</AlertTitle>
      <AlertDescription className="space-y-3">
        {errorMessage ? <p className="break-words font-mono text-xs">{errorMessage}</p> : null}
        <Button variant="outline" size="sm" onClick={onDismiss} data-testid="blog-error-dismiss">
          {t('blog_writer.dismiss_error', { defaultValue: 'Dismiss' })}
        </Button>
      </AlertDescription>
    </Alert>
  );
}

// ── Step 1: topic + options form ───────────────────────────────────────────────

interface TopicFormProps {
  toolFullSlug: string;
  busy: boolean;
  defaults: { topic: string; options: BlogOptions };
  onSubmit: (data: BlogTopicFormData, opts: { auto: boolean }) => void;
}

function TopicForm({ toolFullSlug, busy, defaults, onSubmit }: TopicFormProps) {
  const { t } = useTranslation('tools');
  const form = useForm<BlogTopicFormData>({
    resolver: zodResolver(blogTopicFormSchema),
    defaultValues: {
      topic: defaults.topic,
      audience: defaults.options.audience,
      tone: defaults.options.tone,
      targetWords: defaults.options.targetWords,
    },
  });

  // History "Restore" — refill the form from a saved run.
  const resetRef = useRef(form.reset);
  resetRef.current = form.reset;
  useToolRestore(
    toolFullSlug,
    useCallback((input: Record<string, unknown>) => {
      resetRef.current({
        topic: typeof input.topic === 'string' ? input.topic : '',
        audience: typeof input.audience === 'string' ? input.audience : '',
        tone: typeof input.tone === 'string' ? input.tone : '',
        targetWords:
          typeof input.targetWords === 'number' ? input.targetWords : BLOG_TARGET_WORDS_DEFAULT,
      });
    }, []),
  );

  const errors = form.formState.errors;
  const topicError = errors.topic?.message;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{t('shell.input_heading', { defaultValue: 'Input' })}</CardTitle>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={form.handleSubmit((d) => onSubmit(d, { auto: true }))}>
          <div className="space-y-2">
            <Label htmlFor="blog-topic">{t('blog_writer.topic_label', { defaultValue: 'Topic or working title' })}</Label>
            <Textarea
              id="blog-topic"
              data-testid="blog-topic"
              rows={3}
              maxLength={BLOG_TOPIC_MAX}
              placeholder={t('blog_writer.topic_placeholder', {
                defaultValue: 'e.g. How small teams can ship weekly without burning out',
              })}
              {...form.register('topic')}
            />
            <p className="text-xs text-muted-foreground">
              {t('blog_writer.topic_help', {
                defaultValue: 'Add the audience, angle, and any must-cover points — specifics improve every phase.',
              })}
            </p>
            {topicError ? (
              <p className="text-xs font-medium text-destructive" role="alert" data-testid="blog-topic-error">
                {topicError === 'required'
                  ? t('blog_writer.validation_required', { defaultValue: 'Please enter a topic.' })
                  : t('blog_writer.validation_topic_too_long', {
                      max: BLOG_TOPIC_MAX,
                      defaultValue: 'Keep the topic under {max} characters.',
                    })}
              </p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="blog-audience">{t('blog_writer.audience_label', { defaultValue: 'Audience (optional)' })}</Label>
              <Input
                id="blog-audience"
                data-testid="blog-audience"
                maxLength={BLOG_AUDIENCE_MAX}
                placeholder={t('blog_writer.audience_placeholder', {
                  defaultValue: 'e.g. engineering managers at early-stage startups',
                })}
                {...form.register('audience')}
              />
              {errors.audience ? (
                <p className="text-xs font-medium text-destructive" role="alert">
                  {t('blog_writer.validation_audience_too_long', {
                    max: BLOG_AUDIENCE_MAX,
                    defaultValue: 'Keep the audience under {max} characters.',
                  })}
                </p>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label htmlFor="blog-tone">{t('blog_writer.tone_label', { defaultValue: 'Tone (optional)' })}</Label>
              <Input
                id="blog-tone"
                data-testid="blog-tone"
                maxLength={BLOG_TONE_MAX}
                placeholder={t('blog_writer.tone_placeholder', {
                  defaultValue: 'e.g. practical, direct, lightly informal',
                })}
                {...form.register('tone')}
              />
              {errors.tone ? (
                <p className="text-xs font-medium text-destructive" role="alert">
                  {t('blog_writer.validation_tone_too_long', {
                    max: BLOG_TONE_MAX,
                    defaultValue: 'Keep the tone under {max} characters.',
                  })}
                </p>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label htmlFor="blog-words">{t('blog_writer.target_words_label', { defaultValue: 'Target length (words)' })}</Label>
              <Input
                id="blog-words"
                data-testid="blog-words"
                type="number"
                min={BLOG_TARGET_WORDS_MIN}
                max={BLOG_TARGET_WORDS_MAX}
                step={100}
                {...form.register('targetWords', { valueAsNumber: true })}
              />
              <p className="text-xs text-muted-foreground">
                {t('blog_writer.target_words_help', {
                  min: BLOG_TARGET_WORDS_MIN,
                  max: BLOG_TARGET_WORDS_MAX,
                  defaultValue: 'Between {min} and {max} words — the outline distributes this across sections.',
                })}
              </p>
              {errors.targetWords ? (
                <p className="text-xs font-medium text-destructive" role="alert" data-testid="blog-words-error">
                  {t('blog_writer.validation_words_out_of_range', {
                    min: BLOG_TARGET_WORDS_MIN,
                    max: BLOG_TARGET_WORDS_MAX,
                    defaultValue: 'Choose a length between {min} and {max} words.',
                  })}
                </p>
              ) : null}
            </div>
          </div>

          {/* Simple-by-default (site-audit batch): the PRIMARY action runs the
              WHOLE pipeline hands-free — research → outline → write → images —
              landing on a finished, editable draft. The guided path survives
              as the quiet secondary for authors who want to steer each stage.
              Enter in any field submits the form → auto (the default). */}
          <div className="flex flex-col gap-2">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
              <Button type="submit" size="lg" className="gap-2" disabled={busy} data-testid="blog-auto-run">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {busy
                  ? t('blog_writer.researching', { defaultValue: 'Researching your topic on the live web…' })
                  : t('blog_writer.auto_create', { defaultValue: 'Create my post' })}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1.5 text-muted-foreground"
                disabled={busy}
                onClick={form.handleSubmit((d) => onSubmit(d, { auto: false }))}
                data-testid="blog-research-run"
              >
                {t('blog_writer.guided_instead', { defaultValue: 'Step-by-step instead' })}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {t('blog_writer.auto_create_hint', {
                defaultValue:
                  'Researches, outlines, writes and finds images in one go — you can still edit every word after.',
              })}
            </p>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

// ── Step 2: research review ────────────────────────────────────────────────────

interface ResearchReviewProps {
  research: BlogResearchResult;
  busy: boolean;
  onBack: () => void;
  onContinue: () => void;
}

function ResearchReview({ research, busy, onBack, onContinue }: ResearchReviewProps) {
  const { t } = useTranslation('tools');
  return (
    <Card data-testid="blog-research-review">
      <CardHeader>
        <CardTitle className="text-lg">{t('blog_writer.step_research', { defaultValue: 'Research' })}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">{t('blog_writer.queries_heading', { defaultValue: 'Search queries' })}</h3>
          <div className="flex flex-wrap gap-1.5">
            {research.queries.map((q) => (
              <Badge key={q} variant="outline">{q}</Badge>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold">{t('blog_writer.sources_heading', { defaultValue: 'Sources' })}</h3>
          {research.sources.length === 0 ? (
            <Alert data-testid="blog-sources-empty">
              <AlertDescription>
                {t('blog_writer.sources_empty', {
                  defaultValue:
                    'No reliable sources were found. You can continue — the post will be written without citations — or refine the topic and research again.',
                })}
              </AlertDescription>
            </Alert>
          ) : (
            <ul className="space-y-2" data-testid="blog-sources">
              {research.sources.map((s) => (
                <li key={s.url} className="rounded-md border p-3">
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-medium text-primary underline-offset-2 hover:underline"
                  >
                    {s.title}
                  </a>
                  <p className="mt-1 text-xs text-muted-foreground">{s.snippet}</p>
                  {s.publishedAt ? <p className="mt-1 text-xs text-muted-foreground">{s.publishedAt}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </div>

        {research.keyFindings.length > 0 ? (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">{t('blog_writer.findings_heading', { defaultValue: 'Key findings' })}</h3>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {research.keyFindings.map((f) => (
                <li key={f.claim}>{f.claim}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {research.stats.length > 0 ? (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">{t('blog_writer.stats_heading', { defaultValue: 'Statistics' })}</h3>
            <ul className="space-y-1 text-sm">
              {research.stats.map((s) => (
                <li key={`${s.value}-${s.sourceUrl}`}>
                  <span className="font-semibold">{s.value}</span>{' '}
                  <span className="text-muted-foreground">— {s.context}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={onBack} className="gap-2" data-testid="blog-back-topic">
            <ArrowLeft className="h-4 w-4" />
            {t('blog_writer.back_to_topic', { defaultValue: 'Edit topic' })}
          </Button>
          <Button onClick={onContinue} disabled={busy} className="gap-2" data-testid="blog-outline-run">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {busy
              ? t('blog_writer.outlining', { defaultValue: 'Building your outline…' })
              : t('blog_writer.continue_to_outline', { defaultValue: 'Continue to outline' })}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ── Step 3: editable outline ───────────────────────────────────────────────────

interface OutlineEditorProps {
  outline: BlogOutlineResult;
  onEdit: (outline: BlogOutlineResult) => void;
  onBack: () => void;
  onWrite: () => void;
}

function OutlineEditor({ outline, onEdit, onBack, onWrite }: OutlineEditorProps) {
  const { t } = useTranslation('tools');

  const updateSection = (idx: number, patch: Partial<BlogOutlineSection>) => {
    const sections = outline.sections.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    onEdit({ ...outline, sections });
  };
  const moveSection = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= outline.sections.length) return;
    const sections = [...outline.sections];
    const moved = sections.splice(idx, 1)[0];
    if (!moved) return;
    sections.splice(target, 0, moved);
    onEdit({ ...outline, sections });
  };
  const removeSection = (idx: number) => {
    if (outline.sections.length <= 1) return; // never allow an empty outline
    onEdit({ ...outline, sections: outline.sections.filter((_, i) => i !== idx) });
  };
  const addSection = () => {
    const section: BlogOutlineSection = {
      id: newSectionId(outline.sections),
      heading: t('blog_writer.new_section_heading', { defaultValue: 'New section' }),
      bullets: [],
      targetWords: 200,
      sourceUrls: [],
    };
    onEdit({ ...outline, sections: [...outline.sections, section] });
  };

  const plannedWords = outline.sections.reduce((sum, s) => sum + (s.targetWords || 0), 0);

  return (
    <Card data-testid="blog-outline-editor">
      <CardHeader>
        <CardTitle className="text-lg">{t('blog_writer.step_outline', { defaultValue: 'Outline' })}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="text-sm text-muted-foreground">
          {t('blog_writer.outline_help', {
            defaultValue: 'Edit anything before writing — the draft follows this outline exactly.',
          })}
        </p>

        <div className="space-y-2">
          <Label htmlFor="blog-outline-title">{t('blog_writer.outline_title_label', { defaultValue: 'Post title' })}</Label>
          <Input
            id="blog-outline-title"
            data-testid="blog-outline-title"
            value={outline.title}
            onChange={(e) => onEdit({ ...outline, title: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="blog-outline-meta">{t('blog_writer.meta_description_label', { defaultValue: 'Meta description' })}</Label>
          <Textarea
            id="blog-outline-meta"
            data-testid="blog-outline-meta"
            rows={2}
            value={outline.metaDescription}
            onChange={(e) => onEdit({ ...outline, metaDescription: e.target.value })}
          />
        </div>

        <div className="space-y-3">
          {outline.sections.map((section, idx) => (
            <div key={section.id} className="space-y-3 rounded-md border p-3" data-testid={`blog-section-${section.id}`}>
              <div className="flex items-center justify-between gap-2">
                <Badge variant="secondary">
                  {t('blog_writer.section_label', { index: idx + 1, defaultValue: 'Section {index}' })}
                </Badge>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0"
                    onClick={() => moveSection(idx, -1)}
                    disabled={idx === 0}
                    aria-label={t('blog_writer.move_up', { defaultValue: 'Move up' })}
                    data-testid={`blog-section-up-${section.id}`}
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0"
                    onClick={() => moveSection(idx, 1)}
                    disabled={idx === outline.sections.length - 1}
                    aria-label={t('blog_writer.move_down', { defaultValue: 'Move down' })}
                    data-testid={`blog-section-down-${section.id}`}
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0 text-destructive"
                    onClick={() => removeSection(idx)}
                    disabled={outline.sections.length <= 1}
                    aria-label={t('blog_writer.remove_section', { defaultValue: 'Remove section' })}
                    data-testid={`blog-section-remove-${section.id}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
                <div className="space-y-1.5">
                  <Label htmlFor={`blog-heading-${section.id}`} className="text-xs">
                    {t('blog_writer.section_heading_label', { defaultValue: 'Heading' })}
                  </Label>
                  <Input
                    id={`blog-heading-${section.id}`}
                    value={section.heading}
                    onChange={(e) => updateSection(idx, { heading: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`blog-words-${section.id}`} className="text-xs">
                    {t('blog_writer.section_words_label', { defaultValue: 'Target words' })}
                  </Label>
                  <Input
                    id={`blog-words-${section.id}`}
                    type="number"
                    min={50}
                    max={3000}
                    value={section.targetWords}
                    onChange={(e) => updateSection(idx, { targetWords: Number(e.target.value) || 0 })}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`blog-bullets-${section.id}`} className="text-xs">
                  {t('blog_writer.section_bullets_label', { defaultValue: 'Talking points (one per line)' })}
                </Label>
                <Textarea
                  id={`blog-bullets-${section.id}`}
                  rows={3}
                  value={section.bullets.join('\n')}
                  onChange={(e) =>
                    updateSection(idx, { bullets: e.target.value.split('\n').filter((b) => b.trim() !== '') })
                  }
                />
              </div>
              {section.sourceUrls.length > 0 ? (
                <p className="text-xs text-muted-foreground">
                  {t('blog_writer.sources_linked', {
                    count: section.sourceUrls.length,
                    defaultValue: '{count} sources linked',
                  })}
                </p>
              ) : null}
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="outline" size="sm" onClick={addSection} className="gap-2" data-testid="blog-add-section">
            <Plus className="h-4 w-4" />
            {t('blog_writer.add_section', { defaultValue: 'Add section' })}
          </Button>
          <p className="text-xs text-muted-foreground">
            {t('blog_writer.words_planned', { count: plannedWords, defaultValue: 'Planned total: {count} words' })}
          </p>
        </div>

        {/* FAQ is edited in its own first-class FaqEditor panel on the
            draft/audit/custom steps (works in all entry modes) — not shown
            read-only here. It rides on outline.faq the same way. */}

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={onBack} className="gap-2" data-testid="blog-back-research">
            <ArrowLeft className="h-4 w-4" />
            {t('blog_writer.back_to_research', { defaultValue: 'Back to research' })}
          </Button>
          <Button
            onClick={onWrite}
            className="gap-2"
            disabled={outline.title.trim() === '' || outline.sections.some((s) => s.heading.trim() === '')}
            data-testid="blog-write-run"
          >
            <Sparkles className="h-4 w-4" />
            {t('blog_writer.write_post', { defaultValue: 'Write the post' })}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ── Step 4: sequential writing progress ────────────────────────────────────────

interface WritingProgressProps {
  outline: BlogOutlineResult;
  writingSectionIndex: number;
  sectionsMarkdown: Record<string, string>;
  /** True when a mid-write PHASE_ERROR halted the run → current row = failed. */
  failed?: boolean;
  onCancel: () => void;
}

type SectionChipStatus = 'queued' | 'writing' | 'done' | 'failed';

/** Track C §2 — per-section status chip in the writing progress panel. */
function SectionStatusChip({ status }: { status: SectionChipStatus }) {
  const { t } = useTranslation('tools');
  const label =
    status === 'done'
      ? t('blog_writer.chip_done', { defaultValue: 'Done' })
      : status === 'writing'
        ? t('blog_writer.chip_writing', { defaultValue: 'Writing…' })
        : status === 'failed'
          ? t('blog_writer.chip_failed', { defaultValue: 'Failed' })
          : t('blog_writer.chip_queued', { defaultValue: 'Queued' });
  return (
    <Badge
      variant={status === 'done' ? 'secondary' : status === 'writing' ? 'default' : status === 'failed' ? 'destructive' : 'outline'}
      className="gap-1"
      data-status={status}
    >
      {status === 'done' ? <Check className="h-3 w-3" /> : null}
      {status === 'writing' ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
      {label}
    </Badge>
  );
}

function WritingProgress({ outline, writingSectionIndex, sectionsMarkdown, failed = false, onCancel }: WritingProgressProps) {
  const { t } = useTranslation('tools');
  const total = outline.sections.length;
  const current = Math.min(writingSectionIndex + 1, total);
  const done = Object.keys(sectionsMarkdown).length;
  const chipFor = (sectionId: string, idx: number): SectionChipStatus => {
    if (sectionsMarkdown[sectionId]) return 'done';
    if (idx === writingSectionIndex) return failed ? 'failed' : 'writing';
    return 'queued';
  };
  return (
    <Card data-testid="blog-writing">
      <CardHeader>
        <CardTitle className="text-lg">{t('blog_writer.step_write', { defaultValue: 'Write' })}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm" data-testid="blog-writing-progress">
          {t('blog_writer.writing_progress', {
            current,
            total,
            defaultValue: 'Writing section {current} of {total}…',
          })}
        </p>
        <Progress value={(done / total) * 100} />
        <ul className="space-y-1.5 text-sm">
          {outline.sections.map((s, idx) => {
            const status = chipFor(s.id, idx);
            return (
              <li key={s.id} className="flex items-center justify-between gap-2" data-testid={`blog-writing-row-${s.id}`}>
                <span className={status === 'done' ? '' : 'text-muted-foreground'}>{s.heading}</span>
                <SectionStatusChip status={status} />
              </li>
            );
          })}
        </ul>
        {failed ? null : (
          <Button variant="outline" onClick={onCancel} className="gap-2" data-testid="blog-write-cancel">
            <Square className="h-4 w-4" />
            {t('blog_writer.cancel_writing', { defaultValue: 'Cancel writing' })}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

// ── Step 5: draft (markdown + preview + export) ────────────────────────────────

interface DraftPanelProps {
  markdown: string;
  title: string;
  busy: boolean;
  /** Bound server draft id — switches md/html/json exports to the server endpoint. */
  draftId: string | null;
  onBackToOutline: () => void;
  onAudit: () => void;
  /** Fired when the draft leaves the app (copy/export) — Unsplash tracking hook. */
  onUse?: () => void;
}

function DraftPanel({ markdown, title, busy, draftId, onBackToOutline, onAudit, onUse }: DraftPanelProps) {
  const { t } = useTranslation('tools');
  const [copied, setCopied] = useState(false);

  // Server export must go through backendFetch — a plain <a href> download
  // carries NO Authorization header, and the export endpoint is bearer-only
  // (it would 401). Fetch the blob authenticated, then hand it to the
  // download helper; md/html degrade to the client-side assembly on failure.
  const serverExport = useCallback(
    async (format: 'md' | 'html' | 'json') => {
      if (draftId === null) return;
      onUse?.();
      try {
        const res = await backendFetch(
          `/api/blog/posts/${encodeURIComponent(draftId)}/export?format=${format}`,
          { method: 'GET' },
        );
        if (!res.ok) throw new Error(`export ${format} -> HTTP ${res.status}`);
        const blob = await res.blob();
        const mime =
          format === 'md' ? 'text/markdown' : format === 'html' ? 'text/html' : 'application/json';
        downloadBlob(draftFilename(title, format), blob, mime);
      } catch (e) {
        console.warn('[blog] server export failed; using client fallback where possible:', e);
        if (format === 'md') {
          downloadBlob(draftFilename(title, 'md'), markdown, 'text/markdown');
        } else if (format === 'html') {
          downloadBlob(draftFilename(title, 'html'), textToHtml(markdown, title), 'text/html');
        }
      }
    },
    [draftId, markdown, onUse, title],
  );

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      onUse?.();
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard denied — non-fatal, the export menu still works.
    }
  }, [markdown, onUse]);

  const exportPdf = useCallback(async () => {
    onUse?.();
    try {
      // Styled, image-bearing export: render the draft into a hidden print
      // iframe and open the browser's "Save as PDF" dialog. Preserves headings,
      // Unsplash images, and editorial typography with no new dependencies.
      printDraftAsPdf(title, markdown);
      toast.info(
        t('blog_writer.export_pdf_hint', { defaultValue: 'Choose "Save as PDF" in the print dialog.' }),
      );
    } catch (e) {
      // Fallback ONLY when the iframe/print path can't run (no DOM, blocked
      // popup, etc.) — the old plain-text pdf-lib export still yields a PDF.
      console.warn('[blog] styled PDF print failed; using text fallback:', e);
      const blob = await textToPdfBlob(markdown);
      downloadBlob(draftFilename(title, 'pdf'), blob, 'application/pdf');
    }
  }, [markdown, onUse, title, t]);

  return (
    <Card data-testid="blog-draft">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-lg">{t('blog_writer.results_heading', { defaultValue: 'Draft' })}</CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={copy} className="gap-1.5" data-testid="blog-copy">
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied
              ? t('blog_writer.copied', { defaultValue: 'Copied' })
              : t('blog_writer.copy', { defaultValue: 'Copy markdown' })}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="gap-1.5" data-testid="blog-export">
                <Download className="h-3.5 w-3.5" />
                {t('blog_writer.export', { defaultValue: 'Export' })}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {/* md/html/json ride the SERVER export endpoint once a draft is
                  bound (anchor download, canonical server assembly); md/txt
                  keep the client-side fallback when persistence is unbound. */}
              {draftId !== null ? (
                <DropdownMenuItem data-testid="blog-export-md" onClick={() => void serverExport('md')}>
                  {t('blog_writer.export_md', { defaultValue: 'Markdown (.md)' })}
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  data-testid="blog-export-md"
                  onClick={() => {
                    onUse?.();
                    downloadBlob(draftFilename(title, 'md'), markdown, 'text/markdown');
                  }}
                >
                  {t('blog_writer.export_md', { defaultValue: 'Markdown (.md)' })}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                onClick={() => {
                  onUse?.();
                  downloadBlob(draftFilename(title, 'txt'), markdown, 'text/plain');
                }}
              >
                {t('blog_writer.export_txt', { defaultValue: 'Plain text (.txt)' })}
              </DropdownMenuItem>
              {draftId !== null ? (
                <DropdownMenuItem data-testid="blog-export-html" onClick={() => void serverExport('html')}>
                  {t('blog_writer.export_html', { defaultValue: 'HTML (.html)' })}
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  data-testid="blog-export-html"
                  onClick={() => {
                    onUse?.();
                    downloadBlob(draftFilename(title, 'html'), textToHtml(markdown, title), 'text/html');
                  }}
                >
                  {t('blog_writer.export_html', { defaultValue: 'HTML (.html)' })}
                </DropdownMenuItem>
              )}
              {draftId !== null ? (
                <DropdownMenuItem data-testid="blog-export-json" onClick={() => void serverExport('json')}>
                  {t('blog_writer.export_json', { defaultValue: 'JSON (.json)' })}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem onClick={() => void exportPdf()}>
                {t('blog_writer.export_pdf', { defaultValue: 'PDF (.pdf)' })}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground" data-testid="blog-draft-note">
          {t('blog_writer.draft_ready_note', {
            defaultValue:
              'Your draft is ready. Refine the sections and settings below — the full preview is at the bottom.',
          })}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={onBackToOutline} className="gap-2" data-testid="blog-back-outline">
            <ArrowLeft className="h-4 w-4" />
            {t('blog_writer.back_to_outline', { defaultValue: 'Back to outline' })}
          </Button>
          <Button onClick={onAudit} disabled={busy} className="gap-2" data-testid="blog-audit-run">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
            {busy
              ? t('blog_writer.auditing', { defaultValue: 'Auditing your draft…' })
              : t('blog_writer.run_audit', { defaultValue: 'Run audit' })}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ── Bottom preview (Track: writer clarity) ─────────────────────────────────────
// The draft preview lives at the BOTTOM of the draft/audit flow, below every
// editing field, so the surface reads top-to-bottom (fields first, preview last).
// Keeps the themed reader-parity shell + a Markdown toggle for the raw source.

interface DraftPreviewSectionProps {
  markdown: string;
}

/** Published-reader canvas widths the miniature preview lays out against. */
const PREVIEW_DESKTOP_W = 1024;
const PREVIEW_MOBILE_W = 390;

type PreviewView = 'desktop' | 'mobile' | 'markdown';

function DraftPreviewSection({ markdown }: DraftPreviewSectionProps) {
  const { t } = useTranslation('tools');
  // Desktop-first: the miniature is a TRUE-TO-SCALE render of the published
  // desktop page (UI-gap pass 2026-07-20: the shell used to be squeezed into
  // the ~27rem column — a crushed rendering matching NO real surface).
  const [view, setView] = useState<PreviewView>('desktop');

  const mdFallback = (
    <Textarea readOnly rows={20} value={markdown} className="font-mono text-xs" data-testid="blog-draft-md-fallback" />
  );

  const views: { id: PreviewView; icon: typeof Monitor; label: string }[] = [
    { id: 'desktop', icon: Monitor, label: t('blog_writer.preview_desktop', { defaultValue: 'Desktop' }) },
    { id: 'mobile', icon: Smartphone, label: t('blog_writer.preview_mobile', { defaultValue: 'Mobile' }) },
    { id: 'markdown', icon: FileText, label: t('blog_writer.preview_markdown', { defaultValue: 'Markdown' }) },
  ];

  return (
    <Card data-testid="blog-draft-preview">
      <CardHeader className="space-y-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-inset ring-primary/20">
            <Eye className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <CardTitle className="text-lg">
              {t('blog_writer.preview_section_heading', { defaultValue: 'Preview — how your post will look' })}
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              {t('blog_writer.preview_section_hint', {
                defaultValue: 'A live, themed preview of the published reader — updates as you edit above.',
              })}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Segmented device/source toggle. */}
          <div
            className="inline-flex items-center gap-0.5 rounded-lg border bg-muted/40 p-0.5"
            role="tablist"
            aria-label={t('blog_writer.preview_view_label', { defaultValue: 'Preview mode' })}
          >
            {views.map(({ id, icon: ViewIcon, label }) => (
              <Button
                key={id}
                role="tab"
                aria-selected={view === id}
                variant={view === id ? 'secondary' : 'ghost'}
                size="sm"
                className="h-7 gap-1.5 px-2.5 text-xs"
                onClick={() => setView(id)}
                data-testid={`blog-preview-view-${id}`}
              >
                <ViewIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {label}
              </Button>
            ))}
          </div>
          {/* Full-size preview — the 1:1 pixel check before publishing. */}
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm" className="h-7 gap-1.5 px-2.5 text-xs" data-testid="blog-preview-full">
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t('blog_writer.preview_full', { defaultValue: 'Full preview' })}
              </Button>
            </DialogTrigger>
            <DialogContent className="h-[92vh] w-[min(1200px,96vw)] max-w-none overflow-hidden p-0 sm:max-w-none">
              <DialogHeader className="border-b px-4 py-3">
                <DialogTitle className="text-sm font-medium">
                  {t('blog_writer.preview_full_title', { defaultValue: 'Full preview — actual size' })}
                </DialogTitle>
              </DialogHeader>
              <div className="h-full overflow-y-auto overscroll-contain px-0 pb-16">
                <ErrorBoundary fallback={mdFallback}>
                  <div className="mx-auto" style={{ maxWidth: PREVIEW_DESKTOP_W }}>
                    <BlogPreviewShell markdown={markdown} />
                  </div>
                </ErrorBoundary>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </CardHeader>
      <CardContent>
        {view === 'markdown' ? (
          <Textarea readOnly rows={20} value={markdown} className="font-mono text-xs" data-testid="blog-draft-md" />
        ) : (
          // Backstop: a render error in the themed shell (theme/font application)
          // must never take down the editor page — fall back to the raw markdown.
          <ErrorBoundary fallback={mdFallback}>
            {view === 'desktop' ? (
              <ScaledPreviewCanvas
                width={PREVIEW_DESKTOP_W}
                className="max-h-[70vh] overflow-y-auto rounded-xl border shadow-sm"
              >
                <BlogPreviewShell markdown={markdown} />
              </ScaledPreviewCanvas>
            ) : (
              <div className="mx-auto w-full" style={{ maxWidth: PREVIEW_MOBILE_W }}>
                <ScaledPreviewCanvas
                  width={PREVIEW_MOBILE_W}
                  className="max-h-[70vh] overflow-y-auto rounded-[1.25rem] border-4 border-foreground/10 shadow-sm"
                >
                  <BlogPreviewShell markdown={markdown} />
                </ScaledPreviewCanvas>
              </div>
            )}
          </ErrorBoundary>
        )}
      </CardContent>
    </Card>
  );
}

// ── Images (Unsplash slots — parallel side track, never blocks the draft) ─────

interface BlogImagesPanelProps {
  status: BlogImagesStatus;
  slots: BlogImageSlot[];
  selections: Record<number, BlogImageSelection>;
  /** Section headings by id, for the slot labels. */
  sectionHeadings: Record<string, string>;
  onSwap: (slotIndex: number, direction: 1 | -1) => void;
  onToggle: (slotIndex: number) => void;
}

function BlogImagesPanel({ status, slots, selections, sectionHeadings, onSwap, onToggle }: BlogImagesPanelProps) {
  const { t } = useTranslation('tools');
  if (status === 'idle' || status === 'unavailable') return null;

  return (
    <Card data-testid="blog-images">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2 text-lg">
          <ImageIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          {t('blog_writer.images_heading', { defaultValue: 'Images' })}
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          {t('blog_writer.images_description', {
            defaultValue: 'Free Unsplash photos matched to your post — each embeds with its author credit.',
          })}
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {status === 'loading' ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="blog-images-loading">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            {t('blog_writer.images_loading', { defaultValue: 'Finding matching photos on Unsplash…' })}
          </p>
        ) : null}
        {status === 'error' ? (
          <p className="text-sm text-muted-foreground" data-testid="blog-images-error">
            {t('blog_writer.images_unavailable_note', {
              defaultValue: 'Image search is unavailable right now — your draft ships without photos.',
            })}
          </p>
        ) : null}
        {status === 'ready' && slots.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="blog-images-empty">
            {t('blog_writer.images_none', { defaultValue: 'No matching photos found for this topic.' })}
          </p>
        ) : null}
        {status === 'ready'
          ? slots.map((slot, i) => {
              const selection = selections[i];
              if (!selection) return null;
              const image = slot.candidates[selection.candidateIndex];
              if (!image) return null;
              const slotLabel =
                slot.sectionId === null
                  ? t('blog_writer.images_hero_label', { defaultValue: 'Cover image' })
                  : (sectionHeadings[slot.sectionId] ?? slot.sectionId);
              return (
                <div
                  key={`${slot.sectionId ?? 'hero'}`}
                  className={`flex flex-wrap items-center gap-3 rounded-md border border-border p-3 ${selection.included ? '' : 'opacity-50'}`}
                  data-testid={`blog-image-slot-${i}`}
                >
                  <img
                    src={image.thumbUrl}
                    alt={slot.alt}
                    width={96}
                    height={64}
                    loading="lazy"
                    className="h-16 w-24 shrink-0 rounded object-cover"
                    style={image.color ? { backgroundColor: image.color } : undefined}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="truncate text-sm font-medium">{slotLabel}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {t('blog_writer.image_attribution_prefix', { defaultValue: 'Photo by' })}{' '}
                      <a
                        href={image.authorUrl}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="underline underline-offset-2 hover:text-foreground"
                      >
                        {image.authorName}
                      </a>{' '}
                      {t('blog_writer.image_attribution_on', { defaultValue: 'on' })}{' '}
                      <a
                        href={image.photoUrl}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="underline underline-offset-2 hover:text-foreground"
                      >
                        Unsplash
                      </a>
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onSwap(i, -1)}
                      disabled={slot.candidates.length < 2}
                      aria-label={t('blog_writer.image_prev', { defaultValue: 'Previous photo option' })}
                      data-testid={`blog-image-prev-${i}`}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {selection.candidateIndex + 1}/{slot.candidates.length}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onSwap(i, 1)}
                      disabled={slot.candidates.length < 2}
                      aria-label={t('blog_writer.image_next', { defaultValue: 'Next photo option' })}
                      data-testid={`blog-image-next-${i}`}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onToggle(i)}
                      className="gap-1.5"
                      data-testid={`blog-image-toggle-${i}`}
                    >
                      {selection.included ? (
                        <ImageOff className="h-3.5 w-3.5" />
                      ) : (
                        <ImageIcon className="h-3.5 w-3.5" />
                      )}
                      {selection.included
                        ? t('blog_writer.image_exclude', { defaultValue: 'Exclude' })
                        : t('blog_writer.image_include', { defaultValue: 'Include' })}
                    </Button>
                  </div>
                </div>
              );
            })
          : null}
      </CardContent>
    </Card>
  );
}

// ── Step 6: audit ──────────────────────────────────────────────────────────────

interface AuditPanelProps {
  audit: BlogAuditResult;
  draftMarkdown: string;
  onBackToDraft: () => void;
}

function AuditPanel({ audit, draftMarkdown, onBackToDraft }: AuditPanelProps) {
  const { t } = useTranslation('tools');
  const detector = isDetectorV2Result(audit.detector) ? audit.detector : null;
  const { claimsChecked, claimsWithSource, uncited } = audit.citationCoverage;

  return (
    <Card data-testid="blog-audit">
      <CardHeader>
        <CardTitle className="text-lg">{t('blog_writer.audit_heading', { defaultValue: 'Audit' })}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">{t('blog_writer.coverage_heading', { defaultValue: 'Citation coverage' })}</h3>
          {claimsChecked === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t('blog_writer.coverage_none', { defaultValue: 'No checkable claims were found in the draft.' })}
            </p>
          ) : (
            <p className="text-sm" data-testid="blog-coverage-summary">
              {t('blog_writer.coverage_summary', {
                withSource: claimsWithSource,
                checked: claimsChecked,
                defaultValue: '{withSource} of {checked} checkable claims have a source.',
              })}
            </p>
          )}
          {uncited.length > 0 ? (
            <div className="space-y-1">
              <h4 className="text-xs font-semibold text-muted-foreground">
                {t('blog_writer.uncited_heading', { defaultValue: 'Uncited claims' })}
              </h4>
              <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="blog-uncited">
                {uncited.map((claim) => (
                  <li key={claim}>{claim}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        {audit.suggestions.length > 0 ? (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">{t('blog_writer.suggestions_heading', { defaultValue: 'Suggestions' })}</h3>
            <ul className="space-y-2" data-testid="blog-suggestions">
              {audit.suggestions.map((s) => (
                <li key={s.message} className="flex items-start gap-2 text-sm">
                  <Badge variant={s.severity === 'warn' ? 'destructive' : 'secondary'}>
                    {s.severity === 'warn'
                      ? t('blog_writer.severity_warn', { defaultValue: 'Warning' })
                      : t('blog_writer.severity_info', { defaultValue: 'Info' })}
                  </Badge>
                  <span>{s.message}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="space-y-2">
          <h3 className="text-sm font-semibold">{t('blog_writer.detector_heading', { defaultValue: 'AI-likelihood signal' })}</h3>
          {detector ? (
            <DetectionResult result={detector} inputText={draftMarkdown} />
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="blog-detector-unavailable">
              {t('blog_writer.detector_unavailable', {
                defaultValue: 'The detector signal was unavailable for this run.',
              })}
            </p>
          )}
        </div>

        {audit.stylometrics ? (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">{t('blog_writer.stylometrics_heading', { defaultValue: 'Style signals' })}</h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="blog-stylometrics">
              {Object.entries(audit.stylometrics).map(([key, value]) => (
                <div key={key} className="rounded-md border p-2">
                  <p className="truncate text-xs text-muted-foreground">{key}</p>
                  <p className="text-sm font-semibold">{Number.isFinite(value) ? value.toFixed(2) : String(value)}</p>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <Alert>
          <AlertDescription data-testid="blog-audit-caveat">
            {t('blog_writer.audit_caveat', {
              defaultValue:
                'Automated checks only: citation coverage maps claims to the sources the research actually found, and detector signals are probabilistic — verify important claims yourself before publishing.',
            })}
          </AlertDescription>
        </Alert>

        <Button variant="outline" onClick={onBackToDraft} className="gap-2" data-testid="blog-back-draft">
          <ArrowLeft className="h-4 w-4" />
          {t('blog_writer.back_to_draft', { defaultValue: 'Back to draft' })}
        </Button>
      </CardContent>
    </Card>
  );
}

// ── Flow orchestration ─────────────────────────────────────────────────────────

interface BlogWriterFlowProps {
  toolFullSlug: string;
}

function BlogWriterFlow({ toolFullSlug }: BlogWriterFlowProps) {
  const { t } = useTranslation('tools');
  const { state, dispatch } = useBlogWriter();
  const { name: planName } = usePlan();
  const abortRef = useRef<AbortController | null>(null);
  // Track C §1 — server-draft autosave + resume (silently off until Track B).
  const persistence = useBlogDraftPersistence();

  const fail = useCallback(
    (e: unknown) => {
      const code = e instanceof BlogPhaseError ? e.code : 'UNKNOWN';
      const message = e instanceof Error ? e.message : 'unexpected error';
      dispatch({ type: 'PHASE_ERROR', code, message });
    },
    [dispatch],
  );

  // Generation timeline (blog-pillars §4): the page appends a stageLog row on
  // each phase CALL and closes it on the RESULT. The reducer stays pure —
  // Date.now() rides in on the action.
  const logStart = useCallback(
    (phase: BlogStagePhase, sectionId?: string | null) => {
      dispatch({ type: 'STAGE_LOG_START', phase, sectionId: sectionId ?? null, at: Date.now() });
    },
    [dispatch],
  );
  const logEnd = useCallback(
    (phase: BlogStagePhase, status: 'done' | 'failed', sectionId?: string | null) => {
      dispatch({ type: 'STAGE_LOG_END', phase, sectionId: sectionId ?? null, status, at: Date.now() });
    },
    [dispatch],
  );

  // Phase 1 — research.
  const runResearch = useCallback(
    async (form: BlogTopicFormData) => {
      const options: BlogOptions = {
        audience: form.audience,
        tone: form.tone,
        targetWords: form.targetWords,
      };
      dispatch({ type: 'RESEARCH_START', topic: form.topic, options });
      logStart('research');
      try {
        const data = await postBlogPhase('research', {
          topic: form.topic,
          ...(form.audience ? { audience: form.audience } : {}),
          ...(form.tone ? { tone: form.tone } : {}),
        });
        if (!isBlogResearchResult(data)) {
          throw new BlogPhaseError('BACKEND_ERROR', 'Unexpected research response shape.');
        }
        logEnd('research', 'done');
        dispatch({ type: 'RESEARCH_SUCCESS', research: data });
      } catch (e) {
        logEnd('research', 'failed');
        fail(e);
      }
    },
    [dispatch, fail, logEnd, logStart],
  );

  // Phase 2 — outline.
  const runOutline = useCallback(async () => {
    if (!state.research) return;
    dispatch({ type: 'OUTLINE_START' });
    logStart('outline');
    try {
      const data = await postBlogPhase('outline', {
        topic: state.topic,
        research: state.research,
        targetWords: state.options.targetWords,
      });
      if (!isBlogOutlineResult(data)) {
        throw new BlogPhaseError('BACKEND_ERROR', 'Unexpected outline response shape.');
      }
      logEnd('outline', 'done');
      dispatch({ type: 'OUTLINE_SUCCESS', outline: data });
    } catch (e) {
      logEnd('outline', 'failed');
      fail(e);
    }
  }, [dispatch, fail, logEnd, logStart, state.options.targetWords, state.research, state.topic]);

  // Images side-track — kicked off in parallel with writing. Photos come from
  // Unsplash search on the Worker; a 501 (no key) or any failure only hides
  // the panel — the draft is NEVER blocked on images.
  const fetchImages = useCallback(async () => {
    const outline = state.outline;
    if (!outline) return;
    dispatch({ type: 'IMAGES_START' });
    logStart('images');
    try {
      // Tier A custom drafts have no research topic — fall back to the title so
      // the Unsplash query still has something to search on.
      const data = await postBlogPhase('images', { topic: state.topic || outline.title, outline });
      if (!isBlogImagesResult(data)) {
        throw new BlogPhaseError('BACKEND_ERROR', 'Unexpected images response shape.');
      }
      logEnd('images', 'done');
      dispatch({ type: 'IMAGES_SUCCESS', slots: data.slots });
    } catch (e) {
      if (e instanceof BlogPhaseError && e.code === 'NOT_IMPLEMENTED') {
        // Unavailable ≠ retryable failure — the backend has no Unsplash key,
        // so the timeline shows 'done' (the stage settled) instead of
        // offering a Re-run that can only fail again.
        logEnd('images', 'done');
        dispatch({ type: 'IMAGES_UNAVAILABLE' });
        return;
      }
      console.warn('[blog] images side-track failed:', e);
      logEnd('images', 'failed');
      dispatch({ type: 'IMAGES_ERROR' });
    }
  }, [dispatch, logEnd, logStart, state.outline, state.topic]);

  // Unsplash API-terms compliance: register the "download" of each photo the
  // draft actually USES — fired ONCE per draft when the user moves on with it
  // (audit / copy / export). Search alone never tracks; failure is silent.
  const trackImages = useCallback(() => {
    if (state.imagesTracked) return;
    const included = includedBlogImages(state);
    if (included.length === 0) return;
    dispatch({ type: 'IMAGES_TRACKED' });
    void backendFetch('/api/ai/blog/images/track', {
      method: 'POST',
      jsonBody: { downloadLocations: included.map((inc) => inc.image.downloadLocation) },
    }).catch((e) => console.warn('[blog] image download tracking failed:', e));
  }, [dispatch, state]);

  // Phase 3 — sequential section writing (abortable).
  const runWrite = useCallback(async () => {
    const outline = state.outline;
    const research = state.research;
    if (!outline || !research) return;

    const controller = new AbortController();
    abortRef.current = controller;
    dispatch({ type: 'WRITE_START' });
    // Photos load while the sections write — both consume the same outline.
    void fetchImages();

    const written: Record<string, string> = {};
    let currentSectionId: string | null = null;
    try {
      for (let i = 0; i < outline.sections.length; i += 1) {
        dispatch({ type: 'WRITE_SECTION_START', index: i });
        const section = outline.sections[i];
        if (!section) continue; // defensive — noUncheckedIndexedAccess
        currentSectionId = section.id;
        logStart('write_section', section.id);
        const priorMarkdown = assembleDraftMarkdown(outline, written);
        const tail = priorMarkdown.slice(-BLOG_PRIOR_TAIL_MAX);
        const data = await postBlogPhase(
          'write',
          {
            outline,
            research,
            sectionId: section.id,
            ...(tail ? { priorSectionsMarkdown: tail } : {}),
            ...(state.options.tone ? { tone: state.options.tone } : {}),
          },
          controller.signal,
        );
        if (!isBlogWriteResult(data)) {
          throw new BlogPhaseError('BACKEND_ERROR', 'Unexpected write response shape.');
        }
        written[section.id] = data.markdown;
        logEnd('write_section', 'done', section.id);
        dispatch({ type: 'SECTION_WRITTEN', sectionId: section.id, markdown: data.markdown });
      }
      dispatch({ type: 'WRITE_DONE' });
      // ONE compact history/share snapshot per completed draft.
      recordToolRun(toolFullSlug, {
        title: outline.title,
        inputSnapshot: {
          topic: state.topic,
          audience: state.options.audience,
          tone: state.options.tone,
          targetWords: state.options.targetWords,
        },
        outputSnapshot: {
          title: outline.title,
          sections: outline.sections.length,
          characters: assembleDraftMarkdown(outline, written).length,
        },
      });
    } catch (e) {
      if (currentSectionId !== null) logEnd('write_section', 'failed', currentSectionId);
      if (e instanceof DOMException && e.name === 'AbortError') {
        dispatch({ type: 'WRITE_CANCELLED' });
        return;
      }
      fail(e);
    } finally {
      abortRef.current = null;
    }
  }, [dispatch, fail, fetchImages, logEnd, logStart, state.options, state.outline, state.research, state.topic, toolFullSlug]);

  // ── Autopilot (site-audit batch): "type a topic → get a finished post". ──────
  // The default submit runs the WHOLE chain hands-free: each phase-success
  // advances straight into the next phase instead of parking on a review
  // screen. Any error, cancel, or reset drops back to manual control — the
  // author is never trapped in the chain. The guided path sets auto:false and
  // behaves exactly as before.
  const [autopilot, setAutopilot] = useState(false);
  const handleTopicSubmit = useCallback(
    (data: BlogTopicFormData, opts: { auto: boolean }) => {
      setAutopilot(opts.auto);
      void runResearch(data);
    },
    [runResearch],
  );
  useEffect(() => {
    if (!autopilot) return;
    // Each run* dispatches its *_START synchronously, so the phase leaves the
    // *_ready state before this effect can re-fire — no double-calls.
    if (state.phase === 'research_ready') void runOutline();
    else if (state.phase === 'outline_ready') void runWrite();
    else if (state.phase === 'draft_ready' || state.phase === 'audited') setAutopilot(false);
    else if (state.phase === 'error' || state.phase === 'idle' || state.phase === 'custom') setAutopilot(false);
  }, [autopilot, state.phase, runOutline, runWrite]);

  // Timeline re-run of a FAILED write (blog-pillars §4): finish only the
  // MISSING sections — already-written work is kept (charge-on-success means
  // the retry costs nothing until a section lands). Mirrors runWrite minus
  // the sectionsMarkdown reset.
  const resumeWrite = useCallback(async () => {
    const outline = state.outline;
    const research = state.research;
    if (!outline || !research) return;

    const controller = new AbortController();
    abortRef.current = controller;
    dispatch({ type: 'WRITE_RESUME' });

    const written: Record<string, string> = { ...state.sectionsMarkdown };
    let currentSectionId: string | null = null;
    try {
      for (let i = 0; i < outline.sections.length; i += 1) {
        const section = outline.sections[i];
        if (!section || written[section.id]) continue;
        dispatch({ type: 'WRITE_SECTION_START', index: i });
        currentSectionId = section.id;
        logStart('write_section', section.id);
        // Continuity tail from the sections BEFORE this one (SectionTools'
        // priorTail contract — resume must not feed later text backwards).
        const before = outline.sections.slice(0, i);
        const partial: Record<string, string> = {};
        for (const s of before) if (written[s.id]) partial[s.id] = written[s.id] as string;
        const tail = assembleDraftMarkdown({ ...outline, sections: before }, partial).slice(-BLOG_PRIOR_TAIL_MAX);
        const data = await postBlogPhase(
          'write',
          {
            outline,
            research,
            sectionId: section.id,
            ...(tail ? { priorSectionsMarkdown: tail } : {}),
            ...(state.options.tone ? { tone: state.options.tone } : {}),
          },
          controller.signal,
        );
        if (!isBlogWriteResult(data)) {
          throw new BlogPhaseError('BACKEND_ERROR', 'Unexpected write response shape.');
        }
        written[section.id] = data.markdown;
        logEnd('write_section', 'done', section.id);
        dispatch({ type: 'SECTION_WRITTEN', sectionId: section.id, markdown: data.markdown });
      }
      dispatch({ type: 'WRITE_DONE' });
      recordToolRun(toolFullSlug, {
        title: outline.title,
        inputSnapshot: {
          topic: state.topic,
          audience: state.options.audience,
          tone: state.options.tone,
          targetWords: state.options.targetWords,
        },
        outputSnapshot: {
          title: outline.title,
          sections: outline.sections.length,
          characters: assembleDraftMarkdown(outline, written).length,
        },
      });
    } catch (e) {
      if (currentSectionId !== null) logEnd('write_section', 'failed', currentSectionId);
      if (e instanceof DOMException && e.name === 'AbortError') {
        dispatch({ type: 'WRITE_CANCELLED' });
        return;
      }
      fail(e);
    } finally {
      abortRef.current = null;
    }
  }, [dispatch, fail, logEnd, logStart, state.options, state.outline, state.research, state.sectionsMarkdown, state.topic, toolFullSlug]);

  const cancelWrite = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  // Phase 4 — audit (runs on the SAME assembled markdown the user sees,
  // images included — moving on with the draft also fires the tracking ping).
  const runAudit = useCallback(async () => {
    const outline = state.outline;
    if (!outline) return;
    trackImages();
    dispatch({ type: 'AUDIT_START' });
    logStart('audit');
    try {
      const markdown = assembleDraftMarkdown(outline, state.sectionsMarkdown, includedBlogImages(state));
      const data = await postBlogPhase('audit', { markdown, research: state.research ?? undefined });
      if (!isBlogAuditResult(data)) {
        throw new BlogPhaseError('BACKEND_ERROR', 'Unexpected audit response shape.');
      }
      logEnd('audit', 'done');
      dispatch({ type: 'AUDIT_SUCCESS', audit: data });
    } catch (e) {
      logEnd('audit', 'failed');
      fail(e);
    }
  }, [dispatch, fail, logEnd, logStart, state, trackImages]);

  const dismissError = useCallback(() => dispatch({ type: 'DISMISS_ERROR' }), [dispatch]);

  // Timeline Re-run — re-invoke EXACTLY the failed entry's phase (write
  // resumes only the missing sections; research restarts the pipeline with
  // the same topic/options, which is the research phase's semantic).
  const rerunStage = useCallback(
    (entry: BlogStageLogEntry) => {
      switch (entry.phase) {
        case 'research':
          void runResearch({
            topic: state.topic,
            audience: state.options.audience,
            tone: state.options.tone,
            targetWords: state.options.targetWords,
          });
          break;
        case 'outline':
          void runOutline();
          break;
        case 'write_section':
          void resumeWrite();
          break;
        case 'audit':
          void runAudit();
          break;
        case 'images':
          void fetchImages();
          break;
      }
    },
    [fetchImages, resumeWrite, runAudit, runOutline, runResearch, state.options, state.topic],
  );

  const { phase } = state;
  const draftMarkdown = state.outline
    ? assembleDraftMarkdown(state.outline, state.sectionsMarkdown, includedBlogImages(state))
    : '';
  const sectionHeadings: Record<string, string> = {};
  for (const s of state.outline?.sections ?? []) sectionHeadings[s.id] = s.heading;
  const writtenCount = Object.keys(state.sectionsMarkdown).length;
  // A mid-write failure: keep the progress panel up (with the failed chip)
  // under the error alert so the user can see exactly which section stopped.
  const failedMidWrite =
    phase === 'error' &&
    state.outline !== null &&
    writtenCount > 0 &&
    writtenCount < state.outline.sections.length;

  return (
    <div className="space-y-6" data-blog-writer="">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* The AI stepper is meaningless for the blank-editor (Tier A/C) drafts. */}
        {isBlankEditorMode(state.entryMode) ? <span /> : <PhaseStepper phase={phase} />}
        <div className="flex items-center gap-3">
          {state.autosave === 'saving' || state.autosave === 'saved' || state.autosave === 'error' ? (
            <p className="text-xs text-muted-foreground" aria-live="polite" data-testid="blog-autosave">
              {state.autosave === 'saving'
                ? t('blog_writer.autosave_saving', { defaultValue: 'Saving…' })
                : state.autosave === 'saved'
                  ? t('blog_writer.autosave_saved', { defaultValue: 'Saved' })
                  : t('blog_writer.autosave_error', {
                      defaultValue: 'Autosave failed — your work stays in this tab.',
                    })}
            </p>
          ) : null}
          <Button asChild variant="outline" size="sm" className="gap-1.5" data-testid="blog-my-posts-link">
            <Link to="/tools/ai/ai-blog-writer/posts">
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              {t('blog_writer.myposts_link', { defaultValue: 'My posts' })}
            </Link>
          </Button>
        </div>
      </div>

      {phase === 'error' && state.error ? (
        <BlogErrorPanel
          errorCode={state.error.code}
          errorMessage={state.error.message}
          planName={planName}
          onDismiss={dismissError}
        />
      ) : null}

      {/* Generation timeline (blog-pillars §4): per-stage status + duration,
          Re-run on failed rows. Collapsible; hidden until the first stage. */}
      <GenerationTimeline
        entries={state.stageLog}
        sectionHeadings={sectionHeadings}
        busy={phase === 'researching' || phase === 'outlining' || phase === 'writing' || phase === 'auditing'}
        onRerun={rerunStage}
      />

      {/* LOUD loading state while an existing post hydrates (My-posts "Edit" /
          ?post= deep link). Previously the resume fetch ran silently — the
          editor "suddenly appeared" seconds later with no cue. */}
      {persistence.resuming ? (
        <Card data-testid="blog-resume-loading">
          <CardContent className="flex items-center gap-3 py-8">
            <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
            <div>
              <p className="text-sm font-medium">
                {t('blog_writer.resume_loading_title', { defaultValue: 'Opening your post…' })}
              </p>
              <p className="text-xs text-muted-foreground">
                {t('blog_writer.resume_loading_body', {
                  defaultValue: 'Loading the draft, sections, and settings — a few seconds.',
                })}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {phase === 'idle' && persistence.resumeCandidate ? (
        <ResumeDraftCard
          draft={persistence.resumeCandidate}
          resuming={persistence.resuming}
          onContinue={persistence.resumeDraft}
          onDismiss={persistence.dismissResume}
        />
      ) : null}

      {/* Tier A entry fork: shown at idle until the user picks a path. */}
      {phase === 'idle' && state.entryMode === null && !persistence.resuming ? (
        <BlogEntryChoice
          onChooseAI={() => dispatch({ type: 'CHOOSE_AI' })}
          onChooseCustom={() => dispatch({ type: 'START_CUSTOM' })}
          onChooseBlock={() => dispatch({ type: 'START_BLOCK' })}
        />
      ) : null}

      {(phase === 'idle' && state.entryMode === 'ai') ||
      phase === 'researching' ||
      (phase === 'error' && !state.research) ? (
        <TopicForm
          toolFullSlug={toolFullSlug}
          busy={phase === 'researching'}
          defaults={{ topic: state.topic, options: state.options }}
          onSubmit={handleTopicSubmit}
        />
      ) : null}

      {/* Tier A blank editor (bring-your-own writing, Markdown). */}
      {phase === 'custom' && state.entryMode === 'custom' && state.outline ? (
        <CustomBlogEditor
          title={state.outline.title}
          markdown={state.sectionsMarkdown[BLOG_CUSTOM_SECTION_ID] ?? ''}
          onTitleChange={(title) => {
            if (state.outline) dispatch({ type: 'OUTLINE_EDIT', outline: { ...state.outline, title } });
          }}
          onBodyChange={(markdown) =>
            dispatch({ type: 'SECTION_WRITTEN', sectionId: BLOG_CUSTOM_SECTION_ID, markdown })
          }
          onFindImages={() => void fetchImages()}
          imagesBusy={state.imagesStatus === 'loading'}
          onStartOver={() => dispatch({ type: 'RESET' })}
        />
      ) : null}

      {/* Tier C block editor (Batch 4) — lazy-loaded; shares the SAME storage,
          autosave, and publish path as Tier A. On chunk-load failure it drops
          the author into the Markdown editor via SWITCH_EDITOR_SURFACE. */}
      {phase === 'custom' && state.entryMode === 'block' && state.outline ? (
        <BlockEditorMount
          title={state.outline.title}
          markdown={state.sectionsMarkdown[BLOG_CUSTOM_SECTION_ID] ?? ''}
          onTitleChange={(title) => {
            if (state.outline) dispatch({ type: 'OUTLINE_EDIT', outline: { ...state.outline, title } });
          }}
          onBodyChange={(markdown) =>
            dispatch({ type: 'SECTION_WRITTEN', sectionId: BLOG_CUSTOM_SECTION_ID, markdown })
          }
          onFindImages={() => void fetchImages()}
          imagesBusy={state.imagesStatus === 'loading'}
          onStartOver={() => dispatch({ type: 'RESET' })}
          onSwitchToMarkdown={() => dispatch({ type: 'SWITCH_EDITOR_SURFACE', mode: 'custom' })}
        />
      ) : null}

      {/* Autopilot progress card — replaces the review screens while the chain
          runs so nothing flashes or asks for a click. Research/outline stay
          fully editable afterwards in the finalize workspace. */}
      {autopilot && (phase === 'research_ready' || phase === 'outlining' || phase === 'outline_ready') ? (
        <Card data-testid="blog-autopilot-card">
          <CardContent className="flex items-center gap-3 py-6">
            <Loader2 className="h-5 w-5 shrink-0 animate-spin text-primary" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="text-sm font-medium" aria-live="polite">
                {phase === 'outline_ready'
                  ? t('blog_writer.autopilot_writing', { defaultValue: 'Outline ready — writing your sections…' })
                  : t('blog_writer.autopilot_outlining', { defaultValue: 'Research done — building the outline…' })}
              </p>
              <p className="text-xs text-muted-foreground">
                {t('blog_writer.autopilot_hint', {
                  defaultValue: 'Hands-free draft in progress. You can edit everything once it lands.',
                })}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {!autopilot && (phase === 'research_ready' || phase === 'outlining') && state.research ? (
        <ResearchReview
          research={state.research}
          busy={phase === 'outlining'}
          onBack={() => dispatch({ type: 'BACK_TO', phase: 'idle' })}
          onContinue={runOutline}
        />
      ) : null}

      {/* A resumed half-written draft (tab closed / session expired mid-write)
          keeps its landed sections: onWrite finishes the missing ones instead
          of re-generating — and re-paying for — the lot. */}
      {!autopilot && phase === 'outline_ready' && state.outline ? (
        <OutlineEditor
          outline={state.outline}
          onEdit={(outline) => dispatch({ type: 'OUTLINE_EDIT', outline })}
          onBack={() => dispatch({ type: 'BACK_TO', phase: 'research_ready' })}
          onWrite={writtenCount > 0 ? resumeWrite : runWrite}
        />
      ) : null}

      {(phase === 'writing' || failedMidWrite) && state.outline ? (
        <WritingProgress
          outline={state.outline}
          writingSectionIndex={state.writingSectionIndex}
          sectionsMarkdown={state.sectionsMarkdown}
          failed={failedMidWrite}
          onCancel={cancelWrite}
        />
      ) : null}

      {phase === 'writing' && state.outline ? (
        <LiveDraftPreview markdown={draftMarkdown} writing />
      ) : null}

      {phase === 'writing' || phase === 'draft_ready' || phase === 'auditing' || phase === 'audited' || phase === 'custom' ? (
        <BlogImagesPanel
          status={state.imagesStatus}
          slots={state.imageSlots}
          selections={state.imageSelections}
          sectionHeadings={sectionHeadings}
          onSwap={(slotIndex, direction) => dispatch({ type: 'IMAGE_SWAP', slotIndex, direction })}
          onToggle={(slotIndex) => dispatch({ type: 'IMAGE_TOGGLE', slotIndex })}
        />
      ) : null}

      {/* No-bound-draft fallback (persistence off/unavailable): the draft
          panels still render full-width so the tool works exactly as before
          Track B — only the publish-time grid needs a server draft. */}
      {state.draftId === null ? (
        <>
          {(phase === 'draft_ready' || phase === 'auditing') && state.outline ? (
            <DraftPanel
              markdown={draftMarkdown}
              title={state.outline.title}
              busy={phase === 'auditing'}
              draftId={state.draftId}
              onBackToOutline={() => dispatch({ type: 'BACK_TO', phase: 'outline_ready' })}
              onAudit={runAudit}
              onUse={trackImages}
            />
          ) : null}
          {phase === 'draft_ready' && state.outline && state.research ? (
            <SectionTools
              outline={state.outline}
              research={state.research}
              tone={state.options.tone}
              sectionsMarkdown={state.sectionsMarkdown}
              onReplaceSection={(sectionId, markdown) =>
                dispatch({ type: 'SECTION_WRITTEN', sectionId, markdown })
              }
            />
          ) : null}
          {phase === 'audited' && state.audit ? (
            <AuditPanel
              audit={state.audit}
              draftMarkdown={draftMarkdown}
              onBackToDraft={() => dispatch({ type: 'BACK_TO', phase: 'draft_ready' })}
            />
          ) : null}
        </>
      ) : null}

      {/* ── Finalize + publish workspace ──────────────────────────────────
          ONE two-column surface for everything after the draft lands (UI-gap
          pass 2026-07-20: the draft/section/image panels used to stack
          full-width ABOVE this grid, pushing the preview below the fold; and
          the grid vanished during 'auditing', so clicking Audit made the
          whole workspace flicker away and back). Left: every editing panel
          in work order — draft → audit → sections → images → identity →
          targeting → appearance → FAQ → publish. Right: the STICKY live
          preview, beside the panels from the first scroll. Below xl it
          stacks in the natural edit-then-preview order. */}
      {(phase === 'draft_ready' || phase === 'auditing' || phase === 'audited' || phase === 'custom') &&
      state.outline &&
      state.draftId !== null ? (
        <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] xl:items-start xl:gap-6">
          <div className="min-w-0 space-y-6">
            {(phase === 'draft_ready' || phase === 'auditing') ? (
              <DraftPanel
                markdown={draftMarkdown}
                title={state.outline.title}
                busy={phase === 'auditing'}
                draftId={state.draftId}
                onBackToOutline={() => dispatch({ type: 'BACK_TO', phase: 'outline_ready' })}
                onAudit={runAudit}
                onUse={trackImages}
              />
            ) : null}
            {phase === 'audited' && state.audit ? (
              <AuditPanel
                audit={state.audit}
                draftMarkdown={draftMarkdown}
                onBackToDraft={() => dispatch({ type: 'BACK_TO', phase: 'draft_ready' })}
              />
            ) : null}
            {phase === 'draft_ready' && state.research ? (
              <SectionTools
                outline={state.outline}
                research={state.research}
                tone={state.options.tone}
                sectionsMarkdown={state.sectionsMarkdown}
                onReplaceSection={(sectionId, markdown) =>
                  dispatch({ type: 'SECTION_WRITTEN', sectionId, markdown })
                }
              />
            ) : null}
            {/* Image source studio (Unsplash / AI / your image). */}
            {phase !== 'auditing' ? (
              <BlogImageStudio
                onFindImages={() => void fetchImages()}
                imagesBusy={state.imagesStatus === 'loading'}
              />
            ) : null}
            {/* Author-name claim (Track C2): self-hides unless the signed-in
                user has no username yet. Own Suspense — route-lazy namespace. */}
            <Suspense fallback={null}>
              <UsernameClaim />
            </Suspense>
            {/* Targeting (P2): content-type + audience override. */}
            <TargetingPanel />
            {/* AEO/GEO preview (P2): read-only "how engines see this". */}
            <AeoGeoPreview />
            {/* Appearance (P3): theme + layout + reader-mode picker. */}
            <AppearancePanel />
            {/* FAQ (→ FAQPage markup): editable Q&A, all entry modes. */}
            <FaqEditor />
            <PublishPanel
              draftId={state.draftId}
              title={state.outline.title}
              published={state.published}
              scheduled={state.scheduled}
              saving={persistence.pendingSave}
              tags={state.tags}
              onTagsChange={(tags) => dispatch({ type: 'SET_TAGS', tags })}
              onPublished={({ slug, publicUrl }) => dispatch({ type: 'PUBLISH_SUCCESS', slug, publicUrl })}
              onUnpublished={() => dispatch({ type: 'UNPUBLISHED' })}
              onScheduled={({ slug, scheduledAt }) => dispatch({ type: 'SCHEDULE_SUCCESS', slug, scheduledAt })}
              onUnscheduled={() => dispatch({ type: 'UNSCHEDULED' })}
            />
          </div>
          {/* Sticky live preview — mirrors the published reader; repaints as
              the layout/theme/content changes. Own top offset clears the
              tool-shell header. Below xl it drops under the panels. */}
          <div className="mt-6 min-w-0 xl:mt-0 xl:sticky xl:top-6">
            <DraftPreviewSection markdown={draftMarkdown} />
          </div>
        </div>
      ) : null}

      {phase === 'idle' ? (
        <p className="text-sm text-muted-foreground" data-testid="blog-placeholder">
          {t('shell.output_placeholder', { defaultValue: 'Your result will appear here.' })}
        </p>
      ) : null}
    </div>
  );
}

// ── Page export ────────────────────────────────────────────────────────────────

export interface BlogWriterPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function BlogWriterPage({ category, tool }: BlogWriterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <BlogWriterProvider>
        <BlogWriterFlow toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
      </BlogWriterProvider>
    </ToolPageShell>
  );
}
