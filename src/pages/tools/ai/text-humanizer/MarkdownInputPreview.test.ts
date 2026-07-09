import { describe, it, expect } from 'vitest';
import { hasMarkdownStructure } from './MarkdownInputPreview';

describe('hasMarkdownStructure', () => {
  it('detects headings, tables, code, blockquotes, and lists', () => {
    expect(hasMarkdownStructure('# Title\n\nsome prose')).toBe(true);
    expect(hasMarkdownStructure('| A | B |\n| --- | --- |\n| 1 | 2 |')).toBe(true);
    expect(hasMarkdownStructure('```js\nconst x = 1;\n```')).toBe(true);
    expect(hasMarkdownStructure('> a quote')).toBe(true);
    expect(hasMarkdownStructure('- one\n- two')).toBe(true);
    expect(hasMarkdownStructure('1. first\n2. second')).toBe(true);
  });

  it('returns false for plain prose (no structure to preserve)', () => {
    expect(
      hasMarkdownStructure(
        'This is an ordinary paragraph of writing with no markdown structure at all, ' +
          'just words that happen to mention a color like teal without any hash codes.',
      ),
    ).toBe(false);
  });

  it('does not treat a lone hyphen or asterisk in prose as a list', () => {
    expect(hasMarkdownStructure('the cost is 5-10 dollars and that*s fine')).toBe(false);
  });
});
