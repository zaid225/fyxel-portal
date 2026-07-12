// Tests for networking.port_checker: registration/locale smoke +
// schema-driven host/port validation (Task C-FE-net-india) + structured
// output rendering (open/closed status badge + latency + error reason).
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

const { mockRun } = vi.hoisted(() => ({ mockRun: vi.fn() }));
vi.mock('@/lib/runners/proxy-runner', () => ({ proxyRunner: { run: mockRun } }));

import PortCheckerPage from '@/pages/tools/networking/port-checker/PortCheckerPage';
import { SHIPPED_TOOL_PAGES } from '@/pages/tools/_shipped';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US', ns: ['tools'], defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn } },
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
  return i18n;
}
const CAT: PublicCategory = { id: 'c', slug: 'networking', name: 'networking', icon: 'X', description: '', sort_order: 1, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'networking.port_checker', slug: 'port-checker', category_id: 'c', name: 'Port Checker', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/networking/port-checker']}>
        <PortCheckerPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});
beforeEach(() => { mockRun.mockReset(); });

describe('PortCheckerPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['networking.port_checker']).toBeDefined(); });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).port_checker as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
  });
});

describe('PortCheckerPage — validation', () => {
  it('disables Run for an empty host (port defaults to a valid 80)', async () => {
    renderPage();
    expect(await screen.findByTestId('pc-run')).toBeDisabled();
    expect(screen.queryByTestId('pc-host-error')).not.toBeInTheDocument();
  });

  it('shows an inline error and keeps Run disabled for an invalid host', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('pc-host');
    await user.type(input, 'not a host!!');
    await waitFor(() => {
      expect(screen.getByTestId('pc-host-error')).toBeInTheDocument();
    });
    expect(screen.getByTestId('pc-run')).toBeDisabled();
  });

  it('shows an inline error and keeps Run disabled for an out-of-range port', async () => {
    const user = userEvent.setup();
    renderPage();
    const hostInput = await screen.findByTestId('pc-host');
    await user.type(hostInput, 'example.com');
    const portInput = screen.getByTestId('pc-port');
    await user.clear(portInput);
    await user.type(portInput, '99999');
    await waitFor(() => {
      expect(screen.getByTestId('pc-port-error')).toBeInTheDocument();
    });
    expect(screen.getByTestId('pc-run')).toBeDisabled();
  });

  it('enables Run for a valid host + port and a common-port button fills the port field', async () => {
    const user = userEvent.setup();
    renderPage();
    const hostInput = await screen.findByTestId('pc-host');
    await user.type(hostInput, 'example.com');
    await waitFor(() => expect(screen.getByTestId('pc-run')).toBeEnabled());
    await user.click(screen.getByTestId('pc-common-443'));
    expect(screen.getByTestId('pc-port')).toHaveValue(443);
    expect(screen.getByTestId('pc-run')).toBeEnabled();
  });

  // Task F fix 2c: port 25 (SMTP) is always VALIDATION_FAILED on the backend
  // (Cloudflare Workers can't open outbound SMTP) — don't advertise it as a
  // one-click "common port" shortcut.
  it('does not offer a common-port chip for port 25 (guaranteed backend rejection)', async () => {
    renderPage();
    await screen.findByTestId('pc-host');
    expect(screen.queryByTestId('pc-common-25')).not.toBeInTheDocument();
  });
});

describe('PortCheckerPage — structured output', () => {
  it('renders an open-port badge + latency', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: { host: 'example.com', port: 443, open: true, latency_ms: 42 },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const hostInput = await screen.findByTestId('pc-host');
    await user.type(hostInput, 'example.com');
    await user.click(screen.getByTestId('pc-common-443'));
    await waitFor(() => expect(screen.getByTestId('pc-run')).toBeEnabled());
    await user.click(screen.getByTestId('pc-run'));

    await waitFor(() => {
      expect(mockRun).toHaveBeenCalledWith(expect.objectContaining({
        inputs: { host: 'example.com', port: 443 },
      }));
    });
    expect(await screen.findByTestId('pc-status-badge')).toHaveTextContent('Open');
    expect(screen.getByTestId('pc-result')).toHaveTextContent('443');
    expect(screen.getByTestId('pc-latency')).toHaveTextContent('42');
  });

  it('renders a closed-port badge + error reason', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: { host: 'example.com', port: 25, open: false, latency_ms: null, error: 'connection timed out after 5000ms' },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const hostInput = await screen.findByTestId('pc-host');
    await user.type(hostInput, 'example.com');
    await waitFor(() => expect(screen.getByTestId('pc-run')).toBeEnabled());
    await user.click(screen.getByTestId('pc-run'));

    expect(await screen.findByTestId('pc-status-badge')).toHaveTextContent('Closed');
    expect(screen.getByTestId('pc-error-reason')).toHaveTextContent('connection timed out');
    expect(screen.queryByTestId('pc-latency')).not.toBeInTheDocument();
  });
});
