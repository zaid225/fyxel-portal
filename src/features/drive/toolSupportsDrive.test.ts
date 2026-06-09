// Tests for toolSupportsDrive (Google Drive Phase 2 — Import).

import { describe, it, expect } from 'vitest';
import { toolSupportsDrive } from './toolSupportsDrive';

describe('toolSupportsDrive', () => {
  it('is true for file-bearing categories', () => {
    expect(toolSupportsDrive('file_conversion.epub_to_pdf')).toBe(true);
    expect(toolSupportsDrive('image.image_upscaler')).toBe(true);
    expect(toolSupportsDrive('media.video_compress')).toBe(true);
    expect(toolSupportsDrive('pdf.to_docx')).toBe(true);
    expect(toolSupportsDrive('svg.svg_to_png')).toBe(true);
  });

  it('is false for text/data/generator categories', () => {
    expect(toolSupportsDrive('text.case_converter')).toBe(false);
    expect(toolSupportsDrive('json_data.json_formatter')).toBe(false);
    expect(toolSupportsDrive('color.hex_to_rgb')).toBe(false);
    expect(toolSupportsDrive('encoding_security.sha1_hash')).toBe(false);
    expect(toolSupportsDrive('generators.uuid')).toBe(false);
  });

  it('accepts the hyphenated route-param form', () => {
    expect(toolSupportsDrive('file-conversion.epub-to-pdf')).toBe(true);
    expect(toolSupportsDrive('media.video-compress')).toBe(true);
  });

  it('is false for empty / category-less / nullish ids', () => {
    expect(toolSupportsDrive('')).toBe(false);
    expect(toolSupportsDrive(null)).toBe(false);
    expect(toolSupportsDrive(undefined)).toBe(false);
    expect(toolSupportsDrive('justaword')).toBe(false);
  });
});
