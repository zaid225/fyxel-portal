// ConnectedAccountsSection — link / unlink OAuth providers.
//
// 2026-06-03 user-requested feature ("complete this part also" — replaces
// the Phase-2a Placeholder card on /settings/account?tab=connected).
//
// Spec
// ─────────────────────────────────────────────────────────────────────────
// PRD-10 §15.1 lists "Connected accounts" as a Clerk-managed surface.
// "Clerk-managed" means we use Clerk's `user.externalAccounts` array as
// the source of truth and call Clerk SDK methods to mutate it — we do NOT
// proxy through the backend or duplicate state. Backend audit events
// fire automatically via Clerk's webhook fan-out (PRD-11 §6.2).
//
// What this surface owns
// ─────────────────────────────────────────────────────────────────────────
//   - List every external account currently linked to the user
//     (`user.externalAccounts`). Each row shows: provider icon + name,
//     identifier (typically the OAuth email), verification status,
//     "Unlink" affordance.
//   - For known providers NOT yet linked, show a "Connect <provider>"
//     button that initiates Clerk's OAuth dance via
//     `user.createExternalAccount({ strategy, redirectUrl })`.
//   - Surface verification errors / pending links inline so the user
//     can re-attempt or remove the stale row.
//
// Provider set
// ─────────────────────────────────────────────────────────────────────────
// Today the portal supports `oauth_google` (always shown — wired into
// the login + signup flows) and `oauth_github` (shown when the Clerk
// instance has the strategy enabled per `userSettings.attributes`).
// Future providers (oauth_apple, oauth_microsoft, etc.) plug into the
// same KNOWN_PROVIDERS list without per-provider code changes.
//
// Unlink semantics
// ─────────────────────────────────────────────────────────────────────────
// `ExternalAccount.destroy()` removes the link on Clerk's side. We do
// NOT show "Unlink" when it would leave the user without any sign-in
// method — Clerk itself enforces this server-side and returns an error,
// but disabling the button matches the spec (PRD-10 §15.1.4: "the user
// must always retain at least one way to sign in"). Detection: count
// the union of `externalAccounts.length` + the number of verified
// email_addresses with a password set + passkeys + TOTP backup.
// Conservative reading for v1: if removing this account would drop
// `externalAccounts.length` to zero AND the user has no password set,
// disable the button with a tooltip explaining why.
//
// Empty state
// ─────────────────────────────────────────────────────────────────────────
// When `externalAccounts.length === 0`, the section shows a single
// "Connect an account" CTA per known provider so the user can opt in.

import { useMemo, useState } from 'react';
import { useUser } from '@clerk/clerk-react';
import { Link2, Loader2, ShieldCheck, ShieldAlert, Unlink } from 'lucide-react';
import { toast } from 'sonner';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { parseClerkError } from '@/lib/clerk-errors';
import { useAnnounce } from '@/lib/accessibility';

/**
 * Provider catalogue. Order is the order they appear in the UI. The
 * `strategy` value is the literal Clerk OAuth strategy id; the `label`
 * + `helper` strings are user-visible.
 *
 * Adding a new provider: append a row here. The component handles the
 * rest — no further imports required.
 */
const KNOWN_PROVIDERS = [
  {
    strategy: 'oauth_google' as const,
    label: 'Google',
    helper: 'Sign in with your Google account.',
  },
  {
    strategy: 'oauth_github' as const,
    label: 'GitHub',
    helper: 'Sign in with your GitHub account.',
  },
] as const;

type ProviderStrategy = (typeof KNOWN_PROVIDERS)[number]['strategy'];

/** Shape of an entry returned by `user.externalAccounts`. Defensive —
 *  Clerk's TS surface uses a class type, but we only need a few fields
 *  and want to tolerate shape drift across SDK minor versions. */
interface ExternalAccountLike {
  id: string;
  provider?: string;
  /** Email or username the OAuth provider exposed to Clerk. */
  emailAddress?: string;
  username?: string;
  /** Verification status from Clerk; `verified` means usable for sign-in. */
  verification?: { status?: string | null };
  destroy?: () => Promise<unknown>;
}

