import { describe, expect, it } from 'vitest';
import { parseFaqText, toPlainText } from './faq-parse';
import type { FAQItem } from './faq-export';

describe('parseFaqText', () => {
  it('parses Q:/A: pairs separated by blank lines', () => {
    const raw = 'Q: What is Fyxel?\nA: A converter platform.\n\nQ: Is it free?\nA: Yes for basic tools.';
    const items = parseFaqText(raw, 'ai');
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ question: 'What is Fyxel?', answer: 'A converter platform.', source: 'ai' });
    expect(items[1]).toMatchObject({ question: 'Is it free?', answer: 'Yes for basic tools.' });
    expect(items[0]!.id).toBeTruthy();
  });

  it('collects continuation lines after the A: line into the answer', () => {
    const raw = 'Q: How does billing work?\nA: You pick a plan.\nUpgrades apply immediately.';
    const items = parseFaqText(raw, 'random');
    expect(items).toHaveLength(1);
    expect(items[0]!.answer).toBe('You pick a plan. Upgrades apply immediately.');
    expect(items[0]!.source).toBe('random');
  });

  it('handles blocks with no Q:/A: prefix (first line = question, rest = answer)', () => {
    const raw = 'What is a converter?\nA tool that changes file formats.';
    const items = parseFaqText(raw, 'ai');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      question: 'What is a converter?',
      answer: 'A tool that changes file formats.',
    });
  });

  it('accepts Q. / Q) prefix variants case-insensitively', () => {
    const raw = 'q) lower case?\na. yes it works';
    const items = parseFaqText(raw, 'ai');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ question: 'lower case?', answer: 'yes it works' });
  });

  it('returns an empty array for blank input', () => {
    expect(parseFaqText('', 'ai')).toEqual([]);
    expect(parseFaqText('   \n\n  ', 'ai')).toEqual([]);
  });
});

describe('toPlainText', () => {
  it('formats items as Q/A blocks separated by blank lines', () => {
    const items: FAQItem[] = [
      { id: '1', question: 'Q1', answer: 'A1', source: 'ai' },
      { id: '2', question: 'Q2', answer: 'A2', source: 'ai' },
    ];
    expect(toPlainText(items)).toBe('Q: Q1\nA: A1\n\nQ: Q2\nA: A2');
  });

  it('returns an empty string for no items', () => {
    expect(toPlainText([])).toBe('');
  });
});
