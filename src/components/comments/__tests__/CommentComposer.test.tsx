// CommentComposer polish tests (T-237 draft persistence + markdown preview;
// T-238 keyboard shortcuts + a11y).
//
// Pins
//   1. Restores a persisted draft from localStorage on mount (create mode).
//   2. Persists in-progress text to localStorage as the user types, and
//      clears it on a successful submit.
//   3. Write/Preview toggle renders sanitized markdown; <script> is stripped.
//   4. Preview tab is disabled until there's text to preview.
//   5. Cmd/Ctrl+Enter submits when the body is valid.
//   6. Esc on a cancellable (reply/edit) composer calls onDone + clears draft.
//   7. Edit mode never persists a draft (prefills from the server value).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

// ─── Mutation hook stubs ─────────────────────────────────────────────
const mutations = vi.hoisted(() => ({
  postMutate: vi.fn(),
  editMutate: vi.fn(),
  postPending: false,
  editPending: false,
}));

vi.mock('@/hooks/useComments', async () => {
  const actual = await vi.importActual<typeof import('@/hooks/useComments')>('@/hooks/useComments');
  return {
    ...actual,
    usePostComment: () => ({ mutate: mutations.postMutate, isPending: mutations.postPending }),
    useEditComment: () => ({ mutate: mutations.editMutate, isPending: mutations.editPending }),
  };
});

const clerkState = vi.hoisted(() => ({ isSignedIn: true as boolean }));
vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isLoaded: true, isSignedIn: clerkState.isSignedIn, getToken: async () => 'tok' }),
}));

// sonner toast — no-op so success paths don't touch the DOM portal.
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

import { CommentComposer } from '@/components/comments/CommentComposer';
import { draftKey, readDraft, writeDraft } from '@/lib/comment-draft-storage';
import commentsEn from '../../../../public/locales/en-US/comments.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['comments'],
    defaultNS: 'comments',
    resources: { 'en-US': { comments: commentsEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

function renderComposer(props: Partial<React.ComponentProps<typeof CommentComposer>> = {}) {
  return render(
    <MemoryRouter>
      <I18nextProvider i18n={makeI18n()}>
        <CommentComposer toolSlug="case-converter" {...props} />
      </I18nextProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  mutations.postMutate.mockReset();
  mutations.editMutate.mockReset();
  mutations.postPending = false;
  mutations.editPending = false;
  clerkState.isSignedIn = true;
});

describe('CommentComposer — draft persistence (T-237b)', () => {
  it('restores a persisted draft on mount', () => {
    const key = draftKey('case-converter', 'create', null);
    writeDraft(key, 'a restored draft body');
    renderComposer();
    const input = screen.getByTestId('comment-composer-input') as HTMLTextAreaElement;
    expect(input.value).toBe('a restored draft body');
  });

  it('persists in-progress text to localStorage as the user types', () => {
    renderComposer();
    const input = screen.getByTestId('comment-composer-input');
    fireEvent.change(input, { target: { value: 'work in progress' } });
    const key = draftKey('case-converter', 'create', null);
    expect(readDraft(key)).toBe('work in progress');
  });

  it('clears the draft on successful submit', () => {
    // Drive the post mutation onSuccess synchronously.
    mutations.postMutate.mockImplementation((_vars, opts) => opts?.onSuccess?.());
    renderComposer();
    const input = screen.getByTestId('comment-composer-input');
    fireEvent.change(input, { target: { value: 'a valid comment body' } });
    fireEvent.click(screen.getByTestId('comment-composer-submit'));
    expect(mutations.postMutate).toHaveBeenCalledTimes(1);
    const key = draftKey('case-converter', 'create', null);
    expect(readDraft(key)).toBe('');
  });

  it('does not persist a draft in edit mode', () => {
    renderComposer({ mode: 'edit', editCommentId: 'c1', initialValue: 'existing body' });
    const input = screen.getByTestId('comment-composer-input');
    fireEvent.change(input, { target: { value: 'edited body text here' } });
    // Edit-mode key is null → nothing is written under any create/reply key.
    expect(localStorage.length).toBe(0);
  });
});

describe('CommentComposer — markdown preview (T-237a)', () => {
  it('disables the Preview tab until there is text', () => {
    renderComposer();
    expect(screen.getByTestId('comment-composer-tab-preview')).toBeDisabled();
    fireEvent.change(screen.getByTestId('comment-composer-input'), {
      target: { value: 'some markdown **bold**' },
    });
    expect(screen.getByTestId('comment-composer-tab-preview')).not.toBeDisabled();
  });

  it('renders sanitized markdown in the preview region and strips scripts', () => {
    renderComposer();
    fireEvent.change(screen.getByTestId('comment-composer-input'), {
      target: { value: '**bold** <script>alert(1)</script> text' },
    });
    fireEvent.click(screen.getByTestId('comment-composer-tab-preview'));
    const preview = screen.getByTestId('comment-composer-preview');
    expect(preview.innerHTML).toContain('<strong>bold</strong>');
    expect(preview.innerHTML).not.toContain('<script>');
    expect(preview.innerHTML).not.toContain('alert(');
  });
});

describe('CommentComposer — keyboard shortcuts (T-238)', () => {
  it('submits on Ctrl+Enter when the body is valid', () => {
    renderComposer();
    const input = screen.getByTestId('comment-composer-input');
    fireEvent.change(input, { target: { value: 'a valid comment body' } });
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });
    expect(mutations.postMutate).toHaveBeenCalledTimes(1);
  });

  it('does not submit on Ctrl+Enter when the body is too short', () => {
    renderComposer();
    const input = screen.getByTestId('comment-composer-input');
    fireEvent.change(input, { target: { value: 'hi' } });
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });
    expect(mutations.postMutate).not.toHaveBeenCalled();
  });

  it('Esc on a cancellable composer calls onDone and clears the draft', () => {
    const onDone = vi.fn();
    renderComposer({ mode: 'reply', parentId: 'p1', onDone });
    const input = screen.getByTestId('comment-composer-input');
    fireEvent.change(input, { target: { value: 'a reply in progress' } });
    const key = draftKey('case-converter', 'reply', 'p1');
    expect(readDraft(key)).toBe('a reply in progress');
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(readDraft(key)).toBe('');
  });

  it('exposes an accessible keyboard hint via aria-describedby', () => {
    renderComposer();
    const input = screen.getByTestId('comment-composer-input');
    const describedBy = input.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    const hint = document.getElementById(describedBy!);
    expect(hint?.textContent).toMatch(/Ctrl\+Enter/);
  });
});
