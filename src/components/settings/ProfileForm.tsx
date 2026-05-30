// ProfileForm (PRD-10 §6.2 — RHF + Zod editable profile form).
//
// Edits the four Nexvert-owned profile fields via PATCH /api/me/profile:
//   firstName (required), lastName, bio, timezone.
// firstName/lastName are synced to Clerk by the backend; bio/timezone persist
// in the Nexvert DB. displayName + email are READ-ONLY here (displayName is
// server-derived; email is Clerk-managed at /settings/account).
//
// Container/inner split mirrors PasswordChangeForm: the container owns the
// query (loading / error / empty states) and only mounts the RHF form once
// the seed data exists, so `defaultValues` are correct on first render and we
// avoid reset-after-fetch gymnastics.
//
// Only DIRTY fields are sent (the backend accepts partial bodies + treats an
// empty body as a no-op), and the Save button is disabled until the form is
// dirty. After a name change we call Clerk `user.reload()` so the topbar —
// which reads useUser(), not /api/me (CLAUDE.md "Auth read order") — updates.

import { useUser } from '@clerk/clerk-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { TimezoneCombobox } from '@/components/ui/timezone-combobox';
import { useAnnounce } from '@/lib/accessibility';
import { graphemeLength, BIO_MAX_GRAPHEMES } from '@/lib/grapheme';
import { getUserTimezone } from '@/utils/timezone';
import {
  profileFormSchema,
  type ProfileFormData,
} from '@/lib/schemas/profile';
import {
  useMeProfile,
  useUpdateProfile,
  type MeProfile,
  type ProfilePatchBody,
} from '@/hooks/useMeProfile';

// Canonical cross-link target (also exported from pages/settings/Profile.tsx;
// inlined here to avoid a Profile ↔ ProfileForm import cycle).
const ACCOUNT_IDENTITY_TAB_HREF = '/settings/account?tab=identity';

/* -------------------------------------------------------------------------- */
/*  Container — owns the query + loading/error states                          */
/* -------------------------------------------------------------------------- */

