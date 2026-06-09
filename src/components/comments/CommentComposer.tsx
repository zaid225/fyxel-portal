// CommentComposer — T-237 (the composer the original CommentsSection header
// deferred). One component serves all three write modes:
//
//   - mode="create" → new top-level comment (parentId = null)
//   - mode="reply"  → reply to a comment (parentId set)
//   - mode="edit"   → edit an existing comment (editCommentId set, prefilled)
//
// Backend contract (nexvert-backend `CommentBodySchema`): body_md is 5–2000
// chars. We mirror those bounds client-side so the user sees inline feedback
// instead of a round-trip 400. The post/edit mutations (useComments.ts) own
// cache invalidation + optimistic refresh; this component owns the input UI,
// validation, sign-in gating, and success/error toasts.
//
// T-237 polish (additive):
//   (a) Write/Preview toggle — renders the in-progress markdown via the
//       shared `renderCommentPreview` (marked + DOMPurify, same allow-list as
//       CommentItem) so the author sees what they'll post.
//   (b) Draft persistence — the create/reply text is persisted to
//       localStorage per tool/thread (comment-draft-storage), restored on
//       mount, and cleared on a successful submit. Edit mode is never
//       persisted (it prefills from the live server value).
//
// T-238 polish (additive):
//   - Cmd/Ctrl+Enter submits; Esc cancels (when cancellable) or clears.
//   - aria-labels on the textarea, the Write/Preview toggle, and the preview
//     region; all strings via t(). The keyboard hint is screen-reader
//     announced via aria-describedby on the textarea.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { Link } from 'react-router-dom';
import { Eye, Loader2, Pencil, Send } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { ApiError } from '@/lib/api';
import { usePostComment, useEditComment } from '@/hooks/useComments';
import { renderCommentPreview } from '@/lib/comment-markdown';
import {
  clearDraft,
  draftKey,
  readDraft,
  writeDraft,
  type CommentDraftMode,
} from '@/lib/comment-draft-storage';

/** Mirrors COMMENT_BODY_MIN/MAX_LENGTH in nexvert-backend/src/lib/schemas/comments.ts. */
const BODY_MIN = 5;
const BODY_MAX = 2000;

type ComposerMode = 'create' | 'reply' | 'edit';
type ComposerTab = 'write' | 'preview';

interface CommentComposerProps {
  toolSlug: string;
  mode?: ComposerMode;
  /** Parent comment id when mode="reply". */
  parentId?: string | null;
  /** Target comment id when mode="edit". */
  editCommentId?: string;
  /** Prefill (edit mode). */
  initialValue?: string;
  autoFocus?: boolean;
  /** Called after a successful submit, or when the user cancels. Reply/edit
   *  composers pass this to close themselves; the top-level composer omits it. */
  onDone?: () => void;
}

