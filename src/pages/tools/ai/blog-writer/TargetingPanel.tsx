// TargetingPanel (P2-B) — content-type + audience targeting for the blog
// writer. Reads/writes `targeting` on the shared BlogWriterContext (autosaved +
// sent on PATCH by useBlogDraftPersistence; the Worker reads content_type +
// audience into the packager's schema.org type + writer constraints).
//
// Framing: the AI prefills "domain default" picks (auto). This panel lets the
// author OVERRIDE them; a reset affordance returns to the auto picks. Works in
// both AI-generate and custom-writing modes (targeting is mode-agnostic).
//
// Rendered alongside AppearancePanel/PublishPanel on the draft/audit/custom
// steps once a draft is bound.

import { useTranslation } from 'react-i18next';
import { RotateCcw, Sparkles, Target } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  BLOG_AUDIENCE_FIELD_MAX,
  BLOG_AUDIENCE_INTENTS,
  BLOG_EXPERTISE_LEVELS,
  isEmptyAudience,
  type BlogAudience,
  type BlogAudienceIntent,
  type BlogContentType,
} from '@/lib/schemas/blog';
import {
  BLOG_CONTENT_TYPE_GROUPS,
  BLOG_CONTENT_TYPES,
  getBlogContentType,
} from '@/lib/blog/content-types';
import { useBlogWriter } from './BlogWriterContext';

/** Radix <Select> forbids empty-string values — sentinel for "let AI decide". */
const AUTO = '__auto__';

