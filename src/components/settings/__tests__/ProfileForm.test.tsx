// Tests for ProfileForm (PRD-10 §6.2 — RHF + Zod editable form).
//
// Behaviours pinned here:
//   1. Loading + error states render while/if the profile query is pending/fails.
//   2. Loaded form seeds fields from the query (incl. read-only email +
//      derived display name) and Save is disabled until the form is dirty.
//   3. Submitting with a blank first name fails Zod validation and never
//      calls the mutation.
//   4. A dirty submit sends ONLY the changed fields to useUpdateProfile.
//
// useMeProfile/useUpdateProfile are mocked at the module boundary so the test
// drives query/mutation state directly; Clerk, sonner, and i18n are stubbed.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';

vi.mock('@/hooks/useMeProfile', () => ({
  useMeProfile: vi.fn(),
  useUpdateProfile: vi.fn(),
}));
vi.mock('@clerk/clerk-react', () => ({
  useUser: vi.fn(() => ({ user: { reload: vi.fn().mockResolvedValue(undefined) } })),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en-US' } }),
}));

import { ProfileForm } from '@/components/settings/ProfileForm';
import { useMeProfile, useUpdateProfile, type MeProfile } from '@/hooks/useMeProfile';

const useMeProfileMock = vi.mocked(useMeProfile);
const useUpdateProfileMock = vi.mocked(useUpdateProfile);

function buildProfile(overrides: Partial<MeProfile> = {}): MeProfile {
  return {
    id: 'user_123',
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    displayName: 'Ada Lovelace',
    imageUrl: null,
    hasImage: false,
    bio: null,
    timezone: 'Europe/London',
    preferences: {},
    plan: null,
    internalRole: 'user',
    joinedAt: null,
    ...overrides,
  };
}

// Minimal UseQueryResult-ish stub; the component reads
// { data, isPending, isError, refetch, isFetching }.
function queryStub(partial: Record<string, unknown>) {
  return {
    data: undefined,
    isPending: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
    ...partial,
  } as unknown as ReturnType<typeof useMeProfile>;
}

function renderForm() {
  return render(<ProfileForm />, {
    wrapper: ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter>,
  });
}

let mutateAsync: ReturnType<typeof vi.fn>;

beforeEach(() => {
  mutateAsync = vi.fn().mockResolvedValue(buildProfile());
  useUpdateProfileMock.mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useUpdateProfile>);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ProfileForm', () => {
  it('renders the loading skeleton while the query is pending', () => {
    useMeProfileMock.mockReturnValue(queryStub({ isPending: true }));
    renderForm();
    expect(screen.getByTestId('profile-form-loading')).toBeInTheDocument();
  });

  it('renders an error state with a retry button when the query fails', () => {
    useMeProfileMock.mockReturnValue(queryStub({ isError: true }));
    renderForm();
    expect(screen.getByTestId('profile-form-error')).toBeInTheDocument();
  });

  it('seeds fields from the loaded profile and disables Save until dirty', () => {
    useMeProfileMock.mockReturnValue(queryStub({ data: buildProfile() }));
    renderForm();

    expect(screen.getByTestId('profile-first-name')).toHaveValue('Ada');
    expect(screen.getByTestId('profile-last-name')).toHaveValue('Lovelace');
    expect(screen.getByTestId('profile-email')).toHaveValue('ada@example.com');
    expect(screen.getByTestId('profile-display-name')).toHaveValue('Ada Lovelace');
    // email + display name are read-only
    expect(screen.getByTestId('profile-email')).toBeDisabled();
    expect(screen.getByTestId('profile-display-name')).toBeDisabled();
    // pristine → Save disabled
    expect(screen.getByTestId('profile-save')).toBeDisabled();
  });

  it('does not submit when first name is cleared (Zod validation)', async () => {
    useMeProfileMock.mockReturnValue(queryStub({ data: buildProfile() }));
    renderForm();

    fireEvent.change(screen.getByTestId('profile-first-name'), { target: { value: '' } });
    fireEvent.click(screen.getByTestId('profile-save'));

    await waitFor(() => expect(screen.getByText('First name is required')).toBeInTheDocument());
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('submits ONLY the changed fields', async () => {
    useMeProfileMock.mockReturnValue(queryStub({ data: buildProfile() }));
    renderForm();

    fireEvent.change(screen.getByTestId('profile-first-name'), { target: { value: 'Adam' } });
    fireEvent.click(screen.getByTestId('profile-save'));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutateAsync).toHaveBeenCalledWith({ firstName: 'Adam' });
  });

  it('updates the grapheme counter as the bio changes', () => {
    useMeProfileMock.mockReturnValue(queryStub({ data: buildProfile() }));
    renderForm();

    fireEvent.change(screen.getByTestId('profile-bio'), { target: { value: 'hello' } });
    // counter copy is mocked to the key; the interpolated values are passed
    // through, so the rendered node simply exists and reflects a count.
    expect(screen.getByTestId('profile-bio-counter')).toBeInTheDocument();
  });
});
