// Zod document schemas for the 4-tools "valuation" program (Phase 0, Task 5).
//
// Three documents:
//   - DeckDocSchema     — the PPT/deck editor's persisted document (slides).
//   - CardDocSchema     — the card/print editor's persisted document (pages,
//                         with a fixed print/digital preset that pins
//                         trim + bleed dimensions — see CARD_PRESETS).
//   - TemplateDocSchema — a saved template: `tool` says which editor it's
//                         for, `doc` is the corresponding DeckDoc/CardDoc,
//                         and `placeholders` lists the `{{snake_case}}`
//                         tokens the template's text elements reference.
//
// All three are `.strict()` — an unknown top-level key is a validation
// error, not a silently-dropped field. Elements are `.strict()` per-variant
// too, for the same reason (a stray key from an editor bug should fail loud,
// not sneak into persisted state).
//
// `version: z.literal(1)` on every doc pins the on-disk schema version so a
// future breaking format change has an explicit migration point rather than
// a silent shape drift.

import { z } from 'zod';

// ── Shared element base + discriminated union ──────────────────────────────

const baseElementSchema = z.object({
  id: z.string().min(1),
  x: z.number(),
  y: z.number(),
  w: z.number().positive(),
  h: z.number().positive(),
  angle: z.number().optional(),
  opacity: z.number().min(0).max(1).optional(),
  locked: z.boolean().optional(),
});

const textElementSchema = baseElementSchema
  .extend({
    type: z.literal('text'),
    text: z.string().max(5000),
    font: z.string(),
    size: z.number().positive(),
    color: z.string(),
    align: z.enum(['left', 'center', 'right']).optional(),
    lineHeight: z.number().optional(),
    weight: z.number().optional(),
  })
  .strict();

const imageElementSchema = baseElementSchema
  .extend({
    type: z.literal('image'),
    r2_key: z.string().min(1),
    fit: z.enum(['cover', 'contain', 'fill']).optional(),
  })
  .strict();

const shapeElementSchema = baseElementSchema
  .extend({
    type: z.literal('shape'),
    shape: z.enum(['rect', 'ellipse', 'line', 'triangle']),
    fill: z.string().optional(),
    stroke: z.string().optional(),
    strokeWidth: z.number().optional(),
  })
  .strict();

const chartDataPointSchema = z.object({ label: z.string(), value: z.number() });

const chartElementSchema = baseElementSchema
  .extend({
    type: z.literal('chart'),
    chartType: z.enum(['bar', 'line', 'pie']),
    data: z.array(chartDataPointSchema).max(50),
  })
  .strict();

const groupElementSchema = baseElementSchema
  .extend({
    type: z.literal('group'),
    children: z.array(z.string()),
  })
  .strict();

export const ElementSchema = z.discriminatedUnion('type', [
  textElementSchema,
  imageElementSchema,
  shapeElementSchema,
  chartElementSchema,
  groupElementSchema,
]);
export type DocElement = z.infer<typeof ElementSchema>;

// ── DeckDoc (PPT/deck editor) ───────────────────────────────────────────────

const SlideSchema = z
  .object({
    id: z.string().min(1),
    elements: z.array(ElementSchema),
    notes: z.string().max(5000).default(''),
    bg: z.string().optional(),
  })
  .strict();

export const DeckDocSchema = z
  .object({
    version: z.literal(1),
    meta: z
      .object({
        title: z.string().max(120),
        theme: z.string(),
        palette: z.array(z.string()),
        fonts: z.array(z.string()),
      })
      .strict(),
    slides: z.array(SlideSchema).max(100),
  })
  .strict();
export type DeckDoc = z.infer<typeof DeckDocSchema>;

// ── CardDoc (card/print editor) ─────────────────────────────────────────────

/** Preset names, in the §4.2 order. Single source of truth for both the
 *  `preset` enum below and the `CARD_PRESETS` dimension table. */
export const CARD_PRESET_NAMES = [
  'business_card',
  'greeting_a6',
  'greeting_a5',
  'digital_square',
  'digital_story',
] as const;
export type CardPreset = (typeof CARD_PRESET_NAMES)[number];

/** Trim (final cut size) + bleed (trim + bleed margin) dimensions, in px.
 *  Digital presets have no print bleed, so bleed === trim for those. */
export const CARD_PRESETS: Record<
  CardPreset,
  { trimW: number; trimH: number; bleedW: number; bleedH: number }
> = {
  business_card: { trimW: 1050, trimH: 600, bleedW: 1125, bleedH: 675 },
  greeting_a6: { trimW: 1748, trimH: 1240, bleedW: 1819, bleedH: 1311 },
  greeting_a5: { trimW: 2480, trimH: 1748, bleedW: 2551, bleedH: 1819 },
  digital_square: { trimW: 1080, trimH: 1080, bleedW: 1080, bleedH: 1080 },
  digital_story: { trimW: 1080, trimH: 1920, bleedW: 1080, bleedH: 1920 },
};

const CardPageSchema = z
  .object({
    id: z.string().min(1),
    elements: z.array(ElementSchema),
    bg: z.string().optional(),
  })
  .strict();

export const CardDocSchema = z
  .object({
    version: z.literal(1),
    meta: z
      .object({
        title: z.string().max(120),
      })
      .strict(),
    preset: z.enum(CARD_PRESET_NAMES),
    pages: z.array(CardPageSchema).max(8),
  })
  .strict();
export type CardDoc = z.infer<typeof CardDocSchema>;

// ── TemplateDoc ──────────────────────────────────────────────────────────────

/** `{{snake_case}}` placeholder token, e.g. `{{company_name}}`. */
const PLACEHOLDER_RE = /^\{\{[a-z_]+\}\}$/;

export const TemplateDocSchema = z
  .object({
    version: z.literal(1),
    tool: z.enum(['ppt', 'card']),
    doc: z.union([DeckDocSchema, CardDocSchema]),
    placeholders: z.array(z.string().regex(PLACEHOLDER_RE)).default([]),
  })
  .strict()
  .refine(
    (val) => {
      if (val.tool === 'ppt') return DeckDocSchema.safeParse(val.doc).success;
      if (val.tool === 'card') return CardDocSchema.safeParse(val.doc).success;
      return false;
    },
    { message: 'doc does not match tool', path: ['doc'] },
  );
export type TemplateDoc = z.infer<typeof TemplateDocSchema>;
