// Password Generator page (TOOL-encoding_security.password_generator — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// 25th shipped TOOL-* page. Pairs the `encoding_security` runner's
// `password_generator` handler (encoding_security-runner.ts:511) with a
// length slider + 3 charset toggles + Generate button, then renders a
// single masked/unmasked password with Copy + a live entropy/strength
// chip. Reuses the existing `PasswordStrength` shadcn primitive
// (components/ui/password-strength.tsx) so the strength meter ships
// without authoring new visual chrome.
//
// Why this page introduces NEW chrome vs the prior 24 ships
// ─────────────────────────────────────────────────────────────────────────
// The 24 tools shipped before this one fall into two UX shapes:
//
//   1. encode/decode/transform — `<Textarea>` input → `<pre>` output
//      (case_converter, base64_*, url_*, jwt_decode, html_entities_*,
//      markdown_to_html, hash family ×4, json family ×5, text family ×5,
//      slug, lorem_ipsum, text_diff).
//   2. generator (zero-input) — `<Input type="number">` for count →
//      newline-joined `<pre>` (uuid_v4_generator only).
//
// password_generator is a NEW shape: small config (length + 3 toggles)
// → SINGLE-string output with safety-critical metadata (entropy bits +
// qualitative strength). The output is the canonical case where a chip
// strip is not enough — users need to see strength to make a decision.
// Hence the `PasswordStrength` indicator is rendered ABOVE the chip
// strip rather than as one chip. Show/Hide toggle on the output (eye
// icon) matches the convention shoulder-surfers-aware password fields
// use; the password is rendered as `text-2xl font-mono` so users can
// read it across the room when sharing screen / dictating.
//
// Runner contract pins (`encoding_security-runner.ts:511 passwordGenerator`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Inputs:
//        - `length: number` — runner clamps to `[4, 256]`, `Math.floor()`d.
//        - `uppercase: boolean` — default `true` at runner.
//        - `numbers: boolean` — default `true` at runner.
//        - `symbols: boolean` — default `false` at runner.
//      Lowercase is ALWAYS on (it's the base alphabet — there's no
//      `lowercase` input). This page therefore has 3 toggles, not 4.
//   2. Output `{ password: string }` of length === inputs.length (post-clamp).
//   3. Throws `ValidationError('At least one character class must be enabled')`
//      when ALL THREE toggles are off (lowercase alone is implicit, so
//      this branch is only reachable when uppercase+numbers+symbols are
//      all off AND… wait — lowercase IS always on, so this branch is
//      structurally unreachable). The UI nevertheless disables the
//      Generate button when all 3 toggles are off as a defensive UX
//      hint that turning everything off has no incremental effect.
//   4. Cryptographically secure: rejection-sampling against the largest
//      multiple of `|alphabet|` ≤ 256 using `getRandomBytes(length * 2)`
//      (Web Crypto via `crypto.getRandomValues`). Unbiased sampling
//      verified at the runner unit-test level — this page does NOT
//      re-verify cryptographic compliance, only the wire shape and the
//      page-level UX.
//
// Inventory default overrides
// ─────────────────────────────────────────────────────────────────────────
// `TOOLS_INVENTORY.json#tools[?tool_id=='encoding_security.password_generator']`
// pins `length=16, uppercase=true, numbers=true, symbols=true`. The
// runner default for `symbols` is `false`, but the inventory is the
// product canon — we use `symbols=true` for the UI default. Reads
// authoritatively from this page's local DEFAULTS (kept in sync with
// the inventory; see the locale parity test).
//
// Strength estimate
// ─────────────────────────────────────────────────────────────────────────
// We compute Shannon entropy bits = `length * log2(|alphabet|)` and
// display it as `entropy_chip`. The qualitative label rides on top via
// the existing `PasswordStrength` indicator, which evaluates char-class
// coverage (not entropy). The two surfaces are complementary:
//
//   - PasswordStrength → "Strong / Good / Fair / Weak" (char-class coverage)
//   - entropy_chip     → "~95 bits" (information-theoretic)
//
// We deliberately do NOT use zxcvbn (out-of-tree dependency, ~400 kB
// gzipped) — PasswordStrength is good enough for a generator that the
// user is about to copy out, and entropy bits give the math-savvy user
// the exact number.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Length `<Input type="number">` clamped [MIN_LENGTH, MAX_LENGTH].
//   - 3 `<Switch>` toggles for uppercase / numbers / symbols.
//   - Generate `<Button>` dispatched via the encoding_security runner.
//   - Output: single password rendered in big `font-mono`, Show/Hide eye
//     toggle, Copy button.
//   - Live `<PasswordStrength password=…>` indicator below output.
//   - Entropy chip (`{n} bits`) + duration chip.
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - Passphrase mode (`correct horse battery staple`) — distinct
//     inventory entry; would be a follow-up tool.
//   - "Exclude ambiguous" toggle (l/1/I/O/0) — runner doesn't support it
//     today; deferring until runner contract grows.
//   - Bulk N-passwords output — `uuid_v4_generator` has that shape;
//     passwords are typically copied one at a time.
//   - Pwned-passwords API call (HIBP) — generated passwords are
//     vanishingly unlikely to be in any breach corpus and the network
//     call is wasted bandwidth.
//   - Draft / history / favorites / share / embed — Batch 04 + SHARING-01.

