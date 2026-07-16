// FaqEditor — editable FAQ Q&A pairs for the blog writer (→ FAQPage schema.org
// markup at publish). Reads/writes `outline.faq` on the shared BlogWriterContext
// via the SET_FAQ action (autosaved + sent on PATCH by useBlogDraftPersistence;
// the Worker bakes FAQPage JSON-LD from it at publish).
//
// Works in ALL THREE entry modes: an AI draft seeds it from the generated
// outline.faq and lets the author edit; custom + block drafts start empty and
// the author adds pairs. Rendered alongside Targeting/Appearance/Publish on the
// draft/audit/custom steps once a draft is bound.
//
// Bounds mirror the live backend contracts (schemas/blog.ts BLOG_FAQ_*): ≤8
// pairs, q ≤300, a ≤600 — the AI-generator shape, safely inside the PATCH wire
// ceilings so autosave never rejects a saved pair.

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, HelpCircle, Plus, Sparkles, Trash2 } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  BLOG_FAQ_A_MAX,
  BLOG_FAQ_MAX,
  BLOG_FAQ_Q_MAX,
  type BlogFaqItem,
} from '@/lib/schemas/blog';
import { useBlogWriter } from './BlogWriterContext';

/** True when a pair is publishable (both sides carry non-whitespace text). */
function isComplete(item: BlogFaqItem): boolean {
  return item.q.trim().length > 0 && item.a.trim().length > 0;
}

