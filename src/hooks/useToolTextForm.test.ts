// Smoke tests for useToolTextForm's controlled-RHF wiring. The hook leans on
// a couple of `as never` casts to bridge a generic-vs-FieldValues typing gap
// (see the comment in useToolTextForm.ts) — these tests exist to verify the
// runtime behavior those casts paper over still actually works.
import { describe, it, expect } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { z } from 'zod';
import { useToolTextForm } from './useToolTextForm';

const schema = z.object({
  text: z.string().trim().min(1, 'required').max(10, 'text_too_long'),
});

describe('useToolTextForm', () => {
  it('starts valid with the given default values', () => {
    const { result } = renderHook(() => useToolTextForm({ schema, defaultValues: { text: 'hello' } }));
    expect(result.current.values.text).toBe('hello');
  });

  it('setField updates the value and re-validates onChange', async () => {
    const { result } = renderHook(() => useToolTextForm({ schema, defaultValues: { text: '' } }));

    act(() => {
      result.current.setField('text', '');
    });
    await waitFor(() => expect(result.current.errors.text).toBe('required'));
    expect(result.current.isValid).toBe(false);

    act(() => {
      result.current.setField('text', 'ok');
    });
    await waitFor(() => expect(result.current.isValid).toBe(true));
    expect(result.current.errors.text).toBeUndefined();
    expect(result.current.values.text).toBe('ok');
  });

  it('surfaces the max-length key suffix', async () => {
    const { result } = renderHook(() => useToolTextForm({ schema, defaultValues: { text: '' } }));

    act(() => {
      result.current.setField('text', 'a'.repeat(11));
    });
    await waitFor(() => expect(result.current.errors.text).toBe('text_too_long'));
  });

  it('getSubmitValues returns the schema-parsed (trimmed) output', async () => {
    const { result } = renderHook(() => useToolTextForm({ schema, defaultValues: { text: '' } }));

    act(() => {
      result.current.setField('text', '  padded  ');
    });
    await waitFor(() => expect(result.current.isValid).toBe(true));
    expect(result.current.getSubmitValues()).toEqual({ text: 'padded' });
  });
});
