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
    // Internal-validation mode (no `canSubmit` passed) gates Run on the
    // internal schema's async (RHF + zodResolver) `isValid` — wait for it to
    // flip before clicking, mirroring AiPromptShell's validation tests.
    await waitFor(() => expect(screen.getByTestId('ro-run')).toBeEnabled());
    fireEvent.click(screen.getByTestId('ro-run'));
    await waitFor(() => expect(screen.getByTestId('rendered')).toHaveTextContent('X'));
  });

  // Task B2/B3 regression tests — the `canSubmit` two-mode contract (see the
  // shell's doc comment on the `canSubmit` prop).
  it('humanizer-style canSubmit={false} keeps Run disabled regardless of internal schema validity', () => {
    render(
      <StructuredToolShell
        toolId="ai.text_humanizer"
        toolFullSlug="/tools/ai/text-humanizer"
        inputLabel="Text"
        testidPrefix="hm2"
        value="hello world — plenty of valid text here"
        onValueChange={() => {}}
        canSubmit={false}
      >
        {(data) => <div>{String(data)}</div>}
      </StructuredToolShell>,
    );
    // The text would pass any plausible internal schema, but `canSubmit={false}`
    // (the humanizer's OWN RHF `isValid`) must be trusted UNCHANGED — the shell
    // must never override it with its own validation.
    expect(screen.getByTestId('hm2-run')).toBeDisabled();
    // No internal ToolInputFooter/error renders in `canSubmit` mode — the
    // humanizer supplies its own footer via `inputFooter`.
    expect(screen.queryByTestId('hm2-input-error')).toBeNull();
  });

  it('with no canSubmit prop, whitespace-only input keeps Run disabled via internal validation', async () => {
    render(
      <StructuredToolShell
        toolId="writing.reverse_outliner"
        toolFullSlug="/tools/writing/reverse-outliner"
        inputLabel="Draft"
        testidPrefix="ro2"
      >
        {(data) => <div>{String(data)}</div>}
      </StructuredToolShell>,
    );
    expect(screen.getByTestId('ro2-run')).toBeDisabled();
    fireEvent.change(screen.getByTestId('ro2-text'), { target: { value: '   \n  ' } });
    await waitFor(() => expect(screen.getByTestId('ro2-run')).toBeDisabled());
    const error = await screen.findByTestId('ro2-input-error');
    expect(error).toHaveAttribute('role', 'alert');
  });
});
