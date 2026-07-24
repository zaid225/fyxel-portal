import { describe, expect, it } from 'vitest';

import { textToHtml, textToPdfBlob } from '@/lib/tools/export-text';

describe('export-text — textToPdfBlob robustness', () => {
  it('does not throw on tabs / control chars (WinAnsi cannot encode these)', async () => {
    // A literal tab (0x09) and a carriage return (0x0D) are <= 0xFF, so the old
    // `[^\x00-\xFF]` filter let them through → pdf-lib threw "WinAnsi cannot encode".
    const text = ['col1\tcol2\tcol3', 'a line\r with a CR', 'ctrl\x01\x1f chars'].join('\n');
    const blob = await textToPdfBlob(text);
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(0);
  });

  it('does not throw on the WinAnsi 0x80-0x9F gap or non-Latin scripts', async () => {
    const text = 'gap:\x81\x8d\x9d bullet:• cyrillic:Привет cjk:日本語';
    const blob = await textToPdfBlob(text);
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(0);
  });

  it('does not throw on a very long unbroken token (URL/base64)', async () => {
    const text = 'x'.repeat(5000);
    const blob = await textToPdfBlob(text);
    expect(blob.size).toBeGreaterThan(0);
  });
});

describe('export-text — textToHtml', () => {
  it('escapes HTML metacharacters', () => {
    const html = textToHtml('<script>alert(1)</script> & "q"', 'T & <x>');
    expect(html).not.toContain('<script>alert(1)');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('<title>T &amp; &lt;x&gt;</title>');
  });
});
