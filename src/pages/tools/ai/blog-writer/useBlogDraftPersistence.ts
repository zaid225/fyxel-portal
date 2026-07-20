// useBlogDraftPersistence — server-draft autosave + resume for the blog
// writer (Track C §1). Consumes the Track B `/api/blog/posts*` contract via
// TanStack mutations over backendFetch, wired LOOSELY:
//
//   • Feature detection ONCE: the first 404/NOT_IMPLEMENTED (routes not
//     deployed yet) flips a sticky `disabled` flag + autosave:'off' — every
//     later effect is a no-op, so the tool behaves exactly as before Track B
//     lands. Network blips do NOT disable; they surface autosave:'error' and
//     retry on the next state change.
//   • Create-on-first-artifact: the draft row is created when RESEARCH
//     succeeds (the first artifact worth keeping), capturing the id.
//   • 2s-debounced PATCH of the serialized {v:1} snapshot as `editor_state`
//     + title + assembled content_md + included images + research sources —
//     so a refresh mid-generation resumes from the server copy.
//   • Resume UX inputs: newest own draft (queried only while the pipeline is
//     idle and unbound) + a resume(id) that hydrates the reducer.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import {
  isBlogEditorStateSnapshot,
  assembleDraftMarkdown,
  toFaqPatchPayload,
  type BlogOwnPostProjection,
} from '@/lib/schemas/blog';
import {
  BlogApiUnavailableError,
  createBlogPost,
  getBlogPost,
  listOwnBlogDrafts,
  patchBlogPost,
  type BlogDraftPatchBody,
} from './blog-api';
import {
  includedBlogImages,
  isBlankEditorMode,
  serializeBlogSnapshot,
  useBlogWriter,
  type BlogWriterState,
} from './BlogWriterContext';
import { loadDraftMirror, pickRicherSnapshot, saveDraftMirror } from './blog-draft-mirror';

const AUTOSAVE_DEBOUNCE_MS = 2000;

/** Best display title for the draft row: outline title, else the topic. */
function draftTitle(state: BlogWriterState): string {
  const title = state.outline?.title.trim() || state.topic.trim();
  return title.slice(0, 300);
}

/** The full PATCH body for one autosave tick. Exported for unit tests. */
export function buildPatchBody(state: BlogWriterState): BlogDraftPatchBody {
  const snapshot = serializeBlogSnapshot(state);
  const contentMd = state.outline
    ? assembleDraftMarkdown(state.outline, state.sectionsMarkdown, includedBlogImages(state))
    : '';
  return {
    title: draftTitle(state),
    editor_state: snapshot,
    content_md: contentMd,
    images: includedBlogImages(state).map((inc) => ({
      sectionId: inc.sectionId,
      url: inc.image.url,
      thumbUrl: inc.image.thumbUrl,
      alt: inc.alt || inc.image.alt,
      color: inc.image.color,
      authorName: inc.image.authorName,
      authorUrl: inc.image.authorUrl,
      photoUrl: inc.image.photoUrl,
      // Provenance rides through so the Worker knows which images to attribute
      // (unsplash) vs render bare (ai/upload/external).
      source: inc.source,
    })),
    sources: (state.research?.sources ?? []).map((s) => ({ title: s.title, url: s.url })),
    // P3 appearance — ids only; the Worker bakes tokens at publish. `fonts` is
    // omitted when unset so the server keeps the theme/layout default font.
    presentation: {
      themeId: state.presentation.themeId,
      layoutId: state.presentation.layoutId,
      mode: state.presentation.mode,
      ...(state.presentation.fonts ? { fonts: state.presentation.fonts } : {}),
    },
    // P2 targeting — content-type id (or null) + audience object + tag slugs.
    content_type: state.targeting.contentType,
    audience: state.targeting.audience,
    tags: state.tags.map((tg) => tg.slug),
    // FAQ pairs (→ FAQPage markup). Only complete, trimmed, wire-clamped pairs
    // are sent (toFaqPatchPayload) so a half-typed row never 400s the autosave.
    // When the author disables the FAQ section, we send `[]` (clears the
    // published FAQ) but KEEP the pairs in state so re-enabling restores them.
    faq: state.faqEnabled ? toFaqPatchPayload(state.outline?.faq ?? []) : [],
  };
}

