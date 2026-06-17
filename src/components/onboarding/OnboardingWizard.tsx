// OnboardingWizard (T-407 — signup → first value).
//
// A 3-step, skippable wizard rendered in a Radix Dialog (focus trap + ESC +
// overlay click handled by the primitive). Steps:
//   0. Welcome      — brief intro.
//   1. Use-case     — single-select picker (ONBOARDING_USE_CASES).
//   2. First-tool   — CTA into the category that matches the pick, resolved
//                     against the live catalog (falls back to /tools).
//
// Persistence (T-407 contract via useUpdateOnboarding):
//   - Each forward advance PATCHes `step` (+ `useCase` when leaving step 1).
//   - Finish / Skip / ESC / overlay PATCH `completed:true` and dismiss.
//
// The wizard opens at the persisted `step` (resume). It never blocks tools —
// dismissing it just lands the user wherever they already were.
//
// All copy is i18n-keyed (`onboarding` namespace). The component is mounted
// inside its own Suspense boundary by OnboardingGate, so the lazy namespace
// fetch never blocks app paint.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, Check, Loader2, Sparkles } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { resolveIcon } from '@/lib/lucide-icons';
import { telemetry } from '@/lib/telemetry';
import { useUpdateOnboarding, type OnboardingState } from '@/hooks/useOnboarding';
import { useToolsCatalog } from '@/hooks/useToolsCatalog';
import {
  ONBOARDING_USE_CASES,
  findUseCase,
  type OnboardingUseCase,
} from './use-cases';

const TOTAL_STEPS = 3;

/** Clamp a persisted step into the valid range (defensive against bad data). */
function clampStep(step: number): number {
  if (!Number.isFinite(step)) return 0;
  return Math.min(Math.max(Math.trunc(step), 0), TOTAL_STEPS - 1);
}

interface OnboardingWizardProps {
  /** Initial state read from GET /api/me/onboarding (resume support). */
  initial: OnboardingState;
}