export function FaqEditor() {
  const { t } = useTranslation('tools');
  const { state, dispatch } = useBlogWriter();
  const faq = state.outline?.faq ?? [];
  const enabled = state.faqEnabled;

  const completeCount = useMemo(() => faq.filter(isComplete).length, [faq]);
  const atMax = faq.length >= BLOG_FAQ_MAX;

  const setFaq = (next: BlogFaqItem[]) => dispatch({ type: 'SET_FAQ', faq: next });

  const updateItem = (idx: number, patch: Partial<BlogFaqItem>) =>
    setFaq(faq.map((item, i) => (i === idx ? { ...item, ...patch } : item)));

  const move = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= faq.length) return;
    const next = [...faq];
    const moved = next.splice(idx, 1)[0];
    if (!moved) return;
    next.splice(target, 0, moved);
    setFaq(next);
  };

  const remove = (idx: number) => setFaq(faq.filter((_, i) => i !== idx));

  const add = () => {
    if (atMax) return;
    setFaq([...faq, { q: '', a: '' }]);
  };

  return (
    <Card data-testid="blog-faq-panel" className="overflow-hidden">
      {/* Accent rail ties the FAQ panel into the cohesive publish-panel system. */}
      <div aria-hidden="true" className="h-1 w-full bg-gradient-to-r from-primary via-primary/40 to-transparent" />
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle className="flex items-center gap-2.5 text-lg">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-inset ring-primary/20">
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
          </span>
          {t('blog_writer.faq_editor_heading', { defaultValue: 'FAQ' })}
        </CardTitle>
        <div className="flex items-center gap-3">
          <Badge
            variant={enabled && faq.length > 0 ? 'secondary' : 'outline'}
            className="gap-1 tabular-nums"
            data-testid="blog-faq-count"
          >
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            {t('blog_writer.faq_count_badge', {
              count: faq.length,
              max: BLOG_FAQ_MAX,
              defaultValue: '{count} of {max}',
            })}
          </Badge>
          <div className="flex items-center gap-2">
            <Switch
              id="blog-faq-enabled"
              checked={enabled}
              onCheckedChange={(v) => dispatch({ type: 'SET_FAQ_ENABLED', enabled: v })}
              aria-label={t('blog_writer.faq_toggle_aria', {
                defaultValue: 'Include FAQ section in the published post',
              })}
              data-testid="blog-faq-toggle"
            />
            <Label htmlFor="blog-faq-enabled" className="cursor-pointer text-xs font-medium">
              {t('blog_writer.faq_toggle_label', { defaultValue: 'Include FAQ' })}
            </Label>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {!enabled ? (
          <div
            className="rounded-xl border border-dashed bg-muted/30 px-6 py-8 text-center"
            data-testid="blog-faq-disabled"
          >
            <p className="text-sm font-medium text-muted-foreground">
              {t('blog_writer.faq_disabled_title', {
                defaultValue: 'FAQ section is turned off',
              })}
            </p>
            <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
              {t('blog_writer.faq_disabled_hint', {
                count: faq.length,
                defaultValue:
                  '{count, plural, =0 {It will not publish with this post. Turn it on to add questions.} one {Your # saved question is kept — turn it back on to publish it.} other {Your # saved questions are kept — turn it back on to publish them.}}',
              })}
            </p>
          </div>
        ) : (
          <>
        <p className="text-sm text-muted-foreground">
          {t('blog_writer.faq_editor_description', {
            max: BLOG_FAQ_MAX,
            defaultValue:
              'Add up to {max} question-and-answer pairs. They publish as FAQPage markup — eligible for FAQ rich results and voice answers.',
          })}
        </p>

        {faq.length === 0 ? (
          <div
            className="rounded-xl border border-dashed bg-muted/30 px-6 py-10 text-center"
            data-testid="blog-faq-empty"
          >
            <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary ring-1 ring-inset ring-primary/20">
              <HelpCircle className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm font-medium">
              {t('blog_writer.faq_empty_title', { defaultValue: 'No questions yet' })}
            </p>
            <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
              {t('blog_writer.faq_empty_hint', {
                defaultValue: 'Answer the questions readers actually ask — each one strengthens your search and AI visibility.',
              })}
            </p>
          </div>
        ) : (
          <ol className="space-y-3">
            {faq.map((item, idx) => {
              const incomplete = !isComplete(item) && (item.q.trim() !== '' || item.a.trim() !== '');
              return (
                <li
                  key={idx}
                  className={cn(
                    'group relative space-y-3 rounded-xl border bg-card p-4 pl-5 shadow-sm transition-colors',
                    // Left accent rail; incomplete pairs get a stronger, always-on
                    // rail (token-driven intensity — never a hardcoded status hue).
                    'before:absolute before:inset-y-3 before:left-0 before:w-1 before:rounded-full before:transition-colors',
                    incomplete ? 'before:bg-primary' : 'before:bg-primary/40 hover:before:bg-primary',
                  )}
                  data-testid={`blog-faq-item-${idx}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="secondary" className="tabular-nums">
                      {t('blog_writer.faq_item_label', { index: idx + 1, defaultValue: 'Q{index}' })}
                    </Badge>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0"
                        onClick={() => move(idx, -1)}
                        disabled={idx === 0}
                        aria-label={t('blog_writer.faq_move_up', { defaultValue: 'Move question up' })}
                        data-testid={`blog-faq-up-${idx}`}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0"
                        onClick={() => move(idx, 1)}
                        disabled={idx === faq.length - 1}
                        aria-label={t('blog_writer.faq_move_down', { defaultValue: 'Move question down' })}
                        data-testid={`blog-faq-down-${idx}`}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                        onClick={() => remove(idx)}
                        aria-label={t('blog_writer.faq_remove', { defaultValue: 'Remove question' })}
                        data-testid={`blog-faq-remove-${idx}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor={`blog-faq-q-${idx}`} className="text-xs">
                        {t('blog_writer.faq_question_label', { defaultValue: 'Question' })}
                      </Label>
                      <span className="text-[10px] tabular-nums text-muted-foreground" aria-hidden="true">
                        {item.q.length}/{BLOG_FAQ_Q_MAX}
                      </span>
                    </div>
                    <Input
                      id={`blog-faq-q-${idx}`}
                      data-testid={`blog-faq-q-${idx}`}
                      value={item.q}
                      maxLength={BLOG_FAQ_Q_MAX}
                      placeholder={t('blog_writer.faq_question_placeholder', {
                        defaultValue: 'e.g. How long does it take to see results?',
                      })}
                      onChange={(e) => updateItem(idx, { q: e.target.value })}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor={`blog-faq-a-${idx}`} className="text-xs">
                        {t('blog_writer.faq_answer_label', { defaultValue: 'Answer' })}
                      </Label>
                      <span className="text-[10px] tabular-nums text-muted-foreground" aria-hidden="true">
                        {item.a.length}/{BLOG_FAQ_A_MAX}
                      </span>
                    </div>
                    <Textarea
                      id={`blog-faq-a-${idx}`}
                      data-testid={`blog-faq-a-${idx}`}
                      rows={3}
                      value={item.a}
                      maxLength={BLOG_FAQ_A_MAX}
                      placeholder={t('blog_writer.faq_answer_placeholder', {
                        defaultValue: 'Give a direct, self-contained answer in a sentence or two.',
                      })}
                      onChange={(e) => updateItem(idx, { a: e.target.value })}
                    />
                  </div>

                  {incomplete ? (
                    <p
                      className="text-xs font-medium text-muted-foreground"
                      role="status"
                      data-testid={`blog-faq-incomplete-${idx}`}
                    >
                      {t('blog_writer.faq_incomplete', {
                        defaultValue: 'Fill in both sides — incomplete pairs are skipped when you publish.',
                      })}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-2"
            onClick={add}
            disabled={atMax}
            data-testid="blog-faq-add"
          >
            <Plus className="h-4 w-4" />
            {t('blog_writer.faq_add', { defaultValue: 'Add question' })}
          </Button>
          {atMax ? (
            <p className="text-xs text-muted-foreground" data-testid="blog-faq-max">
              {t('blog_writer.faq_max_reached', { max: BLOG_FAQ_MAX, defaultValue: 'Maximum of {max} questions reached.' })}
            </p>
          ) : faq.length > 0 ? (
            <p className="text-xs text-muted-foreground" data-testid="blog-faq-publishing">
              {t('blog_writer.faq_publishing_count', {
                count: completeCount,
                defaultValue: '{count, plural, one {# question will publish} other {# questions will publish}}',
              })}
            </p>
          ) : null}
        </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
