// Figure folding (blog-figure-fold) — the transform that turns an image
// paragraph + its caption paragraph into <figure><figcaption>, matching the
// published reader. Renders through the REAL marked@18 → DOMPurify@3 pipeline
// (so the fixtures are exactly what the preview folds) using the same caption
// formats `imageMarkdown` emits.
import { describe, it, expect } from 'vitest';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

import { foldBlogFigures } from '../blog-figure-fold';

/** Mirror BlogMarkdownPreview: marked → DOMPurify → fold. */
function renderAndFold(markdown: string): string {
  const rendered = marked.parse(markdown, { gfm: true, breaks: false, async: false });
  const clean = DOMPurify.sanitize(typeof rendered === 'string' ? rendered : '');
  return foldBlogFigures(clean);
}

/** Parse into a detached container for querying. */
function parse(html: string): HTMLDivElement {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div;
}

describe('foldBlogFigures', () => {
  it('folds an Unsplash credit caption into <figure><figcaption> with its links', () => {
    const md =
      '![A calico cat](https://img.test/cat.jpg)\n\n' +
      '*A calico cat — Photo by [Jane Doe](https://u.test/jane) on [Unsplash](https://unsplash.test/p)*';
    const out = parse(renderAndFold(md));

    const figures = out.querySelectorAll('figure');
    expect(figures).toHaveLength(1);
    const figure = figures[0]!;
    expect(figure.querySelector('img')?.getAttribute('src')).toBe('https://img.test/cat.jpg');

    const caption = figure.querySelector('figcaption');
    expect(caption).not.toBeNull();
    expect(caption!.textContent).toContain('A calico cat');
    expect(caption!.textContent).toContain('Photo by Jane Doe on Unsplash');
    // Both credit links survive the move into the caption.
    const links = caption!.querySelectorAll('a');
    expect(links).toHaveLength(2);
    expect(links[1]!.textContent).toBe('Unsplash');

    // The stray caption paragraph is gone (no <em>-only <p> left behind).
    expect(out.querySelector('p > em')).toBeNull();
  });

  it('folds an AI-illustration caption', () => {
    const out = parse(
      renderAndFold('![Abstract art](https://img.test/art.png)\n\n*Abstract art — AI-generated illustration*'),
    );
    expect(out.querySelectorAll('figure')).toHaveLength(1);
    expect(out.querySelector('figcaption')?.textContent).toContain('AI-generated illustration');
  });

  it('folds a bare descriptive caption (no credit line)', () => {
    const out = parse(renderAndFold('![A diagram](https://img.test/d.svg)\n\n*A diagram*'));
    expect(out.querySelectorAll('figure')).toHaveLength(1);
    expect(out.querySelector('figcaption')?.textContent).toBe('A diagram');
  });

  it('leaves an image with NO caption bare (next block is prose)', () => {
    const out = parse(
      renderAndFold('![Solo image](https://img.test/s.jpg)\n\nThis paragraph is body copy, not a caption.'),
    );
    expect(out.querySelectorAll('figure')).toHaveLength(0);
    // The image stays inside its paragraph.
    expect(out.querySelector('p > img')?.getAttribute('src')).toBe('https://img.test/s.jpg');
  });

  it('leaves a lone image (no following block) bare', () => {
    const out = parse(renderAndFold('![Lonely](https://img.test/l.jpg)'));
    expect(out.querySelectorAll('figure')).toHaveLength(0);
    expect(out.querySelector('img')).not.toBeNull();
  });

  it('does not treat an adjacent image as a caption (gallery stays bare)', () => {
    const out = parse(
      renderAndFold('![First](https://img.test/1.jpg)\n\n![Second](https://img.test/2.jpg)'),
    );
    expect(out.querySelectorAll('figure')).toHaveLength(0);
    expect(out.querySelectorAll('img')).toHaveLength(2);
  });

  it('folds only the captioned image when a bare image precedes a captioned one', () => {
    const md =
      '![First](https://img.test/1.jpg)\n\n' +
      '![Second](https://img.test/2.jpg)\n\n' +
      '*Second — a caption*';
    const out = parse(renderAndFold(md));
    // First stays bare; second folds.
    expect(out.querySelectorAll('figure')).toHaveLength(1);
    expect(out.querySelector('figure img')?.getAttribute('src')).toBe('https://img.test/2.jpg');
    expect(out.querySelector('p > img')?.getAttribute('src')).toBe('https://img.test/1.jpg');
  });

  it('is a no-op for markdown with no images', () => {
    const clean = DOMPurify.sanitize('<h2>Heading</h2><p>Just text</p>');
    expect(foldBlogFigures(clean)).toBe(clean);
  });
});
