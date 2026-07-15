// Tier C (Batch 4) — the entry fork now offers THREE surfaces. This pins that
// the block-editor card renders (with a beta badge) alongside the existing two
// and that choosing it fires the block callback. i18n is mocked to echo keys so
// the assertions stay copy-independent.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en-US' } }),
}));

import { BlogEntryChoice } from '../BlogEntryChoice';

describe('BlogEntryChoice (three modes)', () => {
  it('renders all three entry cards including the block editor + beta badge', () => {
    render(<BlogEntryChoice onChooseAI={() => {}} onChooseCustom={() => {}} onChooseBlock={() => {}} />);
    expect(screen.getByTestId('blog-entry-ai')).toBeInTheDocument();
    expect(screen.getByTestId('blog-entry-custom')).toBeInTheDocument();
    expect(screen.getByTestId('blog-entry-block')).toBeInTheDocument();
    expect(screen.getByTestId('blog-entry-block-beta')).toBeInTheDocument();
  });

  it('each card invokes its own callback', () => {
    const onChooseAI = vi.fn();
    const onChooseCustom = vi.fn();
    const onChooseBlock = vi.fn();
    render(
      <BlogEntryChoice
        onChooseAI={onChooseAI}
        onChooseCustom={onChooseCustom}
        onChooseBlock={onChooseBlock}
      />,
    );
    fireEvent.click(screen.getByTestId('blog-entry-block'));
    expect(onChooseBlock).toHaveBeenCalledTimes(1);
    expect(onChooseAI).not.toHaveBeenCalled();
    expect(onChooseCustom).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('blog-entry-ai'));
    fireEvent.click(screen.getByTestId('blog-entry-custom'));
    expect(onChooseAI).toHaveBeenCalledTimes(1);
    expect(onChooseCustom).toHaveBeenCalledTimes(1);
  });
});
