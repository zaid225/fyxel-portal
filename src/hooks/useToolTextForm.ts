// Thin generalization of the AI Text Humanizer's controlled-RHF wiring
// (TextHumanizerPage.tsx) for any single/multi text-field tool form. The
// primary input is usually rendered by a shell component (ToolPageShell /
// StructuredToolShell / ProxyToolShell) rather than a native
// `<input {...register()}>`, so fields are driven in RHF's controlled-input
// mode: register once on mount, then read/write via `watch()` / `setValue()`.
//
// `mode: 'onChange'` gives live validation for footer counters + the Run gate,
// matching the humanizer's `isValid`-gated Run button.

import { useCallback, useEffect } from 'react';
import { useForm, type DefaultValues, type FieldPath } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';

export interface UseToolTextFormOptions<T extends Record<string, string>> {
  schema: z.ZodType<T>;
  defaultValues: T;
}

export interface UseToolTextFormResult<T extends Record<string, string>> {
  values: T;
  /** `setValue(k, v, { shouldValidate: true, shouldDirty: true })`. */
  setField: (k: keyof T, v: string) => void;
  /** zod message KEY SUFFIXES from `formState.errors[k]?.message`, keyed by field. */
  errors: Partial<Record<keyof T, string>>;
  isValid: boolean;
  /** The schema-parsed (trimmed/normalized) output — call on submit. */
  getSubmitValues: () => T;
}

export function useToolTextForm<T extends Record<string, string>>({
  schema,
  defaultValues,
}: UseToolTextFormOptions<T>): UseToolTextFormResult<T> {
  const form = useForm<T>({
    // Generic `T extends Record<string, string>` is always structurally a
    // valid RHF `FieldValues`, but the zodResolver overloads can't see that
    // through the generic — same shape as the TS-generics gap RHF's own
    // docs call out for reusable form hooks.
    resolver: zodResolver(schema as never) as never,
    mode: 'onChange',
    defaultValues: defaultValues as DefaultValues<T>,
  });
  const { register, setValue, watch, formState, getValues } = form;
  const { errors, isValid } = formState; // read at top level so the proxy subscribes (RHF docs)

  // Field names are fixed for the lifetime of a given form instance (mirrors
  // the humanizer's `registerField('text'); registerField('styleSample');`
  // mount-once effect) — deliberately NOT re-run on every `defaultValues`
  // identity change.
  useEffect(() => {
    (Object.keys(defaultValues) as FieldPath<T>[]).forEach((k) => register(k));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [register]);

  const values = watch();

  const setField = useCallback(
    (k: keyof T, v: string) => {
      setValue(k as FieldPath<T>, v as never, { shouldValidate: true, shouldDirty: true });
    },
    [setValue],
  );

  // Deliberately NOT memoized: RHF's `formState.errors` can mutate its
  // existing object in place on resolve, so a `useMemo` keyed on its
  // reference can miss a clear-to-valid transition. Recomputing per render
  // is cheap (a handful of fields) and always reflects the latest state.
  const fieldErrors: Partial<Record<keyof T, string>> = {};
  for (const k of Object.keys(defaultValues) as (keyof T)[]) {
    const message = errors[k as FieldPath<T> & keyof typeof errors]?.message;
    if (typeof message === 'string') fieldErrors[k] = message;
  }

  const getSubmitValues = useCallback(() => schema.parse(getValues()), [schema, getValues]);

  return { values, setField, errors: fieldErrors, isValid, getSubmitValues };
}