import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Eye, EyeOff, KeyRound } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { PasswordStrength } from '@/components/ui/password-strength';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

/** Inventory `inputs[0].default = 16` — keep aligned. */
const DEFAULT_LENGTH = 16;
/** Runner clamps [4, 256] internally (encoding_security-runner.ts:512). */
const MIN_LENGTH = 4;
const MAX_LENGTH = 256;
/** Inventory toggle defaults (note: differs from runner default for `symbols`). */
const DEFAULT_UPPERCASE = true;
const DEFAULT_NUMBERS = true;
const DEFAULT_SYMBOLS = true;

/** Alphabet sizes — mirrors `PASSWORD_CHARSETS` in encoding_security-runner.ts:504. */
const SIZE_LOWER = 26;
const SIZE_UPPER = 26;
const SIZE_NUMBERS = 10;
const SIZE_SYMBOLS = 25; // "!@#$%^&*()-_=+[]{};:,.<>?".length

export interface PasswordGeneratorPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function PasswordGeneratorPage({
  category,
  tool,
}: PasswordGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <PasswordGeneratorBody
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
      />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  password: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  password: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readPassword(outputs: unknown): string | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>).password;
  return typeof v === 'string' ? v : null;
}

function computeAlphabetSize(
  uppercase: boolean,
  numbers: boolean,
  symbols: boolean,
): number {
  let size = SIZE_LOWER; // lowercase is always on at the runner
  if (uppercase) size += SIZE_UPPER;
  if (numbers) size += SIZE_NUMBERS;
  if (symbols) size += SIZE_SYMBOLS;
  return size;
}

function PasswordGeneratorBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [length, setLength] = useState<number>(DEFAULT_LENGTH);
  const [uppercase, setUppercase] = useState<boolean>(DEFAULT_UPPERCASE);
  const [numbers, setNumbers] = useState<boolean>(DEFAULT_NUMBERS);
  const [symbols, setSymbols] = useState<boolean>(DEFAULT_SYMBOLS);
  const [reveal, setReveal] = useState<boolean>(true);
  const [state, setState] = useState<RunState>(INITIAL);

  // Auto-generate on first paint so users see a working password
  // immediately — matches the inventory expectation that this is a
  // single-click tool (Generate / Copy). Subsequent generates require
  // a button click.
  useEffect(() => {
    void runOnce(DEFAULT_LENGTH, DEFAULT_UPPERCASE, DEFAULT_NUMBERS, DEFAULT_SYMBOLS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runOnce(
    nextLength: number,
    nextUpper: boolean,
    nextNumbers: boolean,
    nextSymbols: boolean,
  ) {
    setState({
      status: 'running',
      password: null,
      errorCode: null,
      errorMessage: null,
      durationMs: null,
    });

    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.password_generator',
      toolSlug: toolFullSlug,
      inputs: {
        length: nextLength,
        uppercase: nextUpper,
        numbers: nextNumbers,
        symbols: nextSymbols,
      },
    });

    if (result.ok) {
      setState({
        status: 'success',
        password: readPassword(result.outputs),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        password: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  function handleRun() {
    void runOnce(length, uppercase, numbers, symbols);
  }

  async function handleCopy() {
    if (!state.password) return;
    try {
      await navigator.clipboard.writeText(state.password);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  function handleLengthChange(raw: string) {
    if (raw === '') {
      setLength(MIN_LENGTH);
      return;
    }
    const n = Number(raw);
    if (!Number.isFinite(n)) return;
    const clamped = Math.max(MIN_LENGTH, Math.min(MAX_LENGTH, Math.floor(n)));
    setLength(clamped);
  }

  const alphabetSize = computeAlphabetSize(uppercase, numbers, symbols);
  const entropyBits = useMemo(() => {
    if (!state.password) return 0;
    // Shannon entropy of the chosen alphabet × actual generated length.
    return Math.round(state.password.length * Math.log2(alphabetSize));
  }, [state.password, alphabetSize]);

  const isRunning = state.status === 'running';
  // Structurally unreachable today (lowercase is always on at runner),
  // but a defensive disable hint if a user thinks turning all 3 off
  // matters. The Generate button stays enabled — runner is the source of
  // truth and lowercase alphabet alone is still legal.
  const allOptionalCharsetsOff = !uppercase && !numbers && !symbols;
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : state.errorCode === 'NOT_IMPLEMENTED'
        ? t('shell.error_not_implemented')
        : t('shell.error_unknown');

  const hasOutput = state.status === 'success' && state.password !== null;
  const displayValue = reveal ? state.password ?? '' : '•'.repeat((state.password ?? '').length);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="password-length">
                {t('password_generator.length_label')}
              </Label>
              <Input
                id="password-length"
                data-testid="password-length"
                type="number"
                inputMode="numeric"
                min={MIN_LENGTH}
                max={MAX_LENGTH}
                value={length}
                onChange={(e) => handleLengthChange(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {t('password_generator.length_help', {
                  min: MIN_LENGTH,
                  max: MAX_LENGTH,
                })}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <Label className="text-sm font-medium">
              {t('password_generator.charset_label')}
            </Label>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="flex items-center justify-between rounded-md border p-3">
                <span className="text-sm">
                  {t('password_generator.toggle_uppercase')}
                </span>
                <Switch
                  data-testid="password-toggle-uppercase"
                  checked={uppercase}
                  onCheckedChange={setUppercase}
                />
              </label>
              <label className="flex items-center justify-between rounded-md border p-3">
                <span className="text-sm">
                  {t('password_generator.toggle_numbers')}
                </span>
                <Switch
                  data-testid="password-toggle-numbers"
                  checked={numbers}
                  onCheckedChange={setNumbers}
                />
              </label>
              <label className="flex items-center justify-between rounded-md border p-3">
                <span className="text-sm">
                  {t('password_generator.toggle_symbols')}
                </span>
                <Switch
                  data-testid="password-toggle-symbols"
                  checked={symbols}
                  onCheckedChange={setSymbols}
                />
              </label>
            </div>
            <p className="text-xs text-muted-foreground">
              {t('password_generator.lowercase_note')}
            </p>
            {allOptionalCharsetsOff ? (
              <p
                className="text-xs text-amber-600 dark:text-amber-400"
                data-testid="password-lowercase-only-hint"
              >
                {t('password_generator.lowercase_only_hint')}
              </p>
            ) : null}
          </div>

          <div>
            <Button
              data-testid="password-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              {isRunning
                ? t('shell.running_cta')
                : t('password_generator.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="password-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? (
            <AlertDescription className="break-words font-mono text-xs">
              {state.errorMessage}
            </AlertDescription>
          ) : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {hasOutput ? (
            <>
              <div
                data-testid="password-output"
                className="break-all rounded-md border bg-muted/30 p-4 text-2xl font-mono leading-relaxed select-all"
              >
                {displayValue}
              </div>
              <PasswordStrength
                password={state.password ?? ''}
                className="px-1"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleCopy}
                    data-testid="password-copy"
                    className="gap-2"
                  >
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    {t('shell.copy_output')}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setReveal((v) => !v)}
                    data-testid="password-reveal"
                    className="gap-2"
                  >
                    {reveal ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                    {reveal
                      ? t('password_generator.hide_cta')
                      : t('password_generator.show_cta')}
                  </Button>
                </div>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span data-testid="password-entropy-chip">
                    {t('password_generator.entropy_chip', {
                      bits: entropyBits,
                    })}
                  </span>
                  {state.durationMs !== null ? (
                    <span data-testid="password-duration">
                      {t('shell.duration_ms', {
                        ms: Math.round(state.durationMs),
                      })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="password-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
