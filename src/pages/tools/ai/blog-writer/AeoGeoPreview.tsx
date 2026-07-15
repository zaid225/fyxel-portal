// AeoGeoPreview (P2-B) — a read-only, collapsible "How search & AI engines will
// see this" panel. Explains the AEO/GEO value the packager delivers for the
// chosen content type: the structured-data (schema.org) type, the answer-first
// summary that becomes `speakable`, the FAQ set, and the cited sources.
//
// Purely explanatory — it mutates nothing. Reads the shared BlogWriterContext.

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, FileSearch, ListChecks, Mic, Quote } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';
import { getBlogContentType, schemaTypeFor } from '@/lib/blog/content-types';
import { useBlogWriter } from './BlogWriterContext';

/** Strip light Markdown to plain text for the speakable answer preview. */
function stripMarkdown(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** First ~55 words — the answer capsule the AEO packager promotes to speakable. */
function answerCapsule(text: string): string {
  const words = stripMarkdown(text).split(' ').filter(Boolean);
  if (words.length === 0) return '';
  const capsule = words.slice(0, 55).join(' ');
  return words.length > 55 ? `${capsule}…` : capsule;
}

export function AeoGeoPreview() {
  const { t } = useTranslation('tools');
  const { state } = useBlogWriter();
  const [open, setOpen] = useState(false);
  const { targeting, outline, research, sectionsMarkdown } = state;

  const contentType = getBlogContentType(targeting.contentType);
  const schemaType = schemaTypeFor(targeting.contentType);

  const summary = useMemo(() => {
    const meta = outline?.metaDescription?.trim();
    if (meta) return meta;
    // Fall back to the first written section's opening.
    const firstId = outline?.sections[0]?.id;
    const firstBody = firstId ? sectionsMarkdown[firstId] : undefined;
    return firstBody ? answerCapsule(firstBody) : '';
  }, [outline, sectionsMarkdown]);

  const faq = outline?.faq ?? [];
  const sources = research?.sources ?? [];

  return (
    <Card data-testid="blog-aeo-preview">
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="flex w-full items-center justify-between gap-2 rounded-t-xl px-6 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            data-testid="blog-aeo-toggle"
          >
            <CardTitle className="flex items-center gap-2 text-lg">
              <FileSearch className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              {t('blog_writer.aeo_heading', { defaultValue: 'How search & AI engines will see this' })}
            </CardTitle>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="font-mono text-xs" data-testid="blog-aeo-schema-type">
                {schemaType}
              </Badge>
              <ChevronDown
                className={cn('h-4 w-4 text-muted-foreground transition-transform', open && 'rotate-180')}
                aria-hidden="true"
              />
            </div>
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardHeader className="sr-only">
            <CardTitle>{t('blog_writer.aeo_heading', { defaultValue: 'How search & AI engines will see this' })}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5 pt-0">
            <p className="text-sm text-muted-foreground">
              {t('blog_writer.aeo_description', {
                defaultValue:
                  'These are the answer-engine (AEO) and generative-engine (GEO) signals Fyxel bakes into your published post — no action needed.',
              })}
            </p>

            {/* Structured data */}
            <section className="space-y-1.5">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <ListChecks className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                {t('blog_writer.aeo_schema_heading', { defaultValue: 'Structured data' })}
              </h3>
              <p className="text-sm text-muted-foreground">
                {t('blog_writer.aeo_schema_body', {
                  type: schemaType,
                  defaultValue:
                    'This post is marked up as {type} JSON-LD so search and AI engines can parse and cite it precisely.',
                })}
                {contentType?.definitionFirst
                  ? ` ${t('blog_writer.aeo_definition_first', { defaultValue: 'A definition-first intro lets answer engines lift the "what is" answer directly.' })}`
                  : ''}
              </p>
            </section>

            {/* Answer capsule / speakable */}
            <section className="space-y-1.5">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <Mic className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                {t('blog_writer.aeo_answer_heading', { defaultValue: 'Answer-first summary (speakable)' })}
              </h3>
              {summary ? (
                <blockquote
                  className="border-l-2 border-primary/40 pl-3 text-sm italic text-foreground"
                  data-testid="blog-aeo-answer"
                >
                  {summary}
                </blockquote>
              ) : (
                <p className="text-sm text-muted-foreground" data-testid="blog-aeo-answer-empty">
                  {t('blog_writer.aeo_answer_empty', {
                    defaultValue: 'Add a meta description or write the intro — it becomes the spoken answer.',
                  })}
                </p>
              )}
            </section>

            {/* FAQ */}
            <section className="space-y-1.5">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <Quote className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                {t('blog_writer.aeo_faq_heading', { defaultValue: 'FAQ schema' })}
              </h3>
              {faq.length > 0 ? (
                <p className="text-sm text-muted-foreground" data-testid="blog-aeo-faq">
                  {t('blog_writer.aeo_faq_body', {
                    count: faq.length,
                    defaultValue:
                      '{count} question(s) publish as FAQPage markup — eligible for FAQ rich results and voice answers.',
                  })}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {t('blog_writer.aeo_faq_empty', {
                    defaultValue: 'No FAQ yet — a Q&A section unlocks FAQPage markup for answer engines.',
                  })}
                </p>
              )}
            </section>

            {/* Sources / citations */}
            <section className="space-y-1.5">
              <h3 className="text-sm font-semibold">
                {t('blog_writer.aeo_sources_heading', { defaultValue: 'Citations' })}
              </h3>
              <p className="text-sm text-muted-foreground" data-testid="blog-aeo-sources">
                {sources.length > 0
                  ? t('blog_writer.aeo_sources_body', {
                      count: sources.length,
                      defaultValue:
                        '{count} cited source(s) with stable anchors — the citation density generative engines reward.',
                    })
                  : t('blog_writer.aeo_sources_empty', {
                      defaultValue: 'No cited sources — adding references improves how AI engines trust and quote this post.',
                    })}
              </p>
            </section>
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
