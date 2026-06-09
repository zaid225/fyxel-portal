// Tests for IdentitySection (T-PROF-AUG-02 — custom Identity surface that
// replaced the Clerk <UserProfile> embed).
//
// Behaviours pinned here:
//   1. Loaded section seeds firstName/lastName/username from the Clerk user
//      and renders the primary email + verified badge.
//   2. Clearing first name fails Zod validation and never calls user.update.
//   3. A dirty submit sends ONLY the changed field to user.update().
//   4. The email card cross-links to the Security tab (where email mgmt lives).
//
// AvatarEditor is stubbed (its own suite covers it); Clerk, sonner, i18n and
// the a11y announcer are mocked at the module boundary.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';

const useUserMock = vi.fn();

vi.mock('@clerk/clerk-react', () => ({
  useUser: () => useUserMock(),
}));
vi.mock('@/components/settings/AvatarEditor', () => ({
  AvatarEditor: () => <div data-testid="avatar-editor-stub" />,
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en-US' },
  }),
}));
vi.mock('@/lib/accessibility', () => ({
  useAnnounce: () => ({ announce: vi.fn() }),
}));

import { IdentitySection } from '@/components/settings/IdentitySection';
import { toast } from 'sonner';

interface MockUserOpts {
  firstName?: string | null;
  lastName?: string | null;
  username?: string | null;
  verified?: boolean;
  update?: ReturnType<typeof vi.fn>;
}

function buildUser(opts: MockUserOpts = {}) {
  return {
    firstName: opts.firstName ?? 'Ada',
    lastName: opts.lastName ?? 'Lovelace',
    username: opts.username ?? 'ada',
    primaryEmailAddress: {
      emailAddress: 'ada@example.com',
      verification: { status: opts.verified === false ? 'unverified' : 'verified' },
    },
    update: opts.update ?? vi.fn().mockResolvedValue(undefined),
  };
}

function setUser(user: unknown, isLoaded = true) {
  useUserMock.mockReturnValue({ isLoaded, user });
}

function renderSection() {
  return render(<IdentitySection />, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <MemoryRouter>{children}</MemoryRouter>
    ),
  });
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('IdentitySection', () => {
  it('renders a loading skeleton until Clerk hydrates', () => {
    setUser(null, false);
    renderSection();
    expect(screen.getByTestId('identity-section-loading')).toBeInTheDocument();
  });

  it('seeds fields from the Clerk user and shows the verified email', async () => {
    setUser(buildUser());
    renderSection();

    await waitFor(() => {
      expect(screen.getByTestId('identity-first-name')).toHaveValue('Ada');
    });
    expect(screen.getByTestId('identity-last-name')).toHaveValue('Lovelace');
    expect(screen.getByTestId('identity-username')).toHaveValue('ada');
    expect(screen.getByTestId('identity-primary-email')).toHaveTextContent('ada@example.com');
    expect(screen.getByTestId('identity-primary-email')).toHaveTextContent('identity.email.verified');
    expect(screen.getByTestId('avatar-editor-stub')).toBeInTheDocument();
  });

  it('flags an unverified primary email', async () => {
    setUser(buildUser({ verified: false }));
    renderSection();
    await waitFor(() => {
      expect(screen.getByTestId('identity-primary-email')).toHaveTextContent('identity.email.unverified');
    });
  });

  it('blocks submit and skips update when first name is cleared', async () => {
    const update = vi.fn().mockResolvedValue(undefined);
    setUser(buildUser({ update }));
    renderSection();

    const first = await screen.findByTestId('identity-first-name');
    fireEvent.change(first, { target: { value: '' } });
    fireEvent.click(screen.getByTestId('identity-save'));

    await waitFor(() => {
      expect(screen.getByText('identity.validation.first_name_required')).toBeInTheDocument();
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('sends only the changed field on a dirty submit', async () => {
    const update = vi.fn().mockResolvedValue(undefined);
    setUser(buildUser({ update }));
    renderSection();

    const first = await screen.findByTestId('identity-first-name');
    fireEvent.change(first, { target: { value: 'Grace' } });
    fireEvent.click(screen.getByTestId('identity-save'));

    await waitFor(() => {
      expect(update).toHaveBeenCalledTimes(1);
    });
    expect(update).toHaveBeenCalledWith({ firstName: 'Grace' });
    expect(toast.success).toHaveBeenCalledWith('identity.toasts.saved');
  });

  it('cross-links the primary email to the Security tab', async () => {
    setUser(buildUser());
    renderSection();
    const link = await screen.findByTestId('identity-email-manage-link');
    expect(link).toHaveAttribute('href', '/settings/account?tab=security');
  });
});
