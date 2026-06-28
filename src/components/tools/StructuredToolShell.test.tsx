import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { StructuredToolShell } from './StructuredToolShell';

vi.mock('@/lib/runners/ai-runner', () => ({
  aiRunner: {
    run: vi.fn(async () => ({
      ok: true,
      outputs: { data: { paragraphs: [{ index: 0, claimed_point: 'X' }] }, model_used: 'm' },
      durationMs: 5,
    })),
  },
}));
vi.mock('@/lib/sharing/share-snapshot', () => ({ recordToolRun: vi.fn() }));
vi.mock('@/hooks/usePlan', () => ({ usePlan: () => ({ name: 'Free', planKey: 'free', isLoaded: true }) }));
vi.mock('@/hooks/useToolRestore', () => ({ useToolRestore: () => {} }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: any) => o?.defaultValue ?? k }) }));

describe('StructuredToolShell', () => {
  beforeEach(() => vi.clearAllMocks());
  it('renders outputs.data via the render prop after a run', async () => {
    render(
      <StructuredToolShell toolId="writing.reverse_outliner" toolFullSlug="/tools/writing/reverse-outliner"
        inputLabel="Draft" testidPrefix="ro">
        {(data) => <div data-testid="rendered">{(data as any).paragraphs[0].claimed_point}</div>}
      </StructuredToolShell>,
    );
    fireEvent.change(screen.getByTestId('ro-text'), { target: { value: 'p1\n\np2' } });
    fireEvent.click(screen.getByTestId('ro-run'));
    await waitFor(() => expect(screen.getByTestId('rendered')).toHaveTextContent('X'));
  });
});
