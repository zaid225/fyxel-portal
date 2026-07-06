// Component tests for <SharingActions> (SHARING-01 portal slice).
//
// What this pins
// --------------
//   - Channel filter — only the channels passed via the `channels` prop
//     render. Tools whose inventory entry omits a button MUST NOT see it
//     (compliance with TOOLS_INVENTORY.json sharing.social_buttons[]).
//   - Copy-link writes to clipboard + fires `share.copied` telemetry.
//   - Channel click opens window.open with the right intent URL + fires
//     `share.opened_on_channel` (covered by sharing.test.ts indirectly,
//     but verified end-to-end here through the component shell).
//   - Embed button opens the modal + the snippet is the canonical
//     iframe HTML from buildEmbedSnippet().
//   - Group has the correct ARIA role + label (a11y contract).
//
// Mock surface
// ------------
// We mount the real component against a real i18next instance (inline
// resource bundle for `sharing`) — no `react-i18next` mock — so the
// rendered text reflects what a user sees in production. Clipboard,
// telemetry, and `window.open` are spy'd on per-test to keep assertions
// scoped + avoid global state leakage between specs.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { SharingActions } from '@/components/sharing/SharingActions';
import { telemetry } from '@/lib/telemetry';
import sharingEn from '../../../../public/locales/en-US/sharing.json';

// ----- i18n harness ----------------------------------------------------------

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['sharing'],
    defaultNS: 'sharing',
    resources: { 'en-US': { sharing: sharingEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

function renderActions(props: Partial<React.ComponentProps<typeof SharingActions>> = {}) {
  const i18n = makeI18n();
  const defaults = {
    shortCode: 'abc12345',
    toolId: 'tool_json_formatter',
    canonicalUrl: 'https://app.fyxel.com/s/abc12345',
    ogTitle: 'My JSON, formatted',
  };
  return render(
    <I18nextProvider i18n={i18n}>
      <SharingActions {...defaults} {...props} />
    </I18nextProvider>,
  );
}

// ----- clipboard / window.open shims -----------------------------------------

const originalClipboard = navigator.clipboard;
const originalOpen = window.open;
let writeTextSpy: ReturnType<typeof vi.fn>;
let openSpy: ReturnType<typeof vi.fn>;

/**
 * userEvent v14's `setup()` installs its own clipboard stub on
 * `navigator.clipboard` that overrides anything set earlier in the test.
 * We must therefore (1) call `setup()` first and (2) reinstall our spy
 * after — otherwise the click handler's `copyToClipboard()` lands on
 * user-event's stub rather than our `writeTextSpy`. Wrap the dance in a
 * helper so every test follows the same order.
 */
function setupUser() {
  const user = userEvent.setup();
  writeTextSpy = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: writeTextSpy },
  });
  return user;
}

beforeEach(() => {
  openSpy = vi.fn().mockReturnValue(null);
  window.open = openSpy as unknown as typeof window.open;
});

afterEach(() => {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: originalClipboard,
  });
  window.open = originalOpen;
});

// ----- specs -----------------------------------------------------------------

describe('<SharingActions> — channel filter', () => {
  it('renders all eight channels by default', () => {
    renderActions();
    expect(screen.getByTestId('sharing-actions-copy-link')).toBeInTheDocument();
    expect(screen.getByTestId('sharing-actions-channel-twitter')).toBeInTheDocument();
    expect(screen.getByTestId('sharing-actions-channel-linkedin')).toBeInTheDocument();
    expect(screen.getByTestId('sharing-actions-channel-whatsapp')).toBeInTheDocument();
    expect(screen.getByTestId('sharing-actions-channel-facebook')).toBeInTheDocument();
    expect(screen.getByTestId('sharing-actions-channel-reddit')).toBeInTheDocument();
    expect(screen.getByTestId('sharing-actions-channel-email')).toBeInTheDocument();
    expect(screen.getByTestId('sharing-actions-embed')).toBeInTheDocument();
  });

  it('hides channels NOT in the passed-in channels prop', () => {
    renderActions({ channels: ['copy_link', 'twitter'] });
    expect(screen.getByTestId('sharing-actions-copy-link')).toBeInTheDocument();
    expect(screen.getByTestId('sharing-actions-channel-twitter')).toBeInTheDocument();
    expect(screen.queryByTestId('sharing-actions-channel-linkedin')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sharing-actions-channel-facebook')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sharing-actions-embed')).not.toBeInTheDocument();
  });

  it('preserves order of the channels prop (twitter-first override)', () => {
    renderActions({ channels: ['twitter', 'copy_link'] });
    const group = screen.getByTestId('sharing-actions');
    const buttons = within(group).getAllByRole('button');
    expect(buttons[0]).toHaveAttribute('data-testid', 'sharing-actions-channel-twitter');
    expect(buttons[1]).toHaveAttribute('data-testid', 'sharing-actions-copy-link');
  });
});

