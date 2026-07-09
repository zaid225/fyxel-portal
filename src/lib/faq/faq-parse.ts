// FAQ text parsing / plain-text formatting.
//
// Extracted from FaqGeneratorPage (UIUX-PORTAL-83, audit row ~34) so the
// parsing logic lives next to faq-export.ts and can be unit-tested in
// isolation. Behaviour-identical to the original inline helpers.

import type { FAQItem } from '@/lib/faq/faq-export';

/**
 * Parse raw AI text output (one or more Q:/A: pairs separated by blank lines)
 * into FAQItem[]. Tolerant: no-prefix blocks split on first/rest lines.
 */
export function parseFaqText(raw: string, source: FAQItem['source']): FAQItem[] {
  const blocks = raw.split(/\n\s*\n+/).map((b) => b.trim()).filter(Boolean);
  const items: FAQItem[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    const qLine = lines.find((l) => /^\s*Q[:.\)]\s*/i.test(l));
    const aLine = lines.find((l) => /^\s*A[:.\)]\s*/i.test(l));

    let question: string;
    let answer: string;

    if (qLine) {
      question = qLine.replace(/^\s*Q[:.\)]\s*/i, '').trim();
      if (aLine) {
        answer = aLine.replace(/^\s*A[:.\)]\s*/i, '').trim();
        // Collect any continuation lines after the A: line
        const aIdx = lines.indexOf(aLine);
        const rest = lines
          .slice(aIdx + 1)
          .filter((l) => !/^\s*Q[:.\)]\s*/i.test(l))
          .join(' ');
        if (rest) answer = `${answer} ${rest}`.trim();
      } else {
        // Everything that isn't the Q line becomes the answer
        answer = lines.filter((l) => l !== qLine).join(' ').trim();
      }
    } else {
      // No Q: prefix — use first line as question, rest as answer
      question = lines[0]!;
      answer = lines.slice(1).join(' ').trim();
    }

    if (!question) continue;

    items.push({
      id: crypto.randomUUID(),
      question,
      answer,
      source,
    });
  }

  return items;
}

/** Format FAQ items as `Q: … / A: …` blocks separated by blank lines. */
export function toPlainText(items: FAQItem[]): string {
  return items.map((i) => `Q: ${i.question}\nA: ${i.answer}`).join('\n\n');
}
