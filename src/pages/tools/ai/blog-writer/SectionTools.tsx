// SectionTools — per-section Rewrite + edit-in-place on the DRAFT step
// (Track C §3). One row per outline section:
//   • Rewrite — re-runs the write phase (POST /api/ai/blog/write) for that
//     sectionId with the CURRENT outline/research + the same continuity tail
//     the original write loop sends. ONE metered call; the result replaces
//     sectionsMarkdown[id] via SECTION_WRITTEN.
//   • Edit — inline Textarea bound to sectionsMarkdown[id] with Save/Cancel.
//     A dirty (open) editor BLOCKS Rewrite for that section so a metered call
//     can never clobber unsaved manual edits.
// Failures are row-local (small inline alert) — they never flip the pipeline
// into the global error phase.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Loader2, Pencil, RefreshCw, X } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import {
  BLOG_PRIOR_TAIL_MAX,
  assembleDraftMarkdown,
  isBlogWriteResult,
  type BlogOutlineResult,
  type BlogResearchResult,
} from '@/lib/schemas/blog';
import { BlogPhaseError, postBlogPhase } from './blog-api';

export interface SectionToolsProps {
  outline: BlogOutlineResult;
  research: BlogResearchResult;
  tone: string;
  sectionsMarkdown: Record<string, string>;
  /** Dispatch target — replaces sectionsMarkdown[sectionId]. */
  onReplaceSection: (sectionId: string, markdown: string) => void;
}

/** Continuity tail: everything assembled BEFORE the target section. */
function priorTail(
  outline: BlogOutlineResult,
  sectionsMarkdown: Record<string, string>,
  sectionId: string,
): string {
  const idx = outline.sections.findIndex((s) => s.id === sectionId);
  const before = idx <= 0 ? [] : outline.sections.slice(0, idx);
  const partial: Record<string, string> = {};
  for (const s of before) {
    const md = sectionsMarkdown[s.id];
    if (md) partial[s.id] = md;
  }
  const prior = assembleDraftMarkdown({ ...outline, sections: before }, partial);
  return prior.slice(-BLOG_PRIOR_TAIL_MAX);
}

export function SectionTools({ outline, research, tone, sectionsMarkdown, onReplaceSection }: SectionToolsProps) {
  const { t } = useTranslation('tools');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [rewritingId, setRewritingId] = useState<string | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  // Briefly ring the section the AI/editor just changed, so the author can SEE
  // which block moved (a rewrite otherwise swaps text with no visible marker).
  const [justChangedId, setJustChangedId] = useState<string | null>(null);
  const flagChanged = (id: string) => {
    setJustChangedId(id);
    window.setTimeout(() => setJustChangedId((cur) => (cur === id ? null : cur)), 1800);
  };

  const startEdit = (sectionId: string) => {
    setFailedId(null);
    setEditingId(sectionId);
    setEditText(sectionsMarkdown[sectionId] ?? '');
  };
  const saveEdit = () => {
    if (editingId === null) return;
    onReplaceSection(editingId, editText);
    flagChanged(editingId);
    setEditingId(null);
    setEditText('');
  };
  const cancelEdit = () => {
    setEditingId(null);
    setEditText('');
  };

  const rewrite = async (sectionId: string) => {
    if (rewritingId !== null || editingId === sectionId) return;
    setFailedId(null);
    setRewritingId(sectionId);
    try {
      const data = await postBlogPhase('write', {
        outline,
        research,
        sectionId,
        ...(priorTail(outline, sectionsMarkdown, sectionId)
          ? { priorSectionsMarkdown: priorTail(outline, sectionsMarkdown, sectionId) }
          : {}),
        ...(tone ? { tone } : {}),
      });
      if (!isBlogWriteResult(data)) {
        throw new BlogPhaseError('BACKEND_ERROR', 'Unexpected write response shape.');
      }
      onReplaceSection(sectionId, data.markdown);
      flagChanged(sectionId);
    } catch {
      setFailedId(sectionId);
    } finally {
      setRewritingId(null);
    }
  };

  return (
    <Card data-testid="blog-section-tools">
      <CardHeader>
        <CardTitle className="text-lg">
          {t('blog_writer.sections_heading', { defaultValue: 'Sections' })}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {outline.sections.map((section, idx) => {
          const markdown = sectionsMarkdown[section.id] ?? '';
          const isEditing = editingId === section.id;
          const isRewriting = rewritingId === section.id;
          const justChanged = justChangedId === section.id;
          const words = markdown.trim() === '' ? 0 : markdown.trim().split(/\s+/).length;
          return (
            <div
              key={section.id}
              className={`space-y-3 rounded-md border p-3 transition-shadow duration-500 ${
                justChanged ? 'ring-2 ring-primary ring-offset-1 ring-offset-background' : ''
              }`}
              data-just-changed={justChanged || undefined}
              data-testid={`blog-section-tools-${section.id}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Badge variant="secondary">
                    {t('blog_writer.section_label', { index: idx + 1, defaultValue: 'Section {index}' })}
                  </Badge>
                  <span className="truncate text-sm font-medium">{section.heading}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {t('blog_writer.section_words_count', { count: words, defaultValue: '{count} words' })}
                  </span>
                  {justChanged ? (
                    <span
                      role="status"
                      className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary"
                      data-testid={`blog-section-updated-${section.id}`}
                    >
                      {t('blog_writer.section_updated', { defaultValue: 'Updated' })}
                    </span>
                  ) : null}
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => void rewrite(section.id)}
                    disabled={isEditing || rewritingId !== null}
                    data-testid={`blog-section-rewrite-${section.id}`}
                  >
                    {isRewriting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    {isRewriting
                      ? t('blog_writer.section_rewriting', { defaultValue: 'Rewriting…' })
                      : t('blog_writer.section_rewrite', { defaultValue: 'Rewrite' })}
                  </Button>
                  {isEditing ? null : (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => startEdit(section.id)}
                      disabled={isRewriting}
                      data-testid={`blog-section-edit-${section.id}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      {t('blog_writer.section_edit', { defaultValue: 'Edit' })}
                    </Button>
                  )}
                </div>
              </div>

              {isEditing ? (
                <div className="space-y-2">
                  <Textarea
                    rows={10}
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    className="font-mono text-xs"
                    data-testid={`blog-section-editor-${section.id}`}
                  />
                  <p className="text-xs text-muted-foreground">
                    {t('blog_writer.section_dirty_note', {
                      defaultValue: 'Save or cancel this edit before rewriting the section.',
                    })}
                  </p>
                  <div className="flex gap-2">
                    <Button size="sm" className="gap-1.5" onClick={saveEdit} data-testid={`blog-section-save-${section.id}`}>
                      <Check className="h-3.5 w-3.5" />
                      {t('blog_writer.section_edit_save', { defaultValue: 'Save' })}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      onClick={cancelEdit}
                      data-testid={`blog-section-cancel-${section.id}`}
                    >
                      <X className="h-3.5 w-3.5" />
                      {t('blog_writer.section_edit_cancel', { defaultValue: 'Cancel' })}
                    </Button>
                  </div>
                </div>
              ) : null}

              {failedId === section.id ? (
                <p className="text-xs font-medium text-destructive" role="alert" data-testid={`blog-section-failed-${section.id}`}>
                  {t('blog_writer.section_rewrite_failed', {
                    defaultValue: 'Rewrite failed — your current text is untouched. Try again.',
                  })}
                </p>
              ) : null}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
