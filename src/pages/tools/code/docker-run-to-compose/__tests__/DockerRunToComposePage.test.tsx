// Smoke tests for DockerRunToComposePage (TOOL-code.docker_run_to_compose).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import DockerRunToComposePage from '@/pages/tools/code/docker-run-to-compose/DockerRunToComposePage';
import { SHIPPED_TOOL_PAGES, getShippedToolPage } from '@/pages/tools/_shipped';
import { findShippedToolFallback } from '@/pages/tools/_shipped/fallback-manifest';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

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

const FIXTURE_CATEGORY: PublicCategory = {
  id: 'cat_code',
  slug: 'code',
  name: 'Code & Dev Tools',
  icon: 'Code2',
  description: 'Code tools.',
  sort_order: 40,
  is_active: true,
  metadata: null,
  tools: [],
};
const FIXTURE_TOOL: PublicTool = {
  id: 'code.docker_run_to_compose',
  slug: 'docker-run-to-compose',
  category_id: 'cat_code',
  name: 'Docker Run to Compose',
  description_md: 'Docker run → compose.',
  input_type: 'textarea',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 84,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/docker-run-to-compose']}>
        <DockerRunToComposePage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async () => undefined },
      configurable: true,
    });
  }
});

describe('DockerRunToComposePage — registry', () => {
  it('is registered + fallback resolves + prior code fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['code.docker_run_to_compose']).toBeDefined();
    expect(getShippedToolPage('code.docker_run_to_compose')).toBeDefined();
    expect(findShippedToolFallback('code', 'docker-run-to-compose')).not.toBeNull();
    expect(findShippedToolFallback('code', 'curl-converter')).not.toBeNull();
    expect(findShippedToolFallback('code', 'cron-generator')).not.toBeNull();
  });
});

describe('DockerRunToComposePage — render + happy path', () => {
  it('converts a redis docker run command to compose YAML', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByTestId('docker-output-placeholder')).toBeInTheDocument();

    const ta = (await screen.findByTestId('docker-command')) as HTMLTextAreaElement;
    fireEvent.change(ta, {
      target: { value: 'docker run -d --name redis -p 6379:6379 redis:7-alpine' },
    });
    await user.click(screen.getByTestId('docker-run'));

    const out = await screen.findByTestId('docker-output');
    expect(out.textContent).toContain('services:');
    expect(out.textContent).toContain('image: redis:7-alpine');
    expect(out.textContent).toContain('6379:6379');
    expect(screen.getByTestId('docker-service').textContent).toBe('redis');
  });
});

describe('DockerRunToComposePage — runner contracts (direct)', () => {
  it('parses -p / -v / -e / --name / --restart flags', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.docker_run_to_compose',
      inputs: {
        command:
          'docker run -d --name web -p 8080:80 -v ./data:/var/data -e NODE_ENV=production --restart unless-stopped nginx:1.27',
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    const yaml = result.outputs.yaml as string;
    expect(yaml).toContain('image: nginx:1.27');
    expect(yaml).toContain('container_name: web');
    expect(yaml).toContain('restart: unless-stopped');
    expect(yaml).toContain('8080:80');
    expect(yaml).toContain('./data:/var/data');
    expect(yaml).toContain('NODE_ENV');
    expect(result.outputs.service).toBe('web');
  });

  it('infers service name from image when --name is omitted', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.docker_run_to_compose',
      inputs: { command: 'docker run postgres:16' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.service).toBe('postgres');
  });

  it('missing command → VALIDATION_FAILED', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.docker_run_to_compose',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('command with no image name → VALIDATION_FAILED', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.docker_run_to_compose',
      inputs: { command: 'docker run -d --name only-flags' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('DockerRunToComposePage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).docker_run_to_compose as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'command_label',
      'command_placeholder',
      'command_help',
      'run_cta',
      'service_label',
      'yaml_aria',
      'download_cta',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
  });
});
