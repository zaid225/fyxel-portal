import { describe, expect, it } from 'vitest';
import { toJson, toMarkdown, toHtml, toFaqPageJsonLd, type FAQItem } from './faq-export';

const items: FAQItem[] = [
  { id: '1', question: 'What is it?', answer: 'A tool.', source: 'ai' },
  { id: '2', question: 'Is it <free> & easy?', answer: 'Yes & always.', source: 'ai' },
];

describe('faq-export', () => {
  it('toJson is parseable and round-trips question/answer', () => {
    const parsed = JSON.parse(toJson(items));
    expect(parsed).toHaveLength(2);
    expect(parsed[0].question).toBe('What is it?');
    expect(parsed[1].answer).toBe('Yes & always.');
  });
  it('toMarkdown renders Q as heading and the answer', () => {
    const md = toMarkdown(items);
    expect(md).toContain('### What is it?');
    expect(md).toContain('A tool.');
  });
  it('toHtml escapes < and &', () => {
    const html = toHtml(items);
    expect(html).toContain('&lt;free&gt;');
    expect(html).toContain('&amp;');
    expect(html).not.toContain('<free>');
  });
  it('toFaqPageJsonLd produces a valid FAQPage', () => {
    const ld = JSON.parse(toFaqPageJsonLd(items));
    expect(ld['@context']).toBe('https://schema.org');
    expect(ld['@type']).toBe('FAQPage');
    expect(ld.mainEntity).toHaveLength(2);
    expect(ld.mainEntity[0]['@type']).toBe('Question');
    expect(ld.mainEntity[0].name).toBe('What is it?');
    expect(ld.mainEntity[0].acceptedAnswer['@type']).toBe('Answer');
    expect(ld.mainEntity[0].acceptedAnswer.text).toBe('A tool.');
  });
  it('handles empty list without throwing', () => {
    expect(JSON.parse(toJson([]))).toEqual([]);
    expect(toMarkdown([])).toBe('');
    expect(JSON.parse(toFaqPageJsonLd([])).mainEntity).toEqual([]);
  });
});