/** Published info from an own-post projection (null when not published). */
function publishedFromProjection(p: BlogOwnPostProjection | null): { slug: string; publicUrl: string } | null {
  if (!p || p.status !== 'published' || !p.slug) return null;
  const publicUrl =
    p.publicUrl ??
    (typeof window !== 'undefined' ? `${window.location.origin}/blog/${p.slug}` : `/blog/${p.slug}`);
  return { slug: p.slug, publicUrl };
}

/** Scheduled info from an own-post projection (null when not scheduled). */
function scheduledFromProjection(
  p: BlogOwnPostProjection | null,
): { slug: string; scheduledAt: string } | null {
  if (!p || !p.scheduledAt) return null;
  // A row is "scheduled" when it carries a future go-live time and isn't already
  // published. `status === 'scheduled'` is the canonical marker; fall back to the
  // presence of scheduledAt for backends that only set the timestamp.
  if (p.status === 'published') return null;
  return { slug: p.slug ?? '', scheduledAt: p.scheduledAt };
}

export interface BlogDraftPersistence {
  /** False once the backend feature-detected as missing (sticky). */
  enabled: boolean;
  /**
   * True while the latest editor edits are NOT yet saved to the server — a
   * pending debounce, an in-flight PATCH, or a failed autosave. Publish /
   * republish must wait on this: the Worker bakes the LAST-SAVED server copy,
   * so publishing while this is true would push STALE content (silent-data-loss
   * incident 2026-07-16). False when persistence is off (nothing to wait for).
   */
  pendingSave: boolean;
  /** Newest own draft to offer in the Resume card (idle + unbound only). */
  resumeCandidate: BlogOwnPostProjection | null;
  /** True while the resume hydration GET is in flight. */
  resuming: boolean;
  /** Hydrate the pipeline from a server draft. */
  resumeDraft: (id: string) => void;
  /** Hide the Resume card for this session (no delete endpoint in Track B). */
  dismissResume: () => void;
}

