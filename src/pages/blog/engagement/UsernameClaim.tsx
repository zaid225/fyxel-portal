// UsernameClaim (Track C2) — claim a public author name.
//
// Rendered in the publish flow (and settings) only when the signed-in viewer
// has no username yet (useMyUsername feature-detects /api/me). Live, debounced
// availability check via GET /api/me/username/check?u=; PATCH /api/me/username
// to claim. Backend USERNAME_TAKEN / USERNAME_INVALID render inline. If the
// check endpoint feature-detects as missing, the whole card hides.

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import {
  checkUsername,
  useClaimUsername,
  useMyUsername,
  BlogEngagementUnavailableError,
} from './useBlogEngagement';
import { BlogEngagementError } from './blog-engagement-api';

/** 3–30 chars: lowercase letters, numbers, hyphens, underscores. */
export const USERNAME_RE = /^[a-z0-9_-]{3,30}$/;
const DEBOUNCE_MS = 400;

type Availability = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';

interface UsernameClaimProps {
  /** Called after a successful claim (e.g. to advance a publish step). */
  onClaimed?: (username: string) => void;
  className?: string;
}

export function UsernameClaim({ onClaimed, className }: UsernameClaimProps) {
  const { t } = useTranslation(['blog-community', 'errors']);
  const me = useMyUsername();
  const claim = useClaimUsername();

  const [value, setValue] = useState('');
  const [availability, setAvailability] = useState<Availability>('idle');
  const [hidden, setHidden] = useState(false);
  const seqRef = useRef(0);

  const trimmed = value.trim().toLowerCase();
  const formatValid = USERNAME_RE.test(trimmed);

  // Debounced availability check. Each run carries a sequence id so a slow
  // earlier response can't overwrite a newer one (last-write-wins).
  useEffect(() => {
    if (trimmed.length === 0) {
      setAvailability('idle');
      return;
    }
    if (!formatValid) {
      setAvailability('invalid');
      return;
    }
    setAvailability('checking');
    const seq = ++seqRef.current;
    const timer = window.setTimeout(() => {
      void checkUsername(trimmed)
        .then((res) => {
          if (seq !== seqRef.current) return;
          setAvailability(res.available ? 'available' : 'taken');
        })
        .catch((err) => {
          if (seq !== seqRef.current) return;
          if (err instanceof BlogEngagementUnavailableError) {
            setHidden(true);
            return;
          }
          // Transient failure — don't block the claim; the PATCH re-validates.
          setAvailability('idle');
        });
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [trimmed, formatValid]);

  // Self-gate: only for signed-in users who don't already have a username, and
  // only while the feature is available.
  if (hidden || !me.isSignedIn || me.isLoading || me.hasUsername) return null;

  const canSubmit = formatValid && availability !== 'taken' && !claim.isPending;

  function submit() {
    if (!canSubmit) return;
    claim.mutate(
      { username: trimmed },
      {
        onSuccess: () => {
          toast.success(t('blog-community:username.success', { defaultValue: "Username claimed — you're all set." }));
          onClaimed?.(trimmed);
        },
        onError: (err) => {
          if (err instanceof BlogEngagementError && err.code === 'USERNAME_TAKEN') {
            setAvailability('taken');
            return;
          }
          if (err instanceof BlogEngagementError && err.code === 'USERNAME_INVALID') {
            setAvailability('invalid');
            return;
          }
          if (err instanceof BlogEngagementUnavailableError) {
            setHidden(true);
            return;
          }
          const code = err instanceof BlogEngagementError ? err.code : 'UNKNOWN';
          toast.error(
            t(`errors:${code}`, {
              defaultValue: t('blog-community:username.error', {
                defaultValue: "Couldn't claim that username — please try again.",
              }),
            }),
          );
        },
      },
    );
  }

  return (
    <Card className={cn('border-primary/40 bg-primary/5', className)} data-testid="username-claim">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">
          {t('blog-community:username.title', { defaultValue: 'Claim your author name' })}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          {t('blog-community:username.description', {
            defaultValue:
              'Pick a public username so your published posts and comments show your name instead of "Anonymous".',
          })}
        </p>
        <form
          className="flex flex-col gap-2 sm:flex-row sm:items-start"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          noValidate
        >
          <div className="flex-1 space-y-1">
            <Label htmlFor="username-claim-input" className="sr-only">
              {t('blog-community:username.label', { defaultValue: 'Username' })}
            </Label>
            <div className="relative">
              <Input
                id="username-claim-input"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                maxLength={30}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder={t('blog-community:username.placeholder', { defaultValue: 'your-name' })}
                aria-invalid={availability === 'taken' || availability === 'invalid'}
                aria-describedby="username-claim-status"
                data-testid="username-claim-input"
                className="pr-9"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2" aria-hidden="true">
                {availability === 'checking' ? (
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                ) : availability === 'available' ? (
                  <Check className="h-4 w-4 text-primary" />
                ) : availability === 'taken' || availability === 'invalid' ? (
                  <X className="h-4 w-4 text-destructive" />
                ) : null}
              </span>
            </div>
            <p id="username-claim-status" className="min-h-[1rem] text-xs" role="status" data-testid="username-claim-status">
              {availability === 'checking' ? (
                <span className="text-muted-foreground">
                  {t('blog-community:username.checking', { defaultValue: 'Checking availability…' })}
                </span>
              ) : availability === 'available' ? (
                <span className="font-medium text-primary">
                  {t('blog-community:username.available', { username: trimmed, defaultValue: '"{username}" is available.' })}
                </span>
              ) : availability === 'taken' ? (
                <span className="font-medium text-destructive">
                  {t('blog-community:username.taken', { username: trimmed, defaultValue: '"{username}" is already taken.' })}
                </span>
              ) : availability === 'invalid' ? (
                <span className="font-medium text-destructive">
                  {t('blog-community:username.invalid', {
                    defaultValue: 'Use 3–30 lowercase letters, numbers, hyphens or underscores.',
                  })}
                </span>
              ) : (
                <span className="text-muted-foreground">
                  {t('blog-community:username.help', {
                    defaultValue: '3–30 characters — lowercase letters, numbers, hyphens and underscores.',
                  })}
                </span>
              )}
            </p>
          </div>
          <Button type="submit" disabled={!canSubmit} className="gap-2" data-testid="username-claim-submit">
            {claim.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            {claim.isPending
              ? t('blog-community:username.submitting', { defaultValue: 'Claiming…' })
              : t('blog-community:username.submit', { defaultValue: 'Claim username' })}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
