import { describe, it, expect } from 'vitest';

import {
  detectDocKind,
  base64ToBlob,
  docFilename,
  coveragePercent,
  DOC_KIND_MIME,
} from './document-preserve';

describe('detectDocKind', () => {
  it('detects docx by extension (case-insensitive)', () => {
    expect(detectDocKind({ name: 'Report.DOCX', type: '' })).toBe('docx');
  });
  it('detects pptx by extension', () => {
    expect(detectDocKind({ name: 'deck.pptx', type: '' })).toBe('pptx');
  });
  it('detects pdf by extension', () => {
    expect(detectDocKind({ name: 'paper.pdf', type: '' })).toBe('pdf');
  });
  it('detects by MIME when the extension is missing', () => {
    expect(detectDocKind({ name: 'blob', type: 'application/pdf' })).toBe('pdf');
    expect(detectDocKind({ name: 'blob', type: DOC_KIND_MIME.pptx })).toBe('pptx');
    expect(detectDocKind({ name: 'blob', type: DOC_KIND_MIME.docx })).toBe('docx');
  });
  it('returns null for unsupported kinds', () => {
    expect(detectDocKind({ name: 'notes.txt', type: 'text/plain' })).toBeNull();
    expect(detectDocKind({ name: 'image.png', type: 'image/png' })).toBeNull();
    expect(detectDocKind({ name: 'legacy.doc', type: 'application/msword' })).toBeNull();
  });
});

describe('base64ToBlob', () => {
  it('round-trips bytes with the given MIME', async () => {
    // "PK\x03\x04" (the OOXML/ZIP magic) base64-encodes to "UEsDBA=="
    const blob = base64ToBlob('UEsDBA==', DOC_KIND_MIME.docx);
    expect(blob.type).toBe(DOC_KIND_MIME.docx);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(Array.from(bytes)).toEqual([0x50, 0x4b, 0x03, 0x04]);
  });
});

describe('docFilename', () => {
  it('replaces the extension and appends -preserved', () => {
    expect(docFilename('My Report.docx', 'docx')).toBe('My Report-preserved.docx');
    expect(docFilename('slides.pptx', 'pptx')).toBe('slides-preserved.pptx');
    expect(docFilename('paper.PDF', 'pdf')).toBe('paper-preserved.pdf');
  });
  it('falls back to a default base name when empty', () => {
    expect(docFilename('', 'pdf')).toBe('document-preserved.pdf');
  });
});

describe('coveragePercent', () => {
  it('passes an already-percent value straight through (clamped, rounded)', () => {
    expect(coveragePercent(42)).toBe(42);
    expect(coveragePercent(42.6)).toBe(43);
    expect(coveragePercent(150)).toBe(100);
  });
  it('scales a 0–1 fraction to a percent', () => {
    expect(coveragePercent(0.42)).toBe(42);
    expect(coveragePercent(1)).toBe(100);
    expect(coveragePercent(0)).toBe(0);
  });
  it('guards against non-finite input', () => {
    expect(coveragePercent(Number.NaN)).toBe(0);
  });
});

describe('DOC_KIND_MIME', () => {
  it('maps every kind to an OOXML / pdf MIME', () => {
    expect(DOC_KIND_MIME.pdf).toBe('application/pdf');
    expect(DOC_KIND_MIME.docx).toContain('wordprocessingml');
    expect(DOC_KIND_MIME.pptx).toContain('presentationml');
  });
});
