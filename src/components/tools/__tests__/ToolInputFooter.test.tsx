// Tests for ToolInputFooter — counter formats, softLimit styling, and the
// validation error line render against the REAL en-US tools.json (catches
// missing/typo'd `shell.*` keys, not just component logic).
import type { ComponentProps } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import { ToolInputFooter } from '../ToolInputFooter';
import toolsEn from '../../../../public/locales/en-US/tools.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['tools'],
    defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

function renderFooter(props: Partial<ComponentProps<typeof ToolInputFooter>> = {}) {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <ToolInputFooter value="" testidPrefix="tif" {...props} />
    </I18nextProvider>,
  );
}

describe('ToolInputFooter', () => {
  it('renders the maxless char counter via shell.input_chars', () => {
    renderFooter({ value: 'hello' });
    expect(screen.getByTestId('tif-input-count')).toHaveTextContent('5 characters');
  });

  it('renders the max-bounded counter via shell.char_counter', () => {
    renderFooter({ value: 'hello', max: 100 });
    expect(screen.getByTestId('tif-input-count')).toHaveTextContent('5 / 100 characters');
  });

  it('renders the word counter when showWords is set', () => {
    renderFooter({ value: 'one two three', showWords: true });
    expect(screen.getByTestId('tif-word-count')).toHaveTextContent('3 words');
  });

  it('omits the word counter by default', () => {
    renderFooter({ value: 'one two three' });
    expect(screen.queryByTestId('tif-word-count')).toBeNull();
  });

  it('applies destructive styling once value length exceeds max', () => {
    renderFooter({ value: 'a'.repeat(11), max: 10 });
    expect(screen.getByTestId('tif-input-count')).toHaveClass('text-destructive');
  });

  it('applies amber advisory styling once value length exceeds softLimit', () => {
    renderFooter({ value: 'a'.repeat(11), softLimit: 10 });
    expect(screen.getByTestId('tif-input-count')).toHaveClass('text-amber-600');
  });

  it('renders no error line when errorKey is unset', () => {
    renderFooter({ value: 'ok' });
    expect(screen.queryByTestId('tif-input-error')).toBeNull();
  });

  it('renders the required validation message for the "required" key', () => {
    renderFooter({ value: '', errorKey: 'required' });
    const err = screen.getByTestId('tif-input-error');
    expect(err).toHaveTextContent('Enter something to run this tool.');
    expect(err).toHaveAttribute('role', 'alert');
  });

  it('interpolates {max} into the text_too_long message', () => {
    renderFooter({ value: 'a'.repeat(30), max: 20, errorKey: 'text_too_long' });
    expect(screen.getByTestId('tif-input-error')).toHaveTextContent('Too long — keep it under 20 characters.');
  });

  it('renders every new validation_* key without falling back to the raw key', () => {
    const keys = [
      'required', 'text_too_long', 'no_letters', 'invalid_url', 'url_too_long',
      'invalid_host', 'invalid_port', 'invalid_handle', 'invalid_amount',
    ];
    for (const errorKey of keys) {
      const { unmount } = renderFooter({ value: 'x', max: 20, errorKey });
      const text = screen.getByTestId('tif-input-error').textContent ?? '';
      expect(text.startsWith('shell.validation_')).toBe(false);
      unmount();
    }
  });
});
