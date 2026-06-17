// Regression: profile → security → sessions rendered "Chrome 145 on null"
// because chromeLine interpolated a null OS (Clerk activity has no OS field).
// chromeLine must degrade gracefully and never emit "null"/"undefined".
import { describe, expect, it } from 'vitest';
import { chromeLine } from '../SessionsList';
import type { UserSession } from '@/hooks/useSessions';

const base = (client: Partial<UserSession['client']>): UserSession =>
  ({
    id: 's_1',
    is_current: true,
    status: 'active',
    last_active_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    expire_at: new Date().toISOString(),
    geo: { country: 'India', city: 'Indore', approx_ip_hash: 'x' },
    client: { browser: null, os: null, device_type: 'desktop', ...client },
  }) as UserSession;

describe('chromeLine', () => {
  it('browser + os → "Browser on OS"', () => {
    expect(chromeLine(base({ browser: 'Chrome 145', os: 'Windows' }))).toBe('Chrome 145 on Windows');
  });
  it('os null → browser only (no " on null")', () => {
    const out = chromeLine(base({ browser: 'Chrome 145.0.0.0', os: null }));
    expect(out).toBe('Chrome 145.0.0.0');
    expect(out).not.toMatch(/null|undefined/);
  });
  it('browser null → os only', () => {
    expect(chromeLine(base({ browser: null, os: 'macOS' }))).toBe('macOS');
  });
  it('both null → "Unknown device" (never "null")', () => {
    const out = chromeLine(base({ browser: null, os: null }));
    expect(out).toBe('Unknown device');
    expect(out).not.toMatch(/null|undefined/);
  });
  it('empty strings treated as missing', () => {
    expect(chromeLine(base({ browser: '  ', os: '' }))).toBe('Unknown device');
  });
});
