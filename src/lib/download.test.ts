import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { download } from './download';

// jsdom does not always implement the object-URL APIs; define no-op stand-ins
// so vi.spyOn has a function to wrap. restoreAllMocks unwinds the spies.
beforeEach(() => {
  if (typeof URL.createObjectURL !== 'function') {
    (URL as unknown as { createObjectURL: () => string }).createObjectURL = () => '';
  }
  if (typeof URL.revokeObjectURL !== 'function') {
    (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => {};
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('download', () => {
  it('builds a typed Blob, clicks an anchor, and revokes the object URL', () => {
    const click = vi.fn();
    const anchor = { href: '', download: '', click } as unknown as HTMLAnchorElement;
    const createEl = vi.spyOn(document, 'createElement').mockReturnValue(anchor);
    const createURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
    const revokeURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    download('faq.json', '{"ok":true}', 'application/json');

    expect(createEl).toHaveBeenCalledWith('a');
    const blobArg = createURL.mock.calls[0]![0] as Blob;
    expect(blobArg).toBeInstanceOf(Blob);
    expect(blobArg.type).toBe('application/json');
    expect(anchor.download).toBe('faq.json');
    expect(anchor.href).toBe('blob:mock-url');
    expect(click).toHaveBeenCalledTimes(1);
    expect(revokeURL).toHaveBeenCalledWith('blob:mock-url');
  });
});
