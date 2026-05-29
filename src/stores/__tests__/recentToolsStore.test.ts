import { describe, it, expect, beforeEach } from 'vitest';
import { useRecentToolsStore, RECENT_TOOLS_LIMIT } from '@/stores/recentToolsStore';

beforeEach(() => {
  localStorage.clear();
  useRecentToolsStore.setState({ recentToolIds: [] });
});

describe('recentToolsStore', () => {
  it('records a tool id at the front', () => {
    useRecentToolsStore.getState().recordToolOpen('a');
    expect(useRecentToolsStore.getState().recentToolIds).toEqual(['a']);
  });
  it('moves an already-recorded id to the front (dedupe)', () => {
    const { recordToolOpen } = useRecentToolsStore.getState();
    recordToolOpen('a');
    recordToolOpen('b');
    recordToolOpen('a');
    expect(useRecentToolsStore.getState().recentToolIds).toEqual(['a', 'b']);
  });
  it(`caps the list at ${RECENT_TOOLS_LIMIT}`, () => {
    const { recordToolOpen } = useRecentToolsStore.getState();
    for (let i = 0; i < RECENT_TOOLS_LIMIT + 3; i++) recordToolOpen(`t${i}`);
    const ids = useRecentToolsStore.getState().recentToolIds;
    expect(ids).toHaveLength(RECENT_TOOLS_LIMIT);
    expect(ids[0]).toBe(`t${RECENT_TOOLS_LIMIT + 2}`);
  });
  it('ignores empty ids', () => {
    useRecentToolsStore.getState().recordToolOpen('');
    expect(useRecentToolsStore.getState().recentToolIds).toEqual([]);
  });
});
