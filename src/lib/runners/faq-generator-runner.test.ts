import { describe, expect, it } from 'vitest';
import { faqGenerator } from './generators-runner';

describe('faqGenerator (deterministic, offline)', () => {
  it('returns exactly `count` items, all source=random, with id/question/answer', async () => {
    const out = await faqGenerator({ count: 5, business_type: 'saas', question_style: 'informational', tone: 'friendly', answer_length: 'medium', seed: 'abc' });
    expect(out.items).toHaveLength(5);
    expect(out.items.every((i) => i.source === 'random')).toBe(true);
    expect(out.items.every((i) => i.id && i.question && i.answer)).toBe(true);
  });
  it('is deterministic for a fixed seed', async () => {
    const a = await faqGenerator({ count: 4, business_type: 'generic', seed: 'seed-1' });
    const b = await faqGenerator({ count: 4, business_type: 'generic', seed: 'seed-1' });
    expect(a.items.map((i) => i.question)).toEqual(b.items.map((i) => i.question));
  });
  it('differs for a different seed', async () => {
    const a = await faqGenerator({ count: 6, business_type: 'generic', seed: 's1' });
    const b = await faqGenerator({ count: 6, business_type: 'generic', seed: 's2' });
    expect(a.items.map((i) => i.question)).not.toEqual(b.items.map((i) => i.question));
  });
  it('caps count at the available pool size (no crash on large count)', async () => {
    const out = await faqGenerator({ count: 999, business_type: 'saas', seed: 'x' });
    expect(out.items.length).toBeGreaterThan(0);
    expect(out.items.length).toBeLessThanOrEqual(999);
  });
});
