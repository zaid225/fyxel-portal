// FaqEditor — add / edit / remove / validate against the shared context.
// react-i18next echoes keys so assertions don't couple to copy. The FaqEditor
// only works once an outline exists (SET_FAQ rides on outline.faq), so each
// test seeds one via START_CUSTOM through a captured dispatch.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en-US' } }),
}));

import { FaqEditor } from '../FaqEditor';
import { BlogWriterProvider, useBlogWriter, type BlogWriterAction } from '../BlogWriterContext';

let dispatch: (a: BlogWriterAction) => void;

function Capture() {
  dispatch = useBlogWriter().dispatch;
  return <FaqEditor />;
}

function renderEditor() {
  render(
    <BlogWriterProvider>
      <Capture />
    </BlogWriterProvider>,
  );
  // Seed an outline (with faq: []) so the editor has somewhere to write.
  act(() => dispatch({ type: 'START_CUSTOM' }));
}

beforeEach(() => {
  renderEditor();
});

describe('FaqEditor', () => {
  it('shows the empty state with no FAQ pairs', () => {
    expect(screen.getByTestId('blog-faq-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('blog-faq-item-0')).not.toBeInTheDocument();
  });

  it('Add question appends an editable pair', () => {
    fireEvent.click(screen.getByTestId('blog-faq-add'));
    expect(screen.getByTestId('blog-faq-item-0')).toBeInTheDocument();
    expect(screen.queryByTestId('blog-faq-empty')).not.toBeInTheDocument();
  });

  it('typing updates the question and answer (controlled by context)', () => {
    fireEvent.click(screen.getByTestId('blog-faq-add'));
    fireEvent.change(screen.getByTestId('blog-faq-q-0'), { target: { value: 'How long?' } });
    fireEvent.change(screen.getByTestId('blog-faq-a-0'), { target: { value: 'About a week.' } });
    expect(screen.getByTestId('blog-faq-q-0')).toHaveValue('How long?');
    expect(screen.getByTestId('blog-faq-a-0')).toHaveValue('About a week.');
  });

  it('flags an incomplete pair (only one side filled)', () => {
    fireEvent.click(screen.getByTestId('blog-faq-add'));
    fireEvent.change(screen.getByTestId('blog-faq-q-0'), { target: { value: 'Only a question' } });
    expect(screen.getByTestId('blog-faq-incomplete-0')).toBeInTheDocument();
    // Completing the answer clears the flag.
    fireEvent.change(screen.getByTestId('blog-faq-a-0'), { target: { value: 'Now answered.' } });
    expect(screen.queryByTestId('blog-faq-incomplete-0')).not.toBeInTheDocument();
  });

  it('remove deletes the pair and returns to the empty state', () => {
    fireEvent.click(screen.getByTestId('blog-faq-add'));
    fireEvent.click(screen.getByTestId('blog-faq-remove-0'));
    expect(screen.queryByTestId('blog-faq-item-0')).not.toBeInTheDocument();
    expect(screen.getByTestId('blog-faq-empty')).toBeInTheDocument();
  });

  it('disables Add at the 8-pair maximum', () => {
    act(() =>
      dispatch({
        type: 'SET_FAQ',
        faq: Array.from({ length: 8 }, (_, i) => ({ q: `Q${i}`, a: `A${i}` })),
      }),
    );
    expect(screen.getByTestId('blog-faq-add')).toBeDisabled();
    expect(screen.getByTestId('blog-faq-max')).toBeInTheDocument();
  });

  it('reorders a pair with the arrow controls', () => {
    act(() =>
      dispatch({
        type: 'SET_FAQ',
        faq: [
          { q: 'First', a: 'a1' },
          { q: 'Second', a: 'a2' },
        ],
      }),
    );
    // Move the second pair up → it becomes item 0.
    fireEvent.click(screen.getByTestId('blog-faq-up-1'));
    expect(screen.getByTestId('blog-faq-q-0')).toHaveValue('Second');
    expect(screen.getByTestId('blog-faq-q-1')).toHaveValue('First');
  });
});