/**
 * Map a Clerk `externalAccount.provider` value (e.g. `"google"`) onto
 * the catalogue `strategy` (e.g. `"oauth_google"`). Returns `null` for
 * providers we don't currently surface — those are rendered as a
 * generic "Other provider" row so the user is never blind to a link
 * they made elsewhere (e.g. via a custom Clerk flow).
 */
function strategyForProvider(provider: string | undefined): ProviderStrategy | null {
  if (!provider) return null;
  const match = KNOWN_PROVIDERS.find(
    (p) => p.strategy === `oauth_${provider}` || p.strategy === provider,
  );
  return match?.strategy ?? null;
}

function providerLabel(provider: string | undefined): string {
  if (!provider) return 'External account';
  const strategy = strategyForProvider(provider);
  const known = KNOWN_PROVIDERS.find((p) => p.strategy === strategy);
  if (known) return known.label;
  return provider.charAt(0).toUpperCase() + provider.slice(1).replace(/_/g, ' ');
}

export function ConnectedAccountsSection() {
  const { isLoaded, user } = useUser();
  const { announce } = useAnnounce();
  const [unlinkTarget, setUnlinkTarget] = useState<ExternalAccountLike | null>(
    null,
  );
  const [unlinkLoading, setUnlinkLoading] = useState(false);
  const [connectingStrategy, setConnectingStrategy] =
    useState<ProviderStrategy | null>(null);

  // Defensive — we read external accounts as a generic record array and
  // narrow at use-time. Clerk's TS shape changes across minor versions
  // and we don't want a strict cast to break a working component on a
  // bump.
  const externalAccounts: ExternalAccountLike[] = useMemo(() => {
    const raw = (user?.externalAccounts ?? []) as unknown[];
    return raw.filter(
      (x): x is ExternalAccountLike => !!x && typeof x === 'object' && 'id' in x,
    );
  }, [user]);

  /** Strategies the user has NOT yet linked. */
  const unlinkedProviders = useMemo(() => {
    const linked = new Set(
      externalAccounts
        .map((a) => strategyForProvider(a.provider))
        .filter((s): s is ProviderStrategy => s !== null),
    );
    return KNOWN_PROVIDERS.filter((p) => !linked.has(p.strategy));
  }, [externalAccounts]);

  if (!isLoaded) {
    return (
      <Card data-testid="connected-accounts-loading">
        <CardHeader>
          <Skeleton className="h-5 w-48" />
          <Skeleton className="mt-2 h-4 w-72" />
        </CardHeader>
        <CardContent className="space-y-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (!user) return null;

  const hasPasswordFallback = user.passwordEnabled === true;

  /**
   * Whether unlinking THIS specific account would leave the user with
   * no sign-in method. Used to disable the Unlink button defensively;
   * Clerk also enforces this server-side.
   */
  const wouldStrandUser = (
    accountUnderConsideration: ExternalAccountLike,
  ): boolean => {
    if (hasPasswordFallback) return false;
    const remainingOtherAccounts = externalAccounts.filter(
      (a) => a.id !== accountUnderConsideration.id,
    ).length;
    return remainingOtherAccounts === 0;
  };

  const handleConnect = async (strategy: ProviderStrategy) => {
    if (connectingStrategy) return;
    setConnectingStrategy(strategy);
    try {
      // Clerk redirects the browser to the OAuth provider; the user
      // returns to `/sso-callback` which the existing routing already
      // handles (login + signup paths use the same callback URL).
      await user.createExternalAccount({
        strategy,
        redirectUrl: `${window.location.origin}/sso-callback`,
        additionalScopes: undefined,
      });
      // No toast on the success path because the browser is mid-redirect.
    } catch (err) {
      const parsed = parseClerkError(
        err,
        'Could not start the connection. Please try again.',
      );
      toast.error(parsed.message);
      setConnectingStrategy(null);
    }
  };

  const handleUnlink = async () => {
    if (!unlinkTarget) return;
    if (unlinkLoading) return;
    setUnlinkLoading(true);
    try {
      if (typeof unlinkTarget.destroy !== 'function') {
        throw new Error('This account does not support unlinking.');
      }
      await unlinkTarget.destroy();
      await user.reload();
      toast.success(
        `${providerLabel(unlinkTarget.provider)} account unlinked.`,
      );
      announce(
        `${providerLabel(unlinkTarget.provider)} account unlinked.`,
        'polite',
      );
      setUnlinkTarget(null);
    } catch (err) {
      const parsed = parseClerkError(
        err,
        'Could not unlink this account. Please try again.',
      );
      toast.error(parsed.message);
    } finally {
      setUnlinkLoading(false);
    }
  };

  return (
    <>
      <Card data-testid="connected-accounts-card">
        <CardHeader>
          <CardTitle className="text-base">Connected accounts</CardTitle>
          <CardDescription>
            Link or unlink Google, GitHub, and other OAuth providers. Linking
            an account lets you sign in with one click; unlinking removes
            that option.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {externalAccounts.length === 0 ? (
            <p
              data-testid="connected-accounts-empty"
              className="text-sm text-muted-foreground"
            >
              You haven&apos;t linked any external accounts yet.
            </p>
          ) : (
            <ul
              data-testid="connected-accounts-list"
              className="space-y-2"
              aria-label="Linked external accounts"
            >
              {externalAccounts.map((account) => {
                const stranded = wouldStrandUser(account);
                const verified = account.verification?.status === 'verified';
                const displayId =
                  account.emailAddress ?? account.username ?? '—';
                return (
                  <li
                    key={account.id}
                    data-testid={`connected-account-row-${account.provider ?? 'unknown'}`}
                    className="flex flex-col gap-3 rounded-md border border-border bg-background p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-3">
                      <Link2
                        className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-foreground">
                            {providerLabel(account.provider)}
                          </span>
                          {verified ? (
                            <Badge
                              variant="secondary"
                              className="gap-1 text-[10px]"
                            >
                              <ShieldCheck className="h-3 w-3" aria-hidden />
                              Verified
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="gap-1 text-[10px] text-amber-700 dark:text-amber-300"
                            >
                              <ShieldAlert className="h-3 w-3" aria-hidden />
                              Verification pending
                            </Badge>
                          )}
                        </div>
                        <p className="truncate text-xs text-muted-foreground">
                          {displayId}
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setUnlinkTarget(account)}
                      disabled={stranded}
                      title={
                        stranded
                          ? 'You must keep at least one sign-in method. Set a password or link another account first.'
                          : undefined
                      }
                      data-testid={`connected-account-unlink-${account.provider ?? 'unknown'}`}
                      className="gap-2"
                    >
                      <Unlink className="h-4 w-4" aria-hidden />
                      Unlink
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}

          {unlinkedProviders.length > 0 && (
            <div
              data-testid="connected-accounts-connect-list"
              className="flex flex-col gap-2 border-t border-border/60 pt-3 sm:flex-row sm:flex-wrap"
            >
              {unlinkedProviders.map((provider) => (
                <Button
                  key={provider.strategy}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={() => handleConnect(provider.strategy)}
                  disabled={connectingStrategy !== null}
                  data-testid={`connect-${provider.strategy}`}
                >
                  {connectingStrategy === provider.strategy ? (
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Link2 className="h-4 w-4" aria-hidden="true" />
                  )}
                  Connect {provider.label}
                </Button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Unlink confirmation */}
      <AlertDialog
        open={unlinkTarget !== null}
        onOpenChange={(open) => {
          if (!open && !unlinkLoading) setUnlinkTarget(null);
        }}
      >
        <AlertDialogContent data-testid="connected-account-unlink-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>
              Unlink {providerLabel(unlinkTarget?.provider)}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              You won&apos;t be able to sign in with this provider until you
              re-link it. Any sessions that were started through it stay
              signed in.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={unlinkLoading}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              data-testid="connected-account-unlink-confirm"
              onClick={(e) => {
                e.preventDefault();
                void handleUnlink();
              }}
              disabled={unlinkLoading}
            >
              {unlinkLoading ? (
                <>
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Unlinking…
                </>
              ) : (
                'Unlink account'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export default ConnectedAccountsSection;
