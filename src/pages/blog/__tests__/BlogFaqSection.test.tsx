// BlogFaqSection — the reader's FAQ accordion. Renders when the post carries a
// non-empty FAQ, and NOTHING otherwise (an FAQ-less post is unchanged).
// react-i18next echoes keys so assertions don't couple to copy.
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en-US' } }),
}));

import { BlogFaqSection } from '../BlogFaqSection';

describe('BlogFaqSection', () => {
  it('renders an accordion item per FAQ pair', () => {
    render(
      <BlogFaqSection
        faq={[
          { q: 'What is Fyxel?', a: 'A converter platform.' },
          { q: 'Is it free?', a: 'Many tools are.' },
        ]}
      />,
    );
    expect(screen.getByTestId('blog-post-faq')).toBeInTheDocument();
    expect(screen.getByTestId('blog-post-faq-item-0')).toBeInTheDocument();
    expect(screen.getByTestId('blog-post-faq-item-1')).toBeInTheDocument();
    // Questions render as the always-present accordion triggers.
    expect(screen.getByText('What is Fyxel?')).toBeInTheDocument();
    expect(screen.getByText('Is it free?')).toBeInTheDocument();
  });

  it('renders nothing when the FAQ is empty', () => {
    const { container } = render(<BlogFaqSection faq={[]} />);
    expect(screen.queryByTestId('blog-post-faq')).not.toBeInTheDocument();
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing when the FAQ is null or undefined', () => {
    const { rerender, container } = render(<BlogFaqSection faq={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<BlogFaqSection faq={undefined} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('drops pairs with a blank question (an empty trigger is never useful)', () => {
    render(
      <BlogFaqSection
        faq={[
          { q: '   ', a: 'orphan answer' },
          { q: 'Real question?', a: 'Real answer.' },
        ]}
      />,
    );
    // Only the real pair survives → it is item 0, and there is no item 1.
    expect(screen.getByTestId('blog-post-faq-item-0')).toBeInTheDocument();
    expect(screen.queryByTestId('blog-post-faq-item-1')).not.toBeInTheDocument();
    expect(screen.getByText('Real question?')).toBeInTheDocument();
  });
});