export function ProfileForm() {
  const { t } = useTranslation('profile');
  const { data: profile, isPending, isError, refetch, isFetching } = useMeProfile();

  if (isPending) {
    return (
      <div className="space-y-6" data-testid="profile-form-loading">
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
        <Skeleton className="h-24" />
        <Skeleton className="h-9 w-32" />
      </div>
    );
  }

  if (isError || !profile) {
    return (
      <Alert variant="destructive" data-testid="profile-form-error" role="alert">
        <AlertDescription className="flex items-center justify-between gap-4">
          <span>{t('errors.load_failed')}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            {t('errors.load_retry')}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  return <ProfileFormFields profile={profile} />;
}

/* -------------------------------------------------------------------------- */
/*  Inner form — RHF + Zod, seeded from the loaded profile                     */
/* -------------------------------------------------------------------------- */

function ProfileFormFields({ profile }: { profile: MeProfile }) {
  const { t } = useTranslation('profile');
  const { user } = useUser();
  const { announce } = useAnnounce();
  const updateProfile = useUpdateProfile();

  const form = useForm<ProfileFormData>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: {
      firstName: profile.firstName ?? '',
      lastName: profile.lastName ?? '',
      bio: profile.bio ?? '',
      // Backend always returns a timezone; fall back to the browser zone if
      // somehow empty so the combobox starts on a valid value.
      timezone: profile.timezone || getUserTimezone(),
    },
  });

  const bioValue = form.watch('bio');
  const bioCount = graphemeLength(bioValue ?? '');

  const onSubmit = async (data: ProfileFormData) => {
    const dirty = form.formState.dirtyFields;
    const body: ProfilePatchBody = {};
    if (dirty.firstName) body.firstName = data.firstName;
    if (dirty.lastName) body.lastName = data.lastName.length === 0 ? null : data.lastName;
    if (dirty.bio) body.bio = data.bio.length === 0 ? null : data.bio;
    if (dirty.timezone) body.timezone = data.timezone;

    if (Object.keys(body).length === 0) return; // nothing changed

    try {
      await updateProfile.mutateAsync(body);
      // Name changes are synced to Clerk server-side; refresh the frontend
      // user object so the topbar greeting/avatar reflect immediately.
      if (dirty.firstName || dirty.lastName) {
        try {
          await user?.reload();
        } catch {
          // Non-fatal: the name is saved; the topbar will catch up on next load.
        }
      }
      toast.success(t('toasts.saved'));
      announce(t('toasts.saved'), 'polite');
      // Reset baseline to the submitted values → form is no longer dirty.
      form.reset(data);
    } catch {
      toast.error(t('toasts.save_failed'));
    }
  };

  const submitting = form.formState.isSubmitting || updateProfile.isPending;
  const displayName = profile.displayName ?? '';

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-6"
        data-testid="profile-form"
        noValidate
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="firstName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('fields.first_name.label')}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    autoComplete="given-name"
                    placeholder={t('fields.first_name.placeholder')}
                    disabled={submitting}
                    data-testid="profile-first-name"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="lastName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('fields.last_name.label')}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    autoComplete="family-name"
                    placeholder={t('fields.last_name.placeholder')}
                    disabled={submitting}
                    data-testid="profile-last-name"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        {/* Display name — read-only, server-derived (no PATCH path). */}
        <div className="space-y-2">
          <Label htmlFor="profile-display-name">{t('fields.display_name.label')}</Label>
          <Input
            id="profile-display-name"
            value={displayName}
            placeholder={t('fields.display_name.empty')}
            readOnly
            disabled
            data-testid="profile-display-name"
          />
          <p className="text-[0.8rem] text-muted-foreground">
            {t('fields.display_name.description')}
          </p>
        </div>

        {/* Email — read-only, Clerk-managed at /settings/account. */}
        <div className="space-y-2">
          <Label htmlFor="profile-email">{t('fields.email.label')}</Label>
          <Input
            id="profile-email"
            type="email"
            value={profile.email}
            readOnly
            disabled
            data-testid="profile-email"
          />
          <p className="text-[0.8rem] text-muted-foreground">
            {t('fields.email.description')}{' '}
            <Link
              to={ACCOUNT_IDENTITY_TAB_HREF}
              className="text-primary underline-offset-4 hover:underline"
            >
              {t('fields.email.manage_link')}
            </Link>
          </p>
        </div>

        {/* Bio — grapheme-aware counter, parity with backend cap. */}
        <FormField
          control={form.control}
          name="bio"
          render={({ field }) => (
            <FormItem>
              <div className="flex items-center justify-between">
                <FormLabel>{t('fields.bio.label')}</FormLabel>
                <span
                  className={
                    bioCount > BIO_MAX_GRAPHEMES
                      ? 'text-[0.8rem] font-medium text-destructive'
                      : 'text-[0.8rem] text-muted-foreground'
                  }
                  data-testid="profile-bio-counter"
                >
                  {t('fields.bio.counter', { current: bioCount, max: BIO_MAX_GRAPHEMES })}
                </span>
              </div>
              <FormControl>
                <Textarea
                  {...field}
                  rows={4}
                  placeholder={t('fields.bio.placeholder')}
                  disabled={submitting}
                  data-testid="profile-bio"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        {/* Timezone — searchable combobox over the IANA catalogue. */}
        <FormField
          control={form.control}
          name="timezone"
          render={({ field, fieldState }) => (
            <FormItem>
              <FormLabel>{t('fields.timezone.label')}</FormLabel>
              <FormControl>
                <TimezoneCombobox
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  disabled={submitting}
                  invalid={!!fieldState.error}
                  placeholder={t('fields.timezone.placeholder')}
                  searchPlaceholder={t('fields.timezone.search_placeholder')}
                  emptyText={t('fields.timezone.empty')}
                />
              </FormControl>
              <FormDescription>{t('fields.timezone.description')}</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="flex justify-end">
          <Button
            type="submit"
            disabled={submitting || !form.formState.isDirty}
            data-testid="profile-save"
          >
            {submitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                {t('actions.saving')}
              </>
            ) : (
              t('actions.save')
            )}
          </Button>
        </div>
      </form>
    </Form>
  );
}
