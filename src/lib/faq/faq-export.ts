// src/lib/faq/faq-export.ts
// Pure FAQ export helpers (Batch 2 / Issue 15). No React, no DOM — string in/out
// so they're unit-testable and reusable by the FAQ Generator page + future tools.

export interface FAQItem {
  id: string;
  question: string;
  answer: string;
  source: 'ai' | 'random';
}

export function toJson(items: FAQItem[]): string {
  return JSON.stringify(
    items.map(({ question, answer }) => ({ question, answer })),
    null,
    2,
  );
}

export function toMarkdown(items: FAQItem[]): string {
  return items.map((i) => `### ${i.question}\n\n${i.answer}`).join('\n\n');
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function toHtml(items: FAQItem[]): string {
  const body = items
    .map(
      (i) =>
        `  <section>\n    <h3>${escapeHtml(i.question)}</h3>\n    <p>${escapeHtml(i.answer)}</p>\n  </section>`,
    )
    .join('\n');
  return `<div class="faq">\n${body}\n</div>`;
}

export function toFaqPageJsonLd(items: FAQItem[]): string {
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((i) => ({
      '@type': 'Question',
      name: i.question,
      acceptedAnswer: { '@type': 'Answer', text: i.answer },
    })),
  };
  return JSON.stringify(ld, null, 2);
}
