// BlogFaqSection — the published FAQ, rendered as a styled shadcn Accordion on
// the SPA reader (/blog/:slug) after the article body, before Sources. Reads
// `post.seo.faq` ({q,a}[]); renders NOTHING when the FAQ is empty/absent, so an
// FAQ-less post is unchanged. Theme-aware: it lives inside the reader scope and
// inherits the post's baked tokens. Extracted so it is unit-testable without
// mounting the whole page (react-query / router / DOMPurify).

import { useTranslation } from 'react-i18next';
import { HelpCircle } from 'lucide-react';

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';

export interface BlogFaqItem {
  q: string;
  a: string;
}

/** Keep only pairs with a real question — a blank trigger is never useful. */
function usable(faq: readonly BlogFaqItem[]): BlogFaqItem[] {
  return faq.filter((f) => f.q.trim().length > 0);
}

export function BlogFaqSection({ faq }: { faq: readonly BlogFaqItem[] | null | undefined }) {
  const { t } = useTranslation('blog');
  const items = faq ? usable(faq) : [];
  if (items.length === 0) return null;

  return (
    <section className="mx-auto mt-16 w-full max-w-[68ch] px-4" data-testid="blog-post-faq">
      <div className="mb-5 flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-inset ring-primary/20"
        >
          <HelpCircle className="h-5 w-5" />
        </span>
        <h2 className="text-2xl font-semibold tracking-tight">
          {t('faq_heading', { defaultValue: 'Frequently asked questions' })}
        </h2>
      </div>
      <Accordion
        type="single"
        collapsible
        className="overflow-hidden rounded-2xl border bg-card/40 shadow-sm"
      >
        {items.map((item, idx) => (
          <AccordionItem
            key={idx}
            value={`faq-${idx}`}
            className="border-b px-5 last:border-b-0 data-[state=open]:bg-primary/[0.04]"
            data-testid={`blog-post-faq-item-${idx}`}
          >
            <AccordionTrigger className="gap-4 py-5 text-base font-semibold hover:no-underline [&[data-state=open]]:text-primary">
              {item.q}
            </AccordionTrigger>
            <AccordionContent className="max-w-none whitespace-pre-line pb-5 text-[0.95rem] leading-relaxed text-muted-foreground">
              {item.a}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}
