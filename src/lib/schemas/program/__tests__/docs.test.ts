// Unit tests for the program document schemas (Phase 0 Task 5):
// DeckDocSchema, CardDocSchema, TemplateDocSchema, CARD_PRESETS.

import { describe, it, expect } from 'vitest';
import {
  DeckDocSchema,
  CardDocSchema,
  TemplateDocSchema,
  CARD_PRESETS,
  CARD_PRESET_NAMES,
} from '@/lib/schemas/program/docs';

function validTextElement(overrides: Record<string, unknown> = {}) {
  return {
    id: 'el1',
    type: 'text',
    x: 10,
    y: 20,
    w: 100,
    h: 50,
    text: 'Hello',
    font: 'Inter',
    size: 16,
    color: '#000000',
    ...overrides,
  };
}

function validDeckDoc(overrides: Record<string, unknown> = {}) {
  return {
    version: 1,
    meta: { title: 'My Deck', theme: 'default', palette: ['#fff', '#000'], fonts: ['Inter'] },
    slides: [
      {
        id: 's1',
        elements: [validTextElement()],
        notes: '',
      },
    ],
    ...overrides,
  };
}

function validCardDoc(overrides: Record<string, unknown> = {}) {
  return {
    version: 1,
    meta: { title: 'My Card' },
    preset: 'business_card',
    pages: [
      {
        id: 'p1',
        elements: [validTextElement()],
      },
    ],
    ...overrides,
  };
}

describe('DeckDocSchema', () => {
  it('parses a valid deck doc', () => {
    const r = DeckDocSchema.safeParse(validDeckDoc());
    expect(r.success).toBe(true);
  });

  it('defaults slide notes to empty string when omitted', () => {
    const doc = validDeckDoc();
    // @ts-expect-error deliberately omitting notes for the test
    delete doc.slides[0].notes;
    const r = DeckDocSchema.safeParse(doc);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.slides[0].notes).toBe('');
  });

  it('rejects an unknown top-level key (.strict())', () => {
    const r = DeckDocSchema.safeParse({ ...validDeckDoc(), extra: 'nope' });
    expect(r.success).toBe(false);
  });

  it('rejects an unknown element key (.strict() per-variant)', () => {
    const doc = validDeckDoc();
    (doc.slides[0].elements[0] as Record<string, unknown>).bogus = 'nope';
    const r = DeckDocSchema.safeParse(doc);
    expect(r.success).toBe(false);
  });

  it('rejects an element payload that does not match its discriminator', () => {
    // type: 'text' but carrying an image-only field, missing text-only fields.
    const doc = validDeckDoc({
      slides: [
        {
          id: 's1',
          elements: [{ id: 'el1', type: 'text', x: 0, y: 0, w: 10, h: 10, r2_key: 'img.png' }],
          notes: '',
        },
      ],
    });
    const r = DeckDocSchema.safeParse(doc);
    expect(r.success).toBe(false);
  });

  it('rejects a slide count over 100', () => {
    const slide = { id: 's', elements: [], notes: '' };
    const doc = validDeckDoc({ slides: Array.from({ length: 101 }, (_, i) => ({ ...slide, id: `s${i}` })) });
    const r = DeckDocSchema.safeParse(doc);
    expect(r.success).toBe(false);
  });

  it('rejects a version other than 1', () => {
    const r = DeckDocSchema.safeParse(validDeckDoc({ version: 2 }));
    expect(r.success).toBe(false);
  });

  it('accepts every element type', () => {
    const doc = validDeckDoc({
      slides: [
        {
          id: 's1',
          notes: '',
          elements: [
            validTextElement({ id: 'e1' }),
            { id: 'e2', type: 'image', x: 0, y: 0, w: 10, h: 10, r2_key: 'k.png' },
            { id: 'e3', type: 'shape', x: 0, y: 0, w: 10, h: 10, shape: 'rect' },
            {
              id: 'e4',
              type: 'chart',
              x: 0,
              y: 0,
              w: 10,
              h: 10,
              chartType: 'bar',
              data: [{ label: 'a', value: 1 }],
            },
            { id: 'e5', type: 'group', x: 0, y: 0, w: 10, h: 10, children: ['e1', 'e2'] },
          ],
        },
      ],
    });
    const r = DeckDocSchema.safeParse(doc);
    expect(r.success).toBe(true);
  });
});