export function OnboardingWizard({ initial }: OnboardingWizardProps) {
  const { t } = useTranslation('onboarding');
  const navigate = useNavigate();
  const update = useUpdateOnboarding();
  const catalog = useToolsCatalog();

  // Local UI state. `open` drives the Dialog; we close it once the user
  // finishes or skips. `step` resumes from the server, then is local.
  const [open, setOpen] = useState(true);
  const [step, setStep] = useState(() => clampStep(initial.step));
  const [useCaseId, setUseCaseId] = useState<string | null>(initial.useCase);

  // Fire `onboarding.shown` exactly once per mount (the gate only mounts this
  // when completed:false, so this is one impression per incomplete session).
  const shownRef = useRef(false);
  useEffect(() => {
    if (shownRef.current) return;
    shownRef.current = true;
    telemetry.onboardingShown({ step });
  }, [step]);

  const selectedUseCase: OnboardingUseCase = useMemo(() => findUseCase(useCaseId), [useCaseId]);

  // Resolve the nudge target against the LIVE catalog so a CTA can never go
  // to a dead category. `/tools/<slug>` when the category exists, else the
  // catalog home.
  const nudgeHref = useMemo(() => {
    const slug = selectedUseCase.categorySlug;
    if (!slug) return '/tools';
    const exists = catalog.data?.some((c) => c.slug === slug && c.is_active);
    return exists ? `/tools/${slug}` : '/tools';
  }, [selectedUseCase.categorySlug, catalog.data]);

  // Persist `completed:true` and dismiss. Used by Skip, ESC, overlay, and the
  // final CTA. The dialog is closed optimistically (the PATCH is fire-and-
  // forget for dismissal — the gate won't re-prompt because the cache is
  // seeded by the mutation's onSuccess, and a failed PATCH simply means the
  // wizard reappears next session, which is the safe fallback).
  const complete = useCallback(
    (reason: 'finished' | 'skipped') => {
      if (reason === 'finished') {
        telemetry.onboardingCompleted({ use_case: useCaseId });
      } else {
        telemetry.onboardingSkipped({ step, use_case: useCaseId });
      }
      setOpen(false);
      update.mutate({ completed: true, ...(useCaseId ? { useCase: useCaseId } : {}) });
    },
    [update, useCaseId, step],
  );

  // Advance one step forward, persisting progress. When leaving the picker
  // (step 1) we also persist the chosen useCase.
  const advance = useCallback(() => {
    const next = clampStep(step + 1);
    telemetry.onboardingStepAdvanced({ from_step: step, to_step: next, use_case: useCaseId });
    setStep(next);
    update.mutate({
      step: next,
      ...(step === 1 && useCaseId ? { useCase: useCaseId } : {}),
    });
  }, [step, useCaseId, update]);

  const goBack = useCallback(() => {
    setStep((s) => clampStep(s - 1));
  }, []);

  // Final CTA: mark complete, then navigate into the nudge target.
  const startUsing = useCallback(() => {
    complete('finished');
    navigate(nudgeHref);
  }, [complete, navigate, nudgeHref]);

  // Radix calls onOpenChange(false) on ESC, overlay click, and the X button.
  // Treat any of those as a skip (PATCH completed:true) so the gate stops.
  const onOpenChange = useCallback(
    (next: boolean) => {
      if (!next && open) complete('skipped');
    },
    [open, complete],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-lg"
        data-testid="onboarding-wizard"
        // Keep focus inside; Radix already traps, but ensure the primary
        // action gets initial focus rather than the close button.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          const root = e.currentTarget as HTMLElement;
          root.querySelector<HTMLElement>('[data-onboarding-primary]')?.focus();
        }}
      >
        <StepProgress current={step} total={TOTAL_STEPS} label={t('progress.label', { current: step + 1, total: TOTAL_STEPS })} />

        {step === 0 && <WelcomeStep />}
        {step === 1 && (
          <UseCaseStep selectedId={useCaseId} onSelect={setUseCaseId} />
        )}
        {step === 2 && <NudgeStep useCase={selectedUseCase} />}

        <DialogFooter className="mt-2 sm:items-center sm:justify-between">
          {/* Skip — present on every step (left-aligned, low emphasis). */}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            onClick={() => complete('skipped')}
            data-testid="onboarding-skip"
          >
            {t('actions.skip')}
          </Button>

          <div className="flex items-center gap-2">
            {step > 0 && (
              <Button type="button" variant="outline" onClick={goBack} data-testid="onboarding-back">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                {t('actions.back')}
              </Button>
            )}

            {step < TOTAL_STEPS - 1 ? (
              <Button
                type="button"
                onClick={advance}
                disabled={step === 1 && !useCaseId}
                data-onboarding-primary
                data-testid="onboarding-continue"
              >
                {t('actions.continue')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            ) : (
              <Button
                type="button"
                onClick={startUsing}
                data-onboarding-primary
                data-testid="onboarding-finish"
              >
                {update.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                )}
                {t('actions.start')}
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Step progress — a simple segmented bar (lighter than a full Stepper, and
// avoids a new dep). Announced to screen readers via aria-label.
// ─────────────────────────────────────────────────────────────────────

function StepProgress({ current, total, label }: { current: number; total: number; label: string }) {
  return (
    <div
      className="flex items-center gap-1.5"
      role="progressbar"
      aria-valuemin={1}
      aria-valuemax={total}
      aria-valuenow={current + 1}
      aria-label={label}
    >
      {Array.from({ length: total }).map((_, i) => (
        <span
          key={i}
          className={cn(
            'h-1.5 flex-1 rounded-full transition-colors',
            i <= current ? 'bg-primary' : 'bg-muted',
          )}
        />
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Step 0 — Welcome
// ─────────────────────────────────────────────────────────────────────

function WelcomeStep() {
  const { t } = useTranslation('onboarding');
  return (
    <>
      <DialogHeader>
        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 sm:mx-0">
          <Sparkles className="h-6 w-6 text-primary" aria-hidden="true" />
        </div>
        <DialogTitle>{t('welcome.title')}</DialogTitle>
        <DialogDescription>{t('welcome.body')}</DialogDescription>
      </DialogHeader>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Step 1 — Use-case picker (single select)
//
// Rendered as a radiogroup of large clickable cards (better touch targets
// + recognition-over-recall than a <Select>). Keyboard: arrow keys move
// between options, Space/Enter selects (native radio semantics).
// ─────────────────────────────────────────────────────────────────────

function UseCaseStep({
  selectedId,
  onSelect,
}: {
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation('onboarding');
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('use_case.title')}</DialogTitle>
        <DialogDescription>{t('use_case.body')}</DialogDescription>
      </DialogHeader>

      <div role="radiogroup" aria-label={t('use_case.title')} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {ONBOARDING_USE_CASES.map((uc) => {
          const Icon = resolveIcon(uc.icon);
          const selected = selectedId === uc.id;
          return (
            <button
              key={uc.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onSelect(uc.id)}
              data-testid={`onboarding-usecase-${uc.id}`}
              className={cn(
                'flex flex-col items-start gap-1.5 rounded-lg border p-3 text-left transition-colors',
                'focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                'hover:bg-accent',
                selected ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border',
              )}
            >
              <span
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-md',
                  selected ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground',
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-sm font-medium">{t(`use_case.${uc.id}.label`)}</span>
              <span className="text-xs text-muted-foreground">{t(`use_case.${uc.id}.description`)}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Step 2 — First-tool nudge
// ─────────────────────────────────────────────────────────────────────

function NudgeStep({ useCase }: { useCase: OnboardingUseCase }) {
  const { t } = useTranslation('onboarding');
  const Icon = resolveIcon(useCase.icon);
  return (
    <>
      <DialogHeader>
        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 sm:mx-0">
          <Icon className="h-6 w-6 text-primary" aria-hidden="true" />
        </div>
        <DialogTitle>{t(`use_case.${useCase.id}.cta_title`)}</DialogTitle>
        <DialogDescription>{t(`use_case.${useCase.id}.cta`)}</DialogDescription>
      </DialogHeader>
      <p className="flex items-center gap-2 rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">
        <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
        {t('nudge.reassurance')}
      </p>
    </>
  );
}
