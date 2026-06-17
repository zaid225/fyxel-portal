// is-ai-tool — lightweight predicate for AI-runner identification (FE-only).
//
// A tool is AI-powered iff its inventory tool_id is registered in the AI
// runner's LOCAL_HANDLERS or BACKEND_TOOLS sets (both exposed via the
// AI_RUNNER_TOOL_IDS export). The Set is built once at module load to keep
// repeated sidebar renders O(1).
//
// DO NOT import this helper from ai-runner.ts itself — that module must
// remain a leaf to avoid circular dependencies. This helper is a consumer.

import { AI_RUNNER_TOOL_IDS } from '@/lib/runners/ai-runner';
import type { PublicTool } from '@/hooks/useToolsCatalog';

const AI_TOOL_ID_SET = new Set<string>(AI_RUNNER_TOOL_IDS);

/**
 * True iff this tool is AI-powered (its inventory tool_id routes through
 * the AI runner). Accepts any object that carries `metadata` — the sidebar
 * `PublicTool`, the shell's `PublicTool`, etc.
 */
export function isAiTool(tool: Pick<PublicTool, 'metadata'>): boolean {
  const id = tool.metadata?.tool_id;
  return typeof id === 'string' && AI_TOOL_ID_SET.has(id);
}
