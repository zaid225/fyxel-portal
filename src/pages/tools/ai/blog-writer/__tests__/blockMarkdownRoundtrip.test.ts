// Tier C (Batch 4) — markdown canonicity proof for the block editor.
//
// The block editor MUST keep markdown canonical: it seeds from stored body
// markdown via `tryParseMarkdownToBlocks` and serializes back via
// `blocksToMarkdownLossy` into the SAME content path the Tier-A editor uses.
// The first parse→serialize pass is intentionally LOSSY (a common CommonMark/GFM
// subset: `-` bullets normalize to `*`, lists become loose, a trailing newline
// is added). What the storage contract requires is CONVERGENCE: once markdown
// has been through one round-trip, further round-trips are STABLE (idempotent).
// This test drives the REAL headless BlockNote engine (works under jsdom) to
// pin that property on representative content: headings, bold/italic, links,
// lists, a blockquote, and a code block.
import { describe, it, expect, beforeAll } from 'vitest';
import { BlockNoteEditor } from '@blocknote/core';

// One headless editor per suite — the conversion methods need no DOM mount.
let editor: BlockNoteEditor;
beforeAll(() => {
  editor = BlockNoteEditor.create();
});

const REPRESENTATIVE = [
  '# Heading One',
  '',
  'A paragraph with **bold** and *italic* text and a [link](https://example.com).',
  '',
  '## Heading Two',
  '',
  '- item one',
  '- item two',
  '',
  '> a blockquote',
  '',
  '```js',
  'const x = 1;',
  '```',
].join('\n');

/** markdown → blocks → markdown (one lossy pass). */
async function roundTrip(md: string): Promise<string> {
  const blocks = await editor.tryParseMarkdownToBlocks(md);
  return editor.blocksToMarkdownLossy(blocks);
}

describe('block editor markdown round-trip', () => {
  it('converges: a second round-trip equals the first (stable/idempotent)', async () => {
    const once = await roundTrip(REPRESENTATIVE);
    const twice = await roundTrip(once);
    // The canonical form is stable — feeding stored markdown back yields itself.
    expect(twice).toBe(once);
  });

  it('preserves the semantic content across the round-trip', async () => {
    const out = await roundTrip(REPRESENTATIVE);
    // Headings (levels preserved), inline marks, link target, list items,
    // blockquote, and the code block all survive the lossy conversion.
    expect(out).toContain('# Heading One');
    expect(out).toContain('## Heading Two');
    expect(out).toContain('**bold**');
    expect(out).toContain('*italic*');
    expect(out).toContain('[link](https://example.com)');
    expect(out).toContain('item one');
    expect(out).toContain('item two');
    expect(out).toContain('> a blockquote');
    expect(out).toContain('const x = 1;');
  });

  it('empty markdown round-trips to empty-ish (no crash, converges)', async () => {
    const once = await roundTrip('');
    const twice = await roundTrip(once);
    expect(twice).toBe(once);
  });
});