describe('<SharingActions> — copy_link', () => {
  it('writes the canonical URL to clipboard on click', async () => {
    const user = setupUser();
    renderActions();
    await user.click(screen.getByTestId('sharing-actions-copy-link'));
    await waitFor(() =>
      expect(writeTextSpy).toHaveBeenCalledWith('https://app.fyxel.com/s/abc12345'),
    );
  });

  it('fires share.copied telemetry with shortCode + toolId', async () => {
    const spy = vi.spyOn(telemetry, 'shareCopied');
    const user = setupUser();
    renderActions();
    await user.click(screen.getByTestId('sharing-actions-copy-link'));
    expect(spy).toHaveBeenCalledWith({ shortCode: 'abc12345', toolId: 'tool_json_formatter' });
    spy.mockRestore();
  });

  it('does NOT fire share.opened_on_channel for copy_link', async () => {
    const spy = vi.spyOn(telemetry, 'shareOpenedOnChannel');
    const user = setupUser();
    renderActions();
    await user.click(screen.getByTestId('sharing-actions-copy-link'));
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe('<SharingActions> — channel click', () => {
  it('opens the twitter intent URL in a new tab with noopener,noreferrer', async () => {
    const user = setupUser();
    renderActions();
    await user.click(screen.getByTestId('sharing-actions-channel-twitter'));
    expect(openSpy).toHaveBeenCalledWith(
      expect.stringContaining('https://twitter.com/intent/tweet'),
      '_blank',
      'noopener,noreferrer',
    );
    const url = openSpy.mock.calls[0][0] as string;
    expect(url).toContain('text=My%20JSON%2C%20formatted');
    expect(url).toContain('url=https%3A%2F%2Fapp.fyxel.com%2Fs%2Fabc12345');
  });

  it('fires share.opened_on_channel with the channel name', async () => {
    const spy = vi.spyOn(telemetry, 'shareOpenedOnChannel');
    const user = setupUser();
    renderActions();
    await user.click(screen.getByTestId('sharing-actions-channel-linkedin'));
    expect(spy).toHaveBeenCalledWith({ shortCode: 'abc12345', channel: 'linkedin' });
    spy.mockRestore();
  });
});

describe('<SharingActions> — embed modal', () => {
  it('opens the embed modal with the canonical iframe snippet', async () => {
    const user = setupUser();
    renderActions();
    await user.click(screen.getByTestId('sharing-actions-embed'));
    const snippet = (await screen.findByTestId(
      'sharing-actions-embed-snippet',
    )) as HTMLTextAreaElement;
    // RTL's toHaveValue does not accept asymmetric matchers, so substring
    // assertions go through `expect(string).toContain` instead.
    expect(snippet.value).toContain('<iframe src="');
    expect(snippet.value).toContain('/embed/s/abc12345');
    expect(snippet.value).toContain('width="600"');
    expect(snippet.value).toContain('height="400"');
  });

  it('fires share.opened_on_channel:embed_iframe when the modal opens', async () => {
    const spy = vi.spyOn(telemetry, 'shareOpenedOnChannel');
    const user = setupUser();
    renderActions();
    await user.click(screen.getByTestId('sharing-actions-embed'));
    expect(spy).toHaveBeenCalledWith({ shortCode: 'abc12345', channel: 'embed_iframe' });
    spy.mockRestore();
  });

  it('copies the snippet to clipboard via the modal copy button', async () => {
    const user = setupUser();
    renderActions();
    await user.click(screen.getByTestId('sharing-actions-embed'));
    const copyBtn = await screen.findByTestId('sharing-actions-embed-copy');
    await user.click(copyBtn);
    // Same microtask-drain reason as the copy-link test — the copy handler
    // awaits clipboard write asynchronously after the click dispatches.
    await waitFor(() =>
      expect(writeTextSpy).toHaveBeenCalledWith(
        expect.stringContaining('/embed/s/abc12345'),
      ),
    );
  });
});

describe('<SharingActions> — accessibility', () => {
  it('wraps the buttons in a labeled role=group landmark', () => {
    renderActions();
    const group = screen.getByRole('group', { name: /share/i });
    expect(group).toBe(screen.getByTestId('sharing-actions'));
  });

  it('every channel button exposes an aria-label resolved from the i18n bundle', () => {
    renderActions();
    expect(screen.getByTestId('sharing-actions-channel-twitter')).toHaveAttribute(
      'aria-label',
      sharingEn.channels.twitter,
    );
    expect(screen.getByTestId('sharing-actions-channel-email')).toHaveAttribute(
      'aria-label',
      sharingEn.channels.email,
    );
    expect(screen.getByTestId('sharing-actions-embed')).toHaveAttribute(
      'aria-label',
      sharingEn.channels.embed_iframe,
    );
  });
});
