// Tests for AvatarEditor (PRD-10 §6.2 — avatar section).
//
// AvatarEditor uploads/removes the avatar browser-direct via Clerk
// `user.setProfileImage()`. The behaviours pinned here:
//   1. The Remove button only shows when the user already has an image.
//   2. Client-side validation rejects bad type / oversized files BEFORE any
//      Clerk call (the only gate, since there is no backend route).
//   3. A valid file calls setProfileImage({ file }) then reloads the user.
//   4. Remove → confirm dialog → setProfileImage({ file: null }).
//
// Clerk is mocked at the module boundary; react-i18next + sonner are stubbed
// so assertions key off behaviour/test-ids, not copy.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

vi.mock('@clerk/clerk-react', () => ({ useUser: vi.fn() }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en-US' },
  }),
}));

import { AvatarEditor } from '@/components/settings/AvatarEditor';
import { useUser } from '@clerk/clerk-react';
import { toast } from 'sonner';

const useUserMock = vi.mocked(useUser);
const toastErrorMock = vi.mocked(toast.error);
const toastSuccessMock = vi.mocked(toast.success);

interface FakeUser {
  imageUrl: string | null;
  hasImage: boolean;
  fullName: string | null;
  firstName: string | null;
  primaryEmailAddress: { emailAddress: string } | null;
  setProfileImage: ReturnType<typeof vi.fn>;
  reload: ReturnType<typeof vi.fn>;
}

function buildUser(overrides: Partial<FakeUser> = {}): FakeUser {
  return {
    imageUrl: null,
    hasImage: false,
    fullName: 'Ada Lovelace',
    firstName: 'Ada',
    primaryEmailAddress: { emailAddress: 'ada@example.com' },
    setProfileImage: vi.fn().mockResolvedValue({}),
    reload: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function setUser(user: FakeUser | null, isLoaded = true) {
  useUserMock.mockReturnValue({ isLoaded, user } as unknown as ReturnType<typeof useUser>);
}

function renderEditor() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return render(<AvatarEditor />, { wrapper: Wrapper });
}

beforeEach(() => {
  // jsdom lacks object-URL APIs the component uses for the optimistic preview.
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:preview');
  globalThis.URL.revokeObjectURL = vi.fn();
  // Radix AlertDialog reaches for these during layout in jsdom.
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = vi.fn();
  }
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('AvatarEditor', () => {
  it('shows a loading skeleton until Clerk is loaded', () => {
    setUser(null, false);
    renderEditor();
    expect(screen.getByTestId('avatar-editor-loading')).toBeInTheDocument();
  });

  it('renders the change button and hides Remove when there is no image', () => {
    setUser(buildUser({ hasImage: false }));
    renderEditor();
    expect(screen.getByTestId('avatar-change-button')).toBeInTheDocument();
    expect(screen.queryByTestId('avatar-remove-button')).not.toBeInTheDocument();
  });

  it('shows the Remove button when the user has an image', () => {
    setUser(buildUser({ hasImage: true, imageUrl: 'https://img/x.png' }));
    renderEditor();
    expect(screen.getByTestId('avatar-remove-button')).toBeInTheDocument();
  });

  it('rejects an invalid file type without calling Clerk', async () => {
    const user = buildUser();
    setUser(user);
    renderEditor();

    const input = screen.getByTestId('avatar-file-input');
    const badFile = new File(['x'], 'doc.pdf', { type: 'application/pdf' });
    fireEvent.change(input, { target: { files: [badFile] } });

    await waitFor(() => expect(toastErrorMock).toHaveBeenCalledWith('toasts.avatar_invalid_type'));
    expect(user.setProfileImage).not.toHaveBeenCalled();
  });

  it('uploads a valid file via setProfileImage then reloads the user', async () => {
    const user = buildUser();
    setUser(user);
    renderEditor();

    const input = screen.getByTestId('avatar-file-input');
    const goodFile = new File(['x'], 'me.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [goodFile] } });

    await waitFor(() => expect(user.setProfileImage).toHaveBeenCalledWith({ file: goodFile }));
    expect(user.reload).toHaveBeenCalled();
    expect(toastSuccessMock).toHaveBeenCalledWith('toasts.avatar_updated');
  });

  it('removes the avatar through the confirm dialog', async () => {
    const user = buildUser({ hasImage: true, imageUrl: 'https://img/x.png' });
    setUser(user);
    renderEditor();

    fireEvent.click(screen.getByTestId('avatar-remove-button'));
    const confirm = await screen.findByTestId('avatar-remove-confirm-button');
    fireEvent.click(confirm);

    await waitFor(() => expect(user.setProfileImage).toHaveBeenCalledWith({ file: null }));
    expect(toastSuccessMock).toHaveBeenCalledWith('toasts.avatar_removed');
  });
});
