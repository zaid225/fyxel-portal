import { describe, it, expect } from 'vitest';
import { AI_RUNNER_TOOL_IDS, SYSTEM_PROMPTS, MODEL_ROUTING } from './ai-runner';
import aiRunner from './ai-runner';

describe('ai-runner writing registration', () => {
  it('registers the three writing tools and the writing category', () => {
    for (const id of ['writing.reverse_outliner', 'writing.feedback_decoder', 'writing.outline_builder']) {
      expect(AI_RUNNER_TOOL_IDS).toContain(id);
      expect(SYSTEM_PROMPTS[id]).toBeTruthy();
      expect(MODEL_ROUTING[id]).toBeTruthy();
    }
    expect(aiRunner.categories).toContain('writing');
  });

  it('registers the two Tier-3 writing tools', () => {
    for (const id of ['writing.argument_mapper', 'writing.clarity_pass']) {
      expect(AI_RUNNER_TOOL_IDS).toContain(id);
      expect(SYSTEM_PROMPTS[id]).toBeTruthy();
      expect(MODEL_ROUTING[id]).toBeTruthy();
    }
  });
});