export function CommentComposer({
  toolSlug,
  mode = 'create',
  parentId = null,
  editCommentId,
  initialValue = '',
  autoFocus = false,
  onDone,
}: CommentComposerProps) {
  const { t } = useTranslation('comments');
  const { isSignedIn } = useClerkAuth();

  // Stable per-instance localStorage key for draft persistence. Edit mode +
  // parentless replies return null → every storage op no-ops.
  const storageKey = useMemo(
    () => draftKey(toolSlug, mode as CommentDraftMode, mode === 'reply' ? parentId : null),
    [toolSlug, mode, parentId],
  );

  // Lazy initial state: a restored draft wins over `initialValue` for
  // create/reply (so an abandoned in-progress comment survives a reload);
  // edit mode always seeds from the server-provided `initialValue`.
  const [value, setValue] = useState<string>(() => {
    const restored = readDraft(storageKey);
    return restored || initialValue;
  });
  const [tab, setTab] = useState<ComposerTab>('write');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const post = usePostComment();
  const edit = useEditComment();

  // Persist on every change (debounce is unnecessary — localStorage writes
  // are synchronous + cheap, and writeDraft clears the key on empty input).
  useEffect(() => {
    writeDraft(storageKey, value);
  }, [storageKey, value]);

  // The backend abuse filter (nexvert-backend/src/lib/moderation/profanity.ts)
  // rejects abusive comments with message `comments.errors.abusive_language`.
  // Surface a specific, actionable toast for that case; everything else falls
  // back to the generic post-failed copy.
  function toastError(err: unknown) {
    const msg = (err as ApiError | undefined)?.message ?? '';
    if (msg.includes('abusive_language')) {
      toast.error(
        t('composer.abusive', {
          defaultValue:
            "Your comment looks like it contains abusive or offensive language, so it wasn't posted. Please rephrase and try again.",
        }),
      );
      return;
    }
    toast.error(t('composer.error', { defaultValue: 'Could not post your comment — please retry.' }));
  }

  const trimmed = value.trim();
  const tooShort = trimmed.length > 0 && trimmed.length < BODY_MIN;
  const isPending = post.isPending || edit.isPending;
  const canSubmit = trimmed.length >= BODY_MIN && trimmed.length <= BODY_MAX && !isPending;

  const previewHtml = useMemo(
    () => (tab === 'preview' ? renderCommentPreview(value) : ''),
    [tab, value],
  );

  // The top-level (create) composer is rendered for everyone, so it self-gates
  // on sign-in. Reply/edit composers are only ever mounted for signed-in users
  // (CommentItem hides those CTAs otherwise), but the guard is cheap and safe.
  if (!isSignedIn) {
    return (
      <div
        className="rounded-md border border-dashed px-4 py-3 text-center text-sm text-muted-foreground"
        data-testid="comment-composer-signin"
      >
        {t('composer.sign_in_prompt', { defaultValue: 'Sign in to join the conversation.' })}{' '}
        <Link to="/login" className="font-medium text-primary underline-offset-4 hover:underline">
          {t('composer.sign_in_cta', { defaultValue: 'Sign in' })}
        </Link>
      </div>
    );
  }

  function doSubmit() {
    if (!canSubmit) return;

    if (mode === 'edit' && editCommentId) {
      edit.mutate(
        { commentId: editCommentId, toolSlug, bodyMd: trimmed },
        {
          onSuccess: () => {
            toast.success(t('composer.edit_success', { defaultValue: 'Comment updated.' }));
            clearDraft(storageKey);
            onDone?.();
          },
          onError: (err) => toastError(err),
        },
      );
      return;
    }

    post.mutate(
      { toolSlug, bodyMd: trimmed, parentId: mode === 'reply' ? parentId : null },
      {
        onSuccess: () => {
          toast.success(
            mode === 'reply'
              ? t('composer.reply_success', { defaultValue: 'Reply posted.' })
              : t('composer.success', { defaultValue: 'Comment posted.' }),
          );
          setValue('');
          setTab('write');
          clearDraft(storageKey);
          onDone?.();
        },
        onError: (err) => toastError(err),
      },
    );
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    doSubmit();
  }

  // T-238 keyboard shortcuts. Cmd/Ctrl+Enter submits from the textarea; Esc
  // cancels the composer (reply/edit boxes that pass onDone) or — for the
  // top-level composer — clears the in-progress text after a confirm-free,
  // single press is too destructive, so Esc there only blurs/no-ops. We keep
  // the behaviour conservative: Esc closes a cancellable composer, otherwise
  // it does nothing (avoids nuking a long top-level draft on a stray keypress).
  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      doSubmit();
      return;
    }
    if (e.key === 'Escape' && onDone) {
      e.preventDefault();
      // Cancelling a reply/edit discards its draft (the box is closing).
      clearDraft(storageKey);
      onDone();
    }
  }

  function handleCancel() {
    clearDraft(storageKey);
    onDone?.();
  }

  const placeholder =
    mode === 'reply'
      ? t('composer.reply_placeholder', { defaultValue: 'Write a reply…' })
      : t('composer.placeholder', { defaultValue: 'Share your thoughts…' });

  const submitLabel =
    mode === 'edit'
      ? t('composer.save', { defaultValue: 'Save changes' })
      : mode === 'reply'
        ? t('composer.reply_submit', { defaultValue: 'Reply' })
        : t('composer.submit', { defaultValue: 'Post comment' });

  const shortcutHint = t('composer.shortcut_hint', {
    defaultValue: 'Press Ctrl+Enter (⌘+Enter on Mac) to post.',
  });
  const hintId = `comment-composer-hint-${editCommentId ?? parentId ?? mode}`;

  return (
    <form onSubmit={handleSubmit} className="space-y-2" data-testid="comment-composer">
      {/* Write / Preview toggle (T-237a). role=tablist for screen readers. */}
      <div
        role="tablist"
        aria-label={t('composer.tabs_aria', { defaultValue: 'Comment editor mode' })}
        className="flex items-center gap-1"
      >
        <Button
          type="button"
          role="tab"
          aria-selected={tab === 'write'}
          variant={tab === 'write' ? 'secondary' : 'ghost'}
          size="sm"
          className="h-7 gap-1.5 text-xs"
          onClick={() => setTab('write')}
          data-testid="comment-composer-tab-write"
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          {t('composer.tab_write', { defaultValue: 'Write' })}
        </Button>
        <Button
          type="button"
          role="tab"
          aria-selected={tab === 'preview'}
          variant={tab === 'preview' ? 'secondary' : 'ghost'}
          size="sm"
          className="h-7 gap-1.5 text-xs"
          onClick={() => setTab('preview')}
          disabled={trimmed.length === 0}
          data-testid="comment-composer-tab-preview"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          {t('composer.tab_preview', { defaultValue: 'Preview' })}
        </Button>
      </div>

      {tab === 'write' ? (
        <Textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          rows={mode === 'create' ? 3 : 2}
          maxLength={BODY_MAX}
          autoFocus={autoFocus}
          disabled={isPending}
          aria-label={placeholder}
          aria-describedby={hintId}
          data-testid="comment-composer-input"
        />
      ) : (
        <div
          role="region"
          aria-label={t('composer.preview_aria', { defaultValue: 'Comment preview' })}
          data-testid="comment-composer-preview"
          className={cn(
            'min-h-[4.5rem] rounded-md border bg-muted/30 p-3',
            'prose prose-sm dark:prose-invert max-w-none text-sm break-words',
          )}
        >
          {previewHtml ? (
            // Sanitized by renderCommentPreview (marked + DOMPurify, strict
            // allow-list mirroring CommentItem). Same defense-in-depth posture.
            // eslint-disable-next-line react/no-danger -- sanitized in renderCommentPreview
            <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
          ) : (
            <p className="italic text-muted-foreground">
              {t('composer.preview_empty', { defaultValue: 'Nothing to preview yet.' })}
            </p>
          )}
        </div>
      )}

      {/* Visually-hidden keyboard hint, referenced by the textarea. */}
      <span id={hintId} className="sr-only">
        {shortcutHint}
      </span>

      <div className="flex items-center justify-between gap-2">
        <span
          className={cn('text-xs tabular-nums', tooShort ? 'text-destructive' : 'text-muted-foreground')}
        >
          {tooShort
            ? t('composer.too_short', {
                defaultValue: 'Comment must be at least {min} characters.',
                min: BODY_MIN,
              })
            : `${trimmed.length} / ${BODY_MAX}`}
        </span>
        <div className="flex items-center gap-2">
          {onDone ? (
            <Button type="button" variant="ghost" size="sm" onClick={handleCancel} disabled={isPending}>
              {t('composer.cancel', { defaultValue: 'Cancel' })}
            </Button>
          ) : null}
          <Button
            type="submit"
            size="sm"
            disabled={!canSubmit}
            className="gap-1.5"
            data-testid="comment-composer-submit"
          >
            {isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}

export default CommentComposer;
