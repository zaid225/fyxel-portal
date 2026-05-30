import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CategoryScopeSelect } from '@/components/layout/header/GlobalSearch/CategoryScopeSelect';

// ── jsdom stubs required for Radix Select ─────────────────────────────────────
// Radix Select uses pointer-capture + scrollIntoView APIs that jsdom doesn't
// implement. Stubbing them prevents test runner crashes without changing the
// component under test.
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
  Element.prototype.setPointerCapture = vi.fn();
  // Radix also uses ResizeObserver internally; provide a no-op implementation.
  (window as unknown as Record<string, unknown>).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

// ── i18n mock (PRD-19 governance) ─────────────────────────────────────────────
// react-i18next is mocked so `t(key, opts)` returns opts.defaultValue ?? key,
// which means the test assertions match the hardcoded English defaultValues in
// the component without needing the real locale files loaded.
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { defaultValue?: string; [k: string]: unknown }) =>
      opts?.defaultValue ?? key,
    i18n: { language: 'en-US' },
  }),
  Trans: ({ children }: { children: React.ReactNode }) => children,
}));

const options = [
  { id: 'c1', name: 'JSON & Data', icon: null, categorySlug: 'json-data' },
  { id: 'c2', name: 'Text', icon: null, categorySlug: 'text' },
];

describe('CategoryScopeSelect', () => {
  it('defaults to "All categories"', () => {
    render(<CategoryScopeSelect scope="all" options={options} onChange={vi.fn()} />);
    expect(screen.getByRole('combobox')).toHaveTextContent('All categories');
  });
  it('calls onChange with the chosen category id', async () => {
    // pointerEventsCheck: 0 is required because Radix Select's portal content
    // is appended to document.body and jsdom reports pointer-events: none for
    // elements rendered outside the component tree root.
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const onChange = vi.fn();
    render(<CategoryScopeSelect scope="all" options={options} onChange={onChange} />);
    await user.click(screen.getByRole('combobox'));
    await user.click(await screen.findByText('Text'));
    expect(onChange).toHaveBeenCalledWith('c2');
  });
});