export function TargetingPanel() {
  const { t } = useTranslation('tools');
  const { state, dispatch } = useBlogWriter();
  const { targeting } = state;
  const { contentType, audience, auto } = targeting;

  const selectedType = getBlogContentType(contentType);
  const overridden = !auto;

  const setAudience = (patch: Partial<BlogAudience>) =>
    dispatch({ type: 'SET_TARGETING', targeting: { audience: patch } });

  return (
    <Card data-testid="blog-targeting-panel" className="overflow-hidden">
      <div aria-hidden="true" className="h-1 w-full bg-gradient-to-r from-primary via-primary/40 to-transparent" />
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle className="flex items-center gap-2.5 text-lg">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-inset ring-primary/20">
            <Target className="h-4 w-4" aria-hidden="true" />
          </span>
          {t('blog_writer.targeting_heading', { defaultValue: 'Targeting' })}
        </CardTitle>
        {overridden ? (
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5"
            onClick={() => dispatch({ type: 'RESET_TARGETING' })}
            data-testid="blog-targeting-reset"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {t('blog_writer.targeting_reset', { defaultValue: 'Reset to auto' })}
          </Button>
        ) : (
          <Badge variant="secondary" className="gap-1" data-testid="blog-targeting-auto-badge">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            {t('blog_writer.targeting_auto', { defaultValue: 'Auto' })}
          </Badge>
        )}
      </CardHeader>
      <CardContent className="space-y-6">
        <p className="text-sm text-muted-foreground">
          {t('blog_writer.targeting_description', {
            defaultValue:
              'Fyxel picks a content type and audience automatically. Override them here to steer the structure, schema, and how search & AI engines read this post.',
          })}
        </p>

        {/* Content type */}
        <section className="space-y-2">
          <Label htmlFor="blog-content-type">
            {t('blog_writer.content_type_label', { defaultValue: 'Content type' })}
          </Label>
          <Select
            value={contentType ?? AUTO}
            onValueChange={(v) =>
              dispatch({
                type: 'SET_TARGETING',
                targeting: { contentType: v === AUTO ? null : (v as BlogContentType) },
              })
            }
          >
            <SelectTrigger id="blog-content-type" className="w-full" data-testid="blog-content-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-h-80">
              <SelectItem value={AUTO} data-testid="blog-content-type-auto">
                {t('blog_writer.content_type_auto', { defaultValue: 'Auto — let Fyxel decide' })}
              </SelectItem>
              {BLOG_CONTENT_TYPE_GROUPS.map((group) => (
                <SelectGroup key={group.id}>
                  <SelectLabel>{t(`blog_writer.${group.labelKey}`, { defaultValue: group.defaultLabel })}</SelectLabel>
                  {BLOG_CONTENT_TYPES.filter((c) => c.group === group.id).map((c) => (
                    <SelectItem key={c.id} value={c.id} data-testid={`blog-content-type-${c.id}`}>
                      {t(`blog_writer.${c.nameKey}`, { defaultValue: c.defaultName })}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground" data-testid="blog-content-type-hint">
            {selectedType
              ? t(`blog_writer.${selectedType.hintKey}`, { defaultValue: selectedType.defaultHint })
              : t('blog_writer.content_type_auto_hint', {
                  defaultValue: 'Fyxel infers the best structure from your topic and research.',
                })}
          </p>
        </section>

        {/* Audience */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label>{t('blog_writer.audience_heading', { defaultValue: 'Audience' })}</Label>
            {overridden && !isEmptyAudience(audience) ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => dispatch({ type: 'SET_TARGETING', targeting: { audience: {} } })}
                data-testid="blog-audience-clear"
              >
                {t('blog_writer.audience_clear', { defaultValue: 'Clear audience' })}
              </Button>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="blog-audience-primary" className="text-xs">
                {t('blog_writer.audience_primary_label', { defaultValue: 'Primary reader' })}
              </Label>
              <Input
                id="blog-audience-primary"
                data-testid="blog-audience-primary"
                maxLength={BLOG_AUDIENCE_FIELD_MAX}
                value={audience.primary ?? ''}
                placeholder={t('blog_writer.audience_primary_placeholder', {
                  defaultValue: 'e.g. solo founders evaluating tools',
                })}
                onChange={(e) => setAudience({ primary: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="blog-audience-expertise" className="text-xs">
                {t('blog_writer.audience_expertise_label', { defaultValue: 'Expertise level' })}
              </Label>
              <Select
                value={audience.expertiseLevel && audience.expertiseLevel.length > 0 ? audience.expertiseLevel : AUTO}
                onValueChange={(v) => setAudience({ expertiseLevel: v === AUTO ? undefined : v })}
              >
                <SelectTrigger id="blog-audience-expertise" data-testid="blog-audience-expertise">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={AUTO}>
                    {t('blog_writer.audience_any', { defaultValue: 'Any' })}
                  </SelectItem>
                  {BLOG_EXPERTISE_LEVELS.map((lvl) => (
                    <SelectItem key={lvl} value={lvl}>
                      {t(`blog_writer.expertise_${lvl}`, { defaultValue: lvl })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="blog-audience-intent" className="text-xs">
                {t('blog_writer.audience_intent_label', { defaultValue: 'Search intent' })}
              </Label>
              <Select
                value={audience.intent ?? AUTO}
                onValueChange={(v) =>
                  setAudience({ intent: v === AUTO ? undefined : (v as BlogAudienceIntent) })
                }
              >
                <SelectTrigger id="blog-audience-intent" data-testid="blog-audience-intent">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={AUTO}>
                    {t('blog_writer.audience_any', { defaultValue: 'Any' })}
                  </SelectItem>
                  {BLOG_AUDIENCE_INTENTS.map((intent) => (
                    <SelectItem key={intent} value={intent}>
                      {t(`blog_writer.intent_${intent}`, { defaultValue: intent })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="blog-audience-region" className="text-xs">
                {t('blog_writer.audience_region_label', { defaultValue: 'Region (optional)' })}
              </Label>
              <Input
                id="blog-audience-region"
                data-testid="blog-audience-region"
                maxLength={BLOG_AUDIENCE_FIELD_MAX}
                value={audience.region ?? ''}
                placeholder={t('blog_writer.audience_region_placeholder', {
                  defaultValue: 'e.g. North America, India',
                })}
                onChange={(e) => setAudience({ region: e.target.value })}
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="blog-audience-tone" className="text-xs">
                {t('blog_writer.audience_tone_label', { defaultValue: 'Voice & tone (optional)' })}
              </Label>
              <Input
                id="blog-audience-tone"
                data-testid="blog-audience-tone"
                maxLength={BLOG_AUDIENCE_FIELD_MAX}
                value={audience.tone ?? ''}
                placeholder={t('blog_writer.audience_tone_placeholder', {
                  defaultValue: 'e.g. warm and encouraging, no jargon',
                })}
                onChange={(e) => setAudience({ tone: e.target.value })}
              />
            </div>
          </div>
        </section>
      </CardContent>
    </Card>
  );
}
