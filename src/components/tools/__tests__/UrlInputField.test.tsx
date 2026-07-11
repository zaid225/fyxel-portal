// Tests for UrlInputField — label/placeholder/error rendering against the
// REAL en-US tools.json (catches missing/typo'd `shell.*` keys).
import type { ComponentProps } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import { UrlInputField } from '../UrlInputField';
import toolsEn from '../../../../public/locales/en-US/tools.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['tools'],
    defaultNS: 'tools',
    resources: {
      'en-US': {
        tools: { ...toolsEn, url_proxy: { url_label: 'URL to check' } },
      },
    },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

function renderField(props: Partial<ComponentProps<typeof UrlInputField>> = {}) {
  const i18n = makeI18n();
  const onChange = vi.fn();
  const utils = render(
    <I18nextProvider i18n={i18n}>
      <UrlInputField
        id="url-field"
        labelKey="url_proxy.url_label"
        value=""
        onChange={onChange}
        testid="uif-url"
        {...props}
      />
    </I18nextProvider>,
  );
  return { ...utils, onChange };
}

describe('UrlInputField', () => {
  it('renders the resolved label', () => {
    renderField();
    expect(screen.getByText('URL to check')).toBeInTheDocument();
  });

  it('renders a type="url" input wired to value/onChange', async () => {
    const user = userEvent.setup();
    const { onChange } = renderField({ value: 'exam' });
    const input = screen.getByTestId('uif-url') as HTMLInputElement;
    expect(input).toHaveAttribute('type', 'url');
    expect(input.value).toBe('exam');
    await user.type(input, 'p');
    expect(onChange).toHaveBeenCalledWith('examp');
  });

  it('renders no error line when errorKey is unset', () => {
    renderField();
    expect(screen.queryByTestId('uif-url-error')).toBeNull();
    expect(screen.getByTestId('uif-url')).not.toHaveAttribute('aria-invalid');
  });

  it('renders the invalid_url message and marks the input aria-invalid', () => {
    renderField({ errorKey: 'invalid_url' });
    const err = screen.getByTestId('uif-url-error');
    expect(err).toHaveTextContent("That doesn't look like a valid URL.");
    expect(err).toHaveAttribute('role', 'alert');
    expect(screen.getByTestId('uif-url')).toHaveAttribute('aria-invalid', 'true');
  });

  it('interpolates {max} into the url_too_long message', () => {
    renderField({ errorKey: 'url_too_long' });
    expect(screen.getByTestId('uif-url-error')).toHaveTextContent('URL is too long — keep it under 2048 characters.');
  });
});
