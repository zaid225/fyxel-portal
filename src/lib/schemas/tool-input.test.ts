import { describe, it, expect } from 'vitest';
import {
  makeTextSchema,
  normalizeUrl,
  toolUrlSchema,
  hostSchema,
  portSchema,
  handleSchema,
  amountSchema,
  TEXT_TOOL_MAX,
  URL_MAX,
} from './tool-input';

/** First zod issue message for a schema, or undefined if valid. */
function errKey(schema: { safeParse: (v: unknown) => { success: boolean; error?: { issues: { message: string }[] } } }, value: unknown) {
  const r = schema.safeParse(value);
  if (r.success) return undefined;
  return r.error?.issues[0]?.message;
}

describe('makeTextSchema', () => {
  it('rejects whitespace-only text with "required"', () => {
    const schema = makeTextSchema();
    expect(errKey(schema, '')).toBe('required');
    expect(errKey(schema, '   \n\t ')).toBe('required');
  });

  it('accepts valid text', () => {
    const schema = makeTextSchema();
    expect(schema.safeParse('Hello world').success).toBe(true);
  });

  it('rejects text over the max with "text_too_long"', () => {
    const schema = makeTextSchema();
    expect(errKey(schema, 'a'.repeat(TEXT_TOOL_MAX + 1))).toBe('text_too_long');
  });

  it('respects a custom max', () => {
    const schema = makeTextSchema({ max: 10 });
    expect(errKey(schema, 'a'.repeat(11))).toBe('text_too_long');
    expect(schema.safeParse('a'.repeat(10)).success).toBe(true);
  });

  it('requireLetters rejects digits-only text with "no_letters"', () => {
    const schema = makeTextSchema({ requireLetters: true });
    expect(errKey(schema, '12345 !!! ### 6789')).toBe('no_letters');
  });

  it('requireLetters accepts text containing letters', () => {
    const schema = makeTextSchema({ requireLetters: true });
    expect(schema.safeParse('has 1 letter').success).toBe(true);
  });

  it('omits the no_letters check when requireLetters is not set', () => {
    const schema = makeTextSchema();
    expect(schema.safeParse('12345').success).toBe(true);
  });
});

describe('normalizeUrl', () => {
  it('prepends https:// when no scheme is present', () => {
    expect(normalizeUrl('example.com')).toBe('https://example.com');
  });

  it('leaves an existing http(s) scheme untouched', () => {
    expect(normalizeUrl('https://example.com')).toBe('https://example.com');
    expect(normalizeUrl('http://example.com')).toBe('http://example.com');
  });

  it('trims surrounding whitespace', () => {
    expect(normalizeUrl('  example.com  ')).toBe('https://example.com');
  });
});

describe('toolUrlSchema', () => {
  it('accepts a schemeless URL', () => {
    expect(toolUrlSchema.safeParse('example.com').success).toBe(true);
  });

  it('accepts a full https URL', () => {
    expect(toolUrlSchema.safeParse('https://example.com').success).toBe(true);
  });

  it('accepts a schemeless URL with a path + query', () => {
    expect(toolUrlSchema.safeParse('sub.example.co.uk/path?q=1').success).toBe(true);
  });

  it('accepts an explicit http URL', () => {
    expect(toolUrlSchema.safeParse('http://example.com').success).toBe(true);
  });

  // SECURITY: scheme-smuggling must NOT be blindly re-prefixed with https://.
  // Every non-http(s) scheme (including the double-slash `javascript://` form
  // that new URL() would otherwise happily parse) must reject.
  it.each([
    'javascript://alert(1)',
    'JavaScript://alert(1)',
    'javascript:alert(1)',
    'ftp://example.com',
    'mailto:foo@bar.com',
    'file:///etc/passwd',
    'vbscript://x',
    'ws://x',
  ])('rejects the non-http(s) scheme %s with "invalid_url"', (bad) => {
    expect(errKey(toolUrlSchema, bad)).toBe('invalid_url');
  });

  it('rejects unparseable text with "invalid_url"', () => {
    expect(errKey(toolUrlSchema, 'not a url')).toBe('invalid_url');
  });

  it('rejects empty input with "required"', () => {
    expect(errKey(toolUrlSchema, '')).toBe('required');
  });

  it('rejects an over-long URL with "url_too_long"', () => {
    expect(errKey(toolUrlSchema, `https://example.com/${'a'.repeat(URL_MAX)}`)).toBe('url_too_long');
  });
});

describe('hostSchema', () => {
  it('accepts a valid hostname', () => {
    expect(hostSchema.safeParse('example.com').success).toBe(true);
  });

  it('accepts a valid IPv4 address', () => {
    expect(hostSchema.safeParse('192.168.1.1').success).toBe(true);
  });

  it('rejects an invalid host with "invalid_host"', () => {
    expect(errKey(hostSchema, 'not a host!')).toBe('invalid_host');
  });

  it('rejects empty input with "required"', () => {
    expect(errKey(hostSchema, '')).toBe('required');
  });
});

describe('portSchema', () => {
  it('rejects 0 with "invalid_port"', () => {
    expect(errKey(portSchema, 0)).toBe('invalid_port');
  });

  it('rejects 70000 with "invalid_port"', () => {
    expect(errKey(portSchema, 70000)).toBe('invalid_port');
  });

  it('accepts 443', () => {
    expect(portSchema.safeParse(443).success).toBe(true);
  });

  // Native <input type="number"> values arrive as strings — coercion must apply.
  it('coerces the string "443" to a valid 443', () => {
    const r = portSchema.safeParse('443');
    expect(r.success).toBe(true);
    expect(r.success && r.data).toBe(443);
  });

  it.each(['0', '70000', '', 'abc'])('rejects the string %o with "invalid_port"', (bad) => {
    expect(errKey(portSchema, bad)).toBe('invalid_port');
  });
});

describe('handleSchema', () => {
  it('strips a leading @', () => {
    const r = handleSchema.safeParse('@fyxel');
    expect(r.success).toBe(true);
    expect(r.success && r.data).toBe('fyxel');
  });

  it('rejects a 40-char handle with "invalid_handle"', () => {
    expect(errKey(handleSchema, 'a'.repeat(40))).toBe('invalid_handle');
  });

  it('accepts a valid handle', () => {
    expect(handleSchema.safeParse('fyxel_ai-01').success).toBe(true);
  });

  // Empty (post-strip) input yields 'required' like the other schemas.
  it('rejects empty input with "required"', () => {
    expect(errKey(handleSchema, '')).toBe('required');
  });

  it('rejects a bare "@" (empty after strip) with "required"', () => {
    expect(errKey(handleSchema, '@')).toBe('required');
  });
});

describe('amountSchema', () => {
  it('rejects 0 with "invalid_amount"', () => {
    expect(errKey(amountSchema, 0)).toBe('invalid_amount');
  });

  it('rejects -5 with "invalid_amount"', () => {
    expect(errKey(amountSchema, -5)).toBe('invalid_amount');
  });

  it('accepts a positive amount', () => {
    expect(amountSchema.safeParse(9.99).success).toBe(true);
  });

  // Native number inputs arrive as strings — coercion must apply.
  it('coerces the string "12.5" to a valid amount', () => {
    const r = amountSchema.safeParse('12.5');
    expect(r.success).toBe(true);
    expect(r.success && r.data).toBe(12.5);
  });

  it.each(['0', '-5', '', 'abc'])('rejects the string %o with "invalid_amount"', (bad) => {
    expect(errKey(amountSchema, bad)).toBe('invalid_amount');
  });
});
