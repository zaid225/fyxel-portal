// Tests for networking.traceroute_simulator: registration/locale smoke +
// schema-driven host validation (Task C-FE-net-india) + structured output
// rendering (hop table + destination + the PROMINENT "simulated for
// education, not a real measurement" banner).
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

const { mockRun } = vi.hoisted(() => ({ mockRun: vi.fn() }));
vi.mock('@/lib/runners/proxy-runner', () => ({ proxyRunner: { run: mockRun } }));

import TracerouteSimulatorPage from '@/pages/tools/networking/traceroute-simulator/TracerouteSimulatorPage';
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
const TOOL: PublicTool = { id: 'networking.traceroute_simulator', slug: 'traceroute-simulator', category_id: 'c', name: 'Traceroute Simulator', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/networking/traceroute-simulator']}>
        <TracerouteSimulatorPage category={CAT} tool={TOOL} />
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

describe('TracerouteSimulatorPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['networking.traceroute_simulator']).toBeDefined(); });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).traceroute_simulator as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
  });
});

describe('TracerouteSimulatorPage — validation', () => {
  it('disables Run and has no error on an empty field', async () => {
    renderPage();
    expect(await screen.findByTestId('traceroute_simulator-run')).toBeDisabled();
    expect(screen.queryByTestId('traceroute_simulator-in-error')).not.toBeInTheDocument();
  });

  it('shows an inline error and keeps Run disabled for an invalid host', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('traceroute_simulator-in');
    await user.type(input, 'not a host!!');
    await waitFor(() => {
      expect(screen.getByTestId('traceroute_simulator-in-error')).toBeInTheDocument();
    });
    expect(screen.getByTestId('traceroute_simulator-run')).toBeDisabled();
  });

  it('clears the error and enables Run for a valid host', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('traceroute_simulator-in');
    await user.type(input, 'example.com');
    await waitFor(() => {
      expect(screen.getByTestId('traceroute_simulator-run')).toBeEnabled();
    });
    expect(screen.queryByTestId('traceroute_simulator-in-error')).not.toBeInTheDocument();
  });
});

describe('TracerouteSimulatorPage — structured output', () => {
  it('always renders the prominent "simulated" banner, hops, and destination', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: {
        host: 'example.com',
        ip: '93.184.216.34',
        simulated: true,
        hops: [
          { hop: 1, label: 'local gateway', latency_ms: 1 },
          { hop: 5, label: 'destination', ip: '93.184.216.34', latency_ms: 84 },
        ],
        destination: { country: 'United States', city: 'Los Angeles' },
        note: 'Simulated for education — not a real network measurement. Hops and latencies are synthesized from DNS + geo-IP data, not an actual traceroute.',
      },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('traceroute_simulator-in');
    await user.type(input, 'example.com');
    await waitFor(() => expect(screen.getByTestId('traceroute_simulator-run')).toBeEnabled());
    await user.click(screen.getByTestId('traceroute_simulator-run'));

    await waitFor(() => {
      expect(mockRun).toHaveBeenCalledWith(expect.objectContaining({
        inputs: { host: 'example.com' },
      }));
    });
    // The banner must always be present regardless of note content.
    const banner = await screen.findByTestId('traceroute_simulator-note');
    expect(banner).toHaveTextContent('Simulated for education');
    expect(banner).toHaveTextContent('not a real network measurement');

    const hopsTable = screen.getByTestId('traceroute_simulator-hops');
    expect(hopsTable).toHaveTextContent('local gateway');
    expect(hopsTable).toHaveTextContent('93.184.216.34');
    expect(screen.getByTestId('traceroute_simulator-destination')).toHaveTextContent('Los Angeles');
    expect(screen.getByTestId('traceroute_simulator-destination')).toHaveTextContent('United States');
  });

  it('degrades gracefully to the country-unknown template when geo-IP lookup fails', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: {
        host: 'example.com',
        ip: '93.184.216.34',
        simulated: true,
        hops: [{ hop: 1, label: 'local gateway', latency_ms: 1 }],
        destination: { country: 'unknown' },
        note: 'Simulated for education — not a real network measurement.',
      },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('traceroute_simulator-in');
    await user.type(input, 'example.com');
    await waitFor(() => expect(screen.getByTestId('traceroute_simulator-run')).toBeEnabled());
    await user.click(screen.getByTestId('traceroute_simulator-run'));

    expect(await screen.findByTestId('traceroute_simulator-note')).toBeInTheDocument();
    expect(screen.getByTestId('traceroute_simulator-destination')).toHaveTextContent('unknown');
  });
});
