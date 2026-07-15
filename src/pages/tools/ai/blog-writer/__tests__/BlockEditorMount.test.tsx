// Tier C (Batch 4) — graceful failure when the lazy block-editor chunk cannot
// load (offline, cache-busted deploy, blocked CDN). The mount MUST show a
// shadcn error state with a one-click drop to the Markdown editor — never a
// blank screen. We force the failure by mocking the lazily-imported module so
// its render throws; the scoped error boundary should catch it and render the
// fallback. (Mocking the module also keeps the real heavy @blocknote stack out
// of this test.)
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en-US' } }),
}));

// The lazily-imported surface throws on render → simulates a chunk that resolved
// to a broken module (or, equivalently, the boundary path for a failed import).
vi.mock('../BlockEditor', () => ({
  default: () => {
    throw new Error('simulated chunk load failure');
  },
}));

import { BlockEditorMount } from '../BlockEditorMount';

const props = {
  title: '',
  markdown: '',
  onTitleChange: () => {},
  onBodyChange: () => {},
  onFindImages: () => {},
  imagesBusy: false,
  onStartOver: () => {},
  onSwitchToMarkdown: vi.fn(),
};

describe('BlockEditorMount lazy-load failure', () => {
  it('renders the shadcn error state instead of a blank screen', async () => {
    render(<BlockEditorMount {...props} />);
    await waitFor(() => {
      expect(screen.getByTestId('blog-block-load-error')).toBeInTheDocument();
    });
    // The recovery affordance is present.
    expect(screen.getByTestId('blog-block-load-error-switch')).toBeInTheDocument();
  });

  it('the fallback switch fires onSwitchToMarkdown', async () => {
    const onSwitchToMarkdown = vi.fn();
    render(<BlockEditorMount {...props} onSwitchToMarkdown={onSwitchToMarkdown} />);
    const btn = await screen.findByTestId('blog-block-load-error-switch');
    fireEvent.click(btn);
    expect(onSwitchToMarkdown).toHaveBeenCalledTimes(1);
  });
});
