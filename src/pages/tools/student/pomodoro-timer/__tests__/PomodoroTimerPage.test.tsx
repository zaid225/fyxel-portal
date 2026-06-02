// Smoke tests for student.pomodoro_timer.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isSignedIn: false, isLoaded: true, userId: null }),
  useUser: () => ({ isSignedIn: false, isLoaded: true, user: null }),
}));

import PomodoroTimerPage from '@/pages/tools/student/pomodoro-timer/PomodoroTimerPage';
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
const CAT: PublicCategory = { id: 'cat_student', slug: 'student', name: 'Student & Academic', icon: 'GraduationCap', description: '', sort_order: 125, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'student.pomodoro_timer', slug: 'pomodoro-timer', category_id: 'cat_student', name: 'Pomodoro Timer', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 125, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/student/pomodoro-timer']}>
        <PomodoroTimerPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('PomodoroTimerPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['student.pomodoro_timer']).toBeDefined();
  });
  it('renders the timer ring at 25:00 by default', () => {
    renderPage();
    expect(screen.getByTestId('pomodoro-ring').getAttribute('data-phase')).toBe('focus');
    expect(screen.getByTestId('pomodoro-remaining').textContent).toBe('25:00');
  });
  it('toggles Start → Pause when the toggle button is clicked', () => {
    renderPage();
    const btn = screen.getByTestId('pomodoro-toggle');
    expect(btn.textContent).toContain('Start');
    fireEvent.click(btn);
    expect(btn.textContent).toContain('Pause');
  });
  it('decrements the remaining counter as time passes', () => {
    renderPage();
    fireEvent.click(screen.getByTestId('pomodoro-toggle'));
    act(() => { vi.advanceTimersByTime(3000); });
    expect(screen.getByTestId('pomodoro-remaining').textContent).toBe('24:57');
  });
  it('Reset returns to focus 25:00 and stops the timer', () => {
    renderPage();
    fireEvent.click(screen.getByTestId('pomodoro-toggle'));
    act(() => { vi.advanceTimersByTime(5000); });
    fireEvent.click(screen.getByTestId('pomodoro-reset'));
    expect(screen.getByTestId('pomodoro-remaining').textContent).toBe('25:00');
    expect(screen.getByTestId('pomodoro-toggle').textContent).toContain('Start');
  });
  it('Mute button toggles aria-pressed', () => {
    renderPage();
    const mute = screen.getByTestId('pomodoro-mute');
    expect(mute.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(mute);
    expect(mute.getAttribute('aria-pressed')).toBe('true');
  });
  it('Settings toggle expands the settings card', () => {
    renderPage();
    expect(screen.queryByTestId('pomodoro-settings-card')).toBeNull();
    fireEvent.click(screen.getByTestId('pomodoro-settings-toggle'));
    expect(screen.getByTestId('pomodoro-settings-card')).toBeInTheDocument();
  });
  it('Skip advances from focus to a break phase', () => {
    renderPage();
    expect(screen.getByTestId('pomodoro-ring').getAttribute('data-phase')).toBe('focus');
    fireEvent.click(screen.getByTestId('pomodoro-skip'));
    const next = screen.getByTestId('pomodoro-ring').getAttribute('data-phase');
    expect(next === 'short_break' || next === 'long_break').toBe(true);
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).pomodoro_timer as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'phase_focus', 'phase_short', 'phase_long', 'start', 'pause', 'skip']) {
      expect(block).toHaveProperty(k);
    }
  });
});
