// GenerationTimeline — component tests (blog-pillars §4 portal slice).
// react-i18next's t echoes the key (PublishPanel convention) so assertions
// target testids + data-status, never English copy. No live API calls.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en-US' },
  }),
}));

import { GenerationTimeline, formatStageDuration } from '../GenerationTimeline';
import type { BlogStageLogEntry } from '../BlogWriterContext';

const HEADINGS = { s1: 'Intro', s2: 'Body' };

function entry(partial: Partial<BlogStageLogEntry>): BlogStageLogEntry {
  return { phase: 'research', sectionId: null, status: 'done', startedAt: 0, durationMs: 1200, ...partial };
}

describe('GenerationTimeline', () => {
  it('renders nothing when the log is empty', () => {
    const { container } = render(
      <GenerationTimeline entries={[]} sectionHeadings={HEADINGS} busy={false} onRerun={() => {}} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders one row per entry with its status', () => {
    render(
      <GenerationTimeline
        entries={[
          entry({ phase: 'research', status: 'done' }),
          entry({ phase: 'write_section', sectionId: 's1', status: 'running', durationMs: undefined }),
          entry({ phase: 'audit', status: 'failed' }),
        ]}
        sectionHeadings={HEADINGS}
        busy={false}
        onRerun={() => {}}
      />,
    );
    expect(screen.getByTestId('blog-timeline-row-0')).toHaveAttribute('data-status', 'done');
    expect(screen.getByTestId('blog-timeline-row-1')).toHaveAttribute('data-status', 'running');
    expect(screen.getByTestId('blog-timeline-row-2')).toHaveAttribute('data-status', 'failed');
  });

  it('only FAILED rows expose a Re-run button; clicking passes the entry through', () => {
    const failed = entry({ phase: 'write_section', sectionId: 's2', status: 'failed' });
    const onRerun = vi.fn();
    render(
      <GenerationTimeline
        entries={[entry({ phase: 'research', status: 'done' }), failed]}
        sectionHeadings={HEADINGS}
        busy={false}
        onRerun={onRerun}
      />,
    );
    expect(screen.queryByTestId('blog-timeline-rerun-0')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('blog-timeline-rerun-1'));
    expect(onRerun).toHaveBeenCalledTimes(1);
    expect(onRerun).toHaveBeenCalledWith(failed);
  });

  it('disables Re-run while the pipeline is busy', () => {
    render(
      <GenerationTimeline
        entries={[entry({ status: 'failed' })]}
        sectionHeadings={HEADINGS}
        busy
        onRerun={() => {}}
      />,
    );
    expect(screen.getByTestId('blog-timeline-rerun-0')).toBeDisabled();
  });

  it('shows the honest free-retry note only when a failure exists', () => {
    const { rerender } = render(
      <GenerationTimeline entries={[entry({ status: 'done' })]} sectionHeadings={HEADINGS} busy={false} onRerun={() => {}} />,
    );
    expect(screen.queryByTestId('blog-timeline-retry-note')).not.toBeInTheDocument();
    rerender(
      <GenerationTimeline entries={[entry({ status: 'failed' })]} sectionHeadings={HEADINGS} busy={false} onRerun={() => {}} />,
    );
    expect(screen.getByTestId('blog-timeline-retry-note')).toBeInTheDocument();
  });

  it('is collapsible — toggling hides the rows', () => {
    render(
      <GenerationTimeline entries={[entry({})]} sectionHeadings={HEADINGS} busy={false} onRerun={() => {}} />,
    );
    expect(screen.getByTestId('blog-timeline-rows')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('blog-timeline-toggle'));
    expect(screen.queryByTestId('blog-timeline-rows')).not.toBeInTheDocument();
  });

  it('formatStageDuration renders tenths of seconds with a 0.1s floor', () => {
    expect(formatStageDuration(1234)).toBe('1.2s');
    expect(formatStageDuration(40)).toBe('0.1s');
    expect(formatStageDuration(0)).toBe('0.1s');
  });
});
