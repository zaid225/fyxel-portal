// Smoke tests for GitignoreGeneratorPage (TOOL-code.gitignore_generator).
import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import GitignoreGeneratorPage from '@/pages/tools/code/gitignore-generator/GitignoreGeneratorPage';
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
  id: 'code.gitignore_generator',
  slug: 'gitignore-generator',
  category_id: 'cat_code',
  name: '.gitignore Generator',
  description_md: 'Gitignore generator.',
  input_type: 'text',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 83,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/gitignore-generator']}>
        <GitignoreGeneratorPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('GitignoreGeneratorPage — registry', () => {
  it('is registered + fallback resolves + prior fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['code.gitignore_generator']).toBeDefined();
    expect(getShippedToolPage('code.gitignore_generator')).toBeDefined();
    expect(findShippedToolFallback('code', 'gitignore-generator')).not.toBeNull();
    expect(findShippedToolFallback('code', 'regex-to-english')).not.toBeNull();
  });
});

describe('GitignoreGeneratorPage — render + happy path', () => {
  it('generates a node .gitignore from the default selection', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByTestId('gitignore-output-placeholder')).toBeInTheDocument();

    // Default selection is `node`. Just click run.
    await user.click(screen.getByTestId('gitignore-run'));

    const out = await screen.findByTestId('gitignore-output');
    expect(out.textContent).toContain('node_modules');
    expect(out.textContent).toContain('# Node');
  });

  it('adding python preset concatenates both sections', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByTestId('gitignore-python'));
    await user.click(screen.getByTestId('gitignore-run'));

    const out = await screen.findByTestId('gitignore-output');
    expect(out.textContent).toContain('# Node');
    expect(out.textContent).toContain('# Python');
    expect(out.textContent).toContain('__pycache__');
  });
});

describe('GitignoreGeneratorPage — runner contracts (direct)', () => {
  it('array form of languages produces sections per entry', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.gitignore_generator',
      inputs: { languages: ['rust', 'go'] },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.content as string).toContain('# Rust');
    expect(result.outputs.content as string).toContain('# Go');
    expect((result.outputs.unknown_languages as string[]).length).toBe(0);
  });

  it('string form (comma-separated) works + unknown languages collected', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.gitignore_generator',
      inputs: { languages: 'node, fortran, java' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.content as string).toContain('# Node');
    expect(result.outputs.content as string).toContain('# Java');
    expect((result.outputs.unknown_languages as string[])).toContain('fortran');
  });

  it('all-unknown languages → VALIDATION_FAILED', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.gitignore_generator',
      inputs: { languages: ['fortran', 'cobol'] },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('empty languages → VALIDATION_FAILED', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.gitignore_generator',
      inputs: { languages: [] },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('GitignoreGeneratorPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).gitignore_generator as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'languages_heading',
      'languages_help',
      'preset_node',
      'preset_python',
      'preset_java',
      'preset_go',
      'preset_rust',
      'preset_ruby',
      'preset_swift',
      'preset_csharp',
      'run_cta',
      'no_selection_hint',
      'content_aria',
      'download_cta',
      'unknown_title',
      'unknown_blurb',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
  });
});