export function useBlogDraftPersistence(): BlogDraftPersistence {
  const { state, dispatch } = useBlogWriter();
  const { t } = useTranslation('tools');
  const [disabled, setDisabled] = useState(false);
  const [resumeDismissed, setResumeDismissed] = useState(false);
  const creatingRef = useRef(false);
  const lastSavedRef = useRef<string | null>(null);
  /** One loud toast per consecutive-failure streak (reset on the next success). */
  const errorToastShownRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  const markDisabled = useCallback(() => {
    setDisabled(true);
    dispatch({ type: 'AUTOSAVE_STATUS', status: 'off' });
  }, [dispatch]);

  // ── Resume candidates (own drafts) — only while idle + unbound ─────────────
  const draftsQuery = useQuery({
    queryKey: ['blog', 'posts', 'own-drafts'],
    enabled: !disabled && !resumeDismissed && state.phase === 'idle' && state.draftId === null,
    retry: false,
    staleTime: 30_000,
    queryFn: async () => {
      try {
        return await listOwnBlogDrafts(5);
      } catch (e) {
        if (e instanceof BlogApiUnavailableError) {
          markDisabled();
          return [];
        }
        // Resume is best-effort — a transient failure just hides the card.
        return [];
      }
    },
  });

  // ── Create-on-first-artifact (research success) ────────────────────────────
  const createMutation = useMutation({
    mutationFn: async () => {
      const s = stateRef.current;
      return createBlogPost({ title: draftTitle(s), editor_state: serializeBlogSnapshot(s) });
    },
    onSuccess: (id) => {
      lastSavedRef.current = JSON.stringify(serializeBlogSnapshot(stateRef.current));
      dispatch({ type: 'DRAFT_BOUND', draftId: id });
      dispatch({ type: 'AUTOSAVE_STATUS', status: 'saved' });
    },
    onError: (e) => {
      creatingRef.current = false;
      if (e instanceof BlogApiUnavailableError) markDisabled();
      else dispatch({ type: 'AUTOSAVE_STATUS', status: 'error' });
    },
  });

  // First artifact worth persisting: AI research success, OR (Tier A markdown /
  // Tier C block) the first non-empty title/body in either blank editor.
  const hasCustomContent =
    isBlankEditorMode(state.entryMode) &&
    ((state.outline?.title.trim().length ?? 0) > 0 ||
      Object.values(state.sectionsMarkdown).some((m) => m.trim().length > 0));
  const hasFirstArtifact = state.research !== null || hasCustomContent;
  useEffect(() => {
    if (disabled || state.draftId !== null || creatingRef.current || !hasFirstArtifact) return;
    creatingRef.current = true;
    dispatch({ type: 'AUTOSAVE_STATUS', status: 'saving' });
    createMutation.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fire once per first-artifact
  }, [disabled, hasFirstArtifact, state.draftId]);

  // ── Debounced snapshot PATCH ────────────────────────────────────────────────
  const patchMutation = useMutation({
    mutationFn: async (vars: { id: string; body: BlogDraftPatchBody; serialized: string }) => {
      await patchBlogPost(vars.id, vars.body);
      return vars.serialized;
    },
    onSuccess: (serialized) => {
      lastSavedRef.current = serialized;
      errorToastShownRef.current = false; // streak over — next failure toasts again
      dispatch({ type: 'AUTOSAVE_STATUS', status: 'saved' });
    },
    onError: (e) => {
      if (e instanceof BlogApiUnavailableError) markDisabled();
      else {
        // LOUD failure surface (silent-data-loss incident 2026-07-16: 18
        // consecutive autosave 400s went unnoticed behind the status chip and
        // the server draft stayed empty). One toast per failure streak.
        if (!errorToastShownRef.current) {
          errorToastShownRef.current = true;
          toast.error(
            t('blog_writer.autosave_failed_title', { defaultValue: 'Autosave is failing' }),
            {
              description: t('blog_writer.autosave_failed_body', {
                defaultValue:
                  'Your latest changes are NOT saved to the server yet. Keep this tab open — do not refresh — and try a small edit to retry.',
              }),
              duration: 10000,
            },
          );
        }
        dispatch({ type: 'AUTOSAVE_STATUS', status: 'error' });
      }
    },
  });
  const patchMutateRef = useRef(patchMutation.mutate);
  patchMutateRef.current = patchMutation.mutate;

  // Serialize once per state change; the string doubles as the change key.
  const serializedSnapshot = useMemo(() => {
    if (disabled || state.draftId === null) return null;
    return JSON.stringify(serializeBlogSnapshot(state));
  }, [disabled, state]);

  // While a SHORT pipeline phase is in flight (research/outline/audit — one
  // model call each), a save would race that call for the isolate's CPU budget
  // (the Free-plan 10ms ceiling once made a PATCH burst a 503 cascade that
  // lost the written content). Pause autosave for those; one save fires when
  // the phase settles (the snapshot is still dirty, so the effect below runs
  // as soon as `activelyGenerating` clears).
  //
  // 'writing' is deliberately NOT paused (session-expired data-loss report
  // 2026-07-20: a tab closed mid-write resumed at the outline with every
  // written section gone). Sections land whole every ~15-30s, so the debounce
  // fires ONE serialized PATCH per section — never a burst — and the
  // isPending guard below keeps saves strictly sequential.
  const activelyGenerating =
    state.phase === 'researching' || state.phase === 'outlining' || state.phase === 'auditing';

  // Crash mirror: every snapshot change lands in localStorage SYNCHRONOUSLY —
  // including during generation and when the network save later fails. This is
  // what survives a closed tab or an expired session; resume prefers it when
  // it holds more written work than the server copy (pickRicherSnapshot).
  useEffect(() => {
    if (serializedSnapshot !== null && state.draftId !== null) {
      saveDraftMirror(state.draftId, serializedSnapshot);
    }
  }, [serializedSnapshot, state.draftId]);

  const patchInFlight = patchMutation.isPending;
  const patchErrored = patchMutation.isError;
  /** Snapshot of the last ATTEMPTED save — a failed attempt is not retried
   *  until the snapshot changes again (no hot 2s retry loop against a dead
   *  session; the mirror above already holds the unsaved work). */
  const lastAttemptRef = useRef<string | null>(null);
  useEffect(() => {
    if (serializedSnapshot === null || state.draftId === null) return;
    if (serializedSnapshot === lastSavedRef.current) return;
    if (activelyGenerating) return; // defer the save until the phase settles
    if (patchInFlight) return; // strictly sequential — re-arms when it lands
    if (patchErrored && serializedSnapshot === lastAttemptRef.current) return;
    const draftId = state.draftId;
    const timer = window.setTimeout(() => {
      dispatch({ type: 'AUTOSAVE_STATUS', status: 'saving' });
      const serialized = JSON.stringify(serializeBlogSnapshot(stateRef.current));
      lastAttemptRef.current = serialized;
      patchMutateRef.current({
        id: draftId,
        body: buildPatchBody(stateRef.current),
        serialized,
      });
    }, AUTOSAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [dispatch, serializedSnapshot, state.draftId, activelyGenerating, patchInFlight, patchErrored]);

  // ── Resume hydration ────────────────────────────────────────────────────────
  const resumeMutation = useMutation({
    mutationFn: async (id: string) => ({ id, ...(await getBlogPost(id)) }),
    onSuccess: ({ id, projection, editorState }) => {
      if (!isBlogEditorStateSnapshot(editorState)) {
        // Unknown/absent snapshot (or a future version) — leave the pipeline
        // untouched and stop offering the card.
        setResumeDismissed(true);
        return;
      }
      // Crash recovery: if the local mirror of THIS draft holds more written
      // sections than the server copy (tab closed / session expired mid-write,
      // before the save landed), hydrate the mirror instead. lastSavedRef
      // stays on the SERVER copy so the snapshot reads dirty and the next
      // autosave tick pushes the recovered work up.
      const { snapshot, fromMirror } = pickRicherSnapshot(id, editorState, loadDraftMirror());
      lastSavedRef.current = JSON.stringify(editorState);
      dispatch({
        type: 'HYDRATE_FROM_SERVER',
        draftId: id,
        snapshot,
        published: publishedFromProjection(projection),
        scheduled: scheduledFromProjection(projection),
      });
      dispatch({ type: 'AUTOSAVE_STATUS', status: fromMirror ? 'saving' : 'saved' });
    },
    onError: (e) => {
      if (e instanceof BlogApiUnavailableError) markDisabled();
      else setResumeDismissed(true);
    },
  });
  const resumeMutateRef = useRef(resumeMutation.mutate);
  resumeMutateRef.current = resumeMutation.mutate;

  const resumeDraft = useCallback((id: string) => {
    resumeMutateRef.current(id);
  }, []);
  const dismissResume = useCallback(() => setResumeDismissed(true), []);

  // ── Notification deep-link: ?post=<id> (PRD-23 actionUrl contract) ─────────
  // A notification's actionUrl is `/tools/ai/ai-blog-writer?post={id}` —
  // hydrate that exact draft on arrival instead of offering the newest-draft
  // card. Fires at most once per mount (StrictMode-safe ref guard), only
  // while the pipeline is idle + unbound, and strips the param afterwards so
  // refresh/back doesn't re-trigger. Failures fall back to the normal resume
  // card via the mutation's onError.
  const [searchParams, setSearchParams] = useSearchParams();
  const deepLinkTriedRef = useRef(false);
  useEffect(() => {
    if (deepLinkTriedRef.current || disabled) return;
    const postId = searchParams.get('post')?.trim();
    if (!postId) return;
    const s = stateRef.current;
    if (s.phase !== 'idle' || s.draftId !== null) return;
    deepLinkTriedRef.current = true;
    resumeMutateRef.current(postId);
    const next = new URLSearchParams(searchParams);
    next.delete('post');
    setSearchParams(next, { replace: true });
  }, [disabled, searchParams, setSearchParams]);

  const resumeCandidate =
    !disabled && !resumeDismissed && state.phase === 'idle' && state.draftId === null
      ? (draftsQuery.data?.[0] ?? null)
      : null;

  // Unsaved-work signal for the publish gate. `serializedSnapshot` (reactive)
  // differs from `lastSavedRef` whenever the editor has changes the server
  // hasn't acknowledged; the mutation success handlers both update the ref AND
  // dispatch an AUTOSAVE_STATUS that re-renders, so reading the ref here is
  // consistent. When persistence is off there is nothing to flush → false.
  const pendingSave =
    !disabled &&
    ((serializedSnapshot !== null && serializedSnapshot !== lastSavedRef.current) ||
      patchMutation.isPending ||
      createMutation.isPending);

  return {
    enabled: !disabled,
    pendingSave,
    resumeCandidate,
    resuming: resumeMutation.isPending,
    resumeDraft,
    dismissResume,
  };
}