describe('CardDocSchema', () => {
  it('parses a valid card doc', () => {
    const r = CardDocSchema.safeParse(validCardDoc());
    expect(r.success).toBe(true);
  });

  it('rejects an unknown preset', () => {
    const r = CardDocSchema.safeParse(validCardDoc({ preset: 'poster_a3' }));
    expect(r.success).toBe(false);
  });

  it('rejects more than 8 pages', () => {
    const page = { id: 'p', elements: [] };
    const r = CardDocSchema.safeParse(
      validCardDoc({ pages: Array.from({ length: 9 }, (_, i) => ({ ...page, id: `p${i}` })) }),
    );
    expect(r.success).toBe(false);
  });

  it('rejects an unknown top-level key (.strict())', () => {
    const r = CardDocSchema.safeParse({ ...validCardDoc(), extra: 'nope' });
    expect(r.success).toBe(false);
  });

  it('CARD_PRESETS has bleed == trim for digital presets and bleed > trim for print presets', () => {
    for (const name of CARD_PRESET_NAMES) {
      const p = CARD_PRESETS[name];
      if (name.startsWith('digital_')) {
        expect(p.bleedW).toBe(p.trimW);
        expect(p.bleedH).toBe(p.trimH);
      } else {
        expect(p.bleedW).toBeGreaterThan(p.trimW);
        expect(p.bleedH).toBeGreaterThan(p.trimH);
      }
    }
  });

  it('CARD_PRESETS matches the §4.2 dimension table exactly', () => {
    expect(CARD_PRESETS.business_card).toEqual({ trimW: 1050, trimH: 600, bleedW: 1125, bleedH: 675 });
    expect(CARD_PRESETS.greeting_a6).toEqual({ trimW: 1748, trimH: 1240, bleedW: 1819, bleedH: 1311 });
    expect(CARD_PRESETS.greeting_a5).toEqual({ trimW: 2480, trimH: 1748, bleedW: 2551, bleedH: 1819 });
    expect(CARD_PRESETS.digital_square).toEqual({ trimW: 1080, trimH: 1080, bleedW: 1080, bleedH: 1080 });
    expect(CARD_PRESETS.digital_story).toEqual({ trimW: 1080, trimH: 1920, bleedW: 1080, bleedH: 1920 });
  });
});

describe('TemplateDocSchema', () => {
  it('parses a valid ppt template', () => {
    const r = TemplateDocSchema.safeParse({
      version: 1,
      tool: 'ppt',
      doc: validDeckDoc(),
      placeholders: ['{{company_name}}'],
    });
    expect(r.success).toBe(true);
  });

  it('parses a valid card template', () => {
    const r = TemplateDocSchema.safeParse({
      version: 1,
      tool: 'card',
      doc: validCardDoc(),
      placeholders: [],
    });
    expect(r.success).toBe(true);
  });

  it('defaults placeholders to [] when omitted', () => {
    const r = TemplateDocSchema.safeParse({ version: 1, tool: 'ppt', doc: validDeckDoc() });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.placeholders).toEqual([]);
  });

  it('rejects a malformed placeholder token', () => {
    const r = TemplateDocSchema.safeParse({
      version: 1,
      tool: 'ppt',
      doc: validDeckDoc(),
      placeholders: ['{{Company Name}}'],
    });
    expect(r.success).toBe(false);
  });

  it('rejects tool/doc mismatch — tool "ppt" with a CardDoc payload', () => {
    const r = TemplateDocSchema.safeParse({
      version: 1,
      tool: 'ppt',
      doc: validCardDoc(),
      placeholders: [],
    });
    expect(r.success).toBe(false);
  });

  it('rejects tool/doc mismatch — tool "card" with a DeckDoc payload', () => {
    const r = TemplateDocSchema.safeParse({
      version: 1,
      tool: 'card',
      doc: validDeckDoc(),
      placeholders: [],
    });
    expect(r.success).toBe(false);
  });
});
