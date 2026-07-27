// ListenToArticle — "Listen to this article" via the native Web Speech API
// (site-audit batch, audio reader v2). SPA twin of the Worker page's listen
// island: zero external TTS services for playback.
//
// Mechanics (mirrors the island — keep the two in sync):
// - Renders nothing when speechSynthesis is unavailable (feature-detected).
// - Reads PROSE blocks only from the tagged article container
//   ([data-blog-article]): headings, paragraphs, list items, quotes — never
//   captions, code, or chrome. Elements are collected lazily on first play so
//   the component never races the article render.
// - One utterance PER BLOCK, queued by index — long single utterances stall
//   silently in Chrome; per-block queuing also gives a natural progress unit,
//   makes pause/resume (cancel + continue from index) reliable everywhere,
//   and is the SYNC UNIT for highlighting: the active block carries
//   `.blog-tts-active` (theme-accent glow, styled in index.css) and scrolls
//   into view. Block-level by design — word-level onboundary events are
//   unreliable across browsers/voices.
// - MP3 download: fetches the Worker's narration endpoint
//   (GET /api/blog/public/:slug/audio). The route is DARK until the operator
//   enables server TTS — a 501 hides the button for the session (the browser
//   cannot capture Web Speech output, so a real MP3 is server-made only).
// - Auto-pauses when the tab hides; cancels on unmount/navigation.

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Download, Headphones, Loader2, Pause, Play, Square } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { backendUrl } from '@/lib/runners/backend-fetch';

const BLOCK_SELECTOR = 'h1,h2,h3,p,li,blockquote';
const SKIP_CLOSEST =
  'figure,figcaption,pre,section.sources,section.comments,section.faq,.lock,.rest-outline';

interface SpokenBlock {
  el: HTMLElement;
  text: string;
}

function collectBlocks(): SpokenBlock[] {
  const root = document.querySelector('[data-blog-article]');
  if (!root) return [];
  const out: SpokenBlock[] = [];
  root.querySelectorAll<HTMLElement>(BLOCK_SELECTOR).forEach((el) => {
    if (el.closest(SKIP_CLOSEST)) return;
    const text = (el.innerText || '').replace(/\s+/g, ' ').trim();
    if (text) out.push({ el, text });
  });
  return out;
}

type ListenState = 'idle' | 'playing' | 'paused';
type DownloadState = 'idle' | 'busy' | 'unavailable';

export function ListenToArticle({ slug, locked = false }: { slug: string; locked?: boolean }) {
  const { t } = useTranslation('blog');
  const [state, setState] = useState<ListenState>('idle');
  const [progress, setProgress] = useState<{ at: number; total: number } | null>(null);
  const [download, setDownload] = useState<DownloadState>('idle');
  const blocksRef = useRef<SpokenBlock[]>([]);
  const indexRef = useRef(0);
  const activeRef = useRef<HTMLElement | null>(null);
  const stateRef = useRef<ListenState>('idle');
  stateRef.current = state;

  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  // Clear highlight + cancel queued speech on unmount; auto-pause on tab hide.
  useEffect(() => {
    if (!supported) return;
    const onHide = () => {
      if (document.hidden && stateRef.current === 'playing') pause();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      activeRef.current?.classList.remove('blog-tts-active');
      overlayRef.current?.remove();
      window.speechSynthesis.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported]);

  if (!supported) return null;

  // OVERLAY highlighter — a real DOM element drawn over the spoken block with
  // INLINE styles (position/size/color), so no stylesheet pipeline, cascade, or
  // paint quirk can suppress it (the CSS-class approach computed correctly yet
  // was not visible for real users — 2026-07-23). Positioned in document
  // coordinates, so scrolling never desyncs it; repositioned per block.
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const placeOverlay = (el: HTMLElement) => {
    let overlay = overlayRef.current;
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.setAttribute('data-blog-tts-overlay', '');
      overlay.setAttribute('aria-hidden', 'true');
      const s = overlay.style;
      s.position = 'absolute';
      s.pointerEvents = 'none';
      s.zIndex = '30';
      s.borderRadius = '8px';
      s.opacity = '0.22';
      s.transition = 'top 0.2s ease, height 0.2s ease';
      overlayRef.current = overlay;
    }
    const scope = document.querySelector('[data-blog-reader-scope]');
    const styles = scope ? getComputedStyle(scope) : null;
    const primary = styles ? styles.getPropertyValue('--primary').trim() : '';
    // Fall back to a theme token, never a hardcoded brand color: --foreground
    // (dimmed by the overlay's 0.22 opacity) then currentColor (inherits the
    // reader's foreground) so the highlight stays theme-consistent in any theme.
    const foreground = styles ? styles.getPropertyValue('--foreground').trim() : '';
    const accent = primary || foreground || 'currentColor';
    overlay.style.background = accent;
    overlay.style.boxShadow = `-6px 0 0 0 ${accent}`;
    const rect = el.getBoundingClientRect();
    overlay.style.top = `${rect.top + window.scrollY - 4}px`;
    overlay.style.left = `${rect.left + window.scrollX - 8}px`;
    overlay.style.width = `${rect.width + 16}px`;
    overlay.style.height = `${rect.height + 8}px`;
    if (!overlay.isConnected) document.body.appendChild(overlay);
  };
  const clearOverlay = () => {
    overlayRef.current?.remove();
  };

  const mark = (el: HTMLElement | null) => {
    activeRef.current?.classList.remove('blog-tts-active');
    activeRef.current = el;
    if (el) {
      el.classList.add('blog-tts-active');
      placeOverlay(el);
      const calm =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      try {
        el.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
      } catch {
        // scrollIntoView options unsupported — highlighting alone still works
      }
    } else {
      clearOverlay();
    }
  };

  const speakFrom = (i: number) => {
    const blocks = blocksRef.current;
    if (i >= blocks.length) {
      stop();
      return;
    }
    indexRef.current = i;
    setProgress({ at: i + 1, total: blocks.length });
    // Re-resolve the block from the LIVE DOM at each step: a reader re-render
    // (progress state → React re-applies the article html) detaches the nodes
    // captured at play() — the stale ref then has a ZERO rect, so the overlay
    // collapsed to nothing from block 1 onward (visible only on the first
    // block, root-caused 2026-07-23). Same index in a fresh collect is the
    // same block; fall back to the captured node if the DOM shape changed.
    const fresh = collectBlocks();
    const el =
      fresh[i] && fresh[i]!.text === blocks[i]!.text ? fresh[i]!.el : blocks[i]!.el;
    mark(el);
    const utterance = new SpeechSynthesisUtterance(blocks[i]!.text);
    utterance.onend = () => {
      if (stateRef.current === 'playing') speakFrom(indexRef.current + 1);
    };
    utterance.onerror = () => stop();
    window.speechSynthesis.speak(utterance);
  };

  const play = () => {
    if (blocksRef.current.length === 0) blocksRef.current = collectBlocks();
    if (blocksRef.current.length === 0) {
      // Nothing spoke-able (e.g. an image-only post) — explain rather than
      // leave the button looking dead.
      toast.info(t('listen_empty', { defaultValue: 'Nothing to read aloud in this article.' }));
      return;
    }
    setState('playing');
    stateRef.current = 'playing';
    speakFrom(state === 'paused' ? indexRef.current : 0);
  };

  const pause = () => {
    setState('paused');
    stateRef.current = 'paused';
    window.speechSynthesis.cancel();
  };

  const stop = () => {
    setState('idle');
    stateRef.current = 'idle';
    indexRef.current = 0;
    setProgress(null);
    mark(null);
    window.speechSynthesis.cancel();
  };

  const downloadMp3 = async () => {
    if (download !== 'idle') return;
    setDownload('busy');
    try {
      const res = await fetch(backendUrl(`/api/blog/public/${encodeURIComponent(slug)}/audio`));
      if (res.status === 501) {
        // Server narration not enabled — hide the button for this session.
        setDownload('unavailable');
        return;
      }
      if (!res.ok) {
        // A real failure (network/500) — tell the user instead of resetting
        // silently; the 501 "not enabled" path above stays quiet (button hides).
        toast.error(t('listen_download_error', { defaultValue: "Couldn't prepare the audio — please try again." }));
        setDownload('idle');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug}.mp3`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setDownload('idle');
    } catch {
      toast.error(t('listen_download_error', { defaultValue: "Couldn't prepare the audio — please try again." }));
      setDownload('idle');
    }
  };

  return (
    <div
      className="flex flex-wrap items-center gap-2 rounded-full border bg-card/60 py-1 pl-1.5 pr-3 text-xs"
      data-testid="blog-listen"
    >
      <Button
        size="sm"
        variant={state === 'playing' ? 'secondary' : 'ghost'}
        // h-7 visual, ~40px tap target via a layout-neutral ::before (WCAG 2.5.8).
        className="relative h-7 gap-1.5 rounded-full px-3 text-xs before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
        onClick={state === 'playing' ? pause : play}
        data-testid="blog-listen-toggle"
      >
        {state === 'playing' ? (
          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {state === 'playing'
          ? t('listen_pause', { defaultValue: 'Pause' })
          : state === 'paused'
            ? t('listen_resume', { defaultValue: 'Resume' })
            : t('listen', { defaultValue: 'Listen' })}
      </Button>
      {state !== 'idle' ? (
        <Button
          size="sm"
          variant="ghost"
          // Icon-only: a centered, layout-neutral 40x40 ::before hit overlay.
          className="relative h-7 gap-1 rounded-full px-2 text-xs text-muted-foreground before:absolute before:left-1/2 before:top-1/2 before:h-10 before:w-10 before:-translate-x-1/2 before:-translate-y-1/2 before:content-['']"
          onClick={stop}
          aria-label={t('listen_stop', { defaultValue: 'Stop listening' })}
          data-testid="blog-listen-stop"
        >
          <Square className="h-3 w-3" aria-hidden="true" />
        </Button>
      ) : (
        <Headphones className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
      )}
      {/* MP3 download is server-rendered from the FULL post, so it is withheld on
          a locked teaser/members post — offering it would narrate content past
          the gate. In-browser "Listen" stays available: it reads only the
          truncated teaser that is actually in the DOM, matching the visible UI. */}
      {!locked && download !== 'unavailable' ? (
        <Button
          size="sm"
          variant="ghost"
          className="h-7 gap-1.5 rounded-full px-2.5 text-xs text-muted-foreground"
          onClick={() => void downloadMp3()}
          disabled={download === 'busy'}
          data-testid="blog-listen-download"
        >
          {download === 'busy' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {t('listen_download', { defaultValue: 'MP3' })}
        </Button>
      ) : null}
      {/* Tell the reader the spoken audio covers only the visible preview. */}
      {locked ? (
        <span className="text-muted-foreground" data-testid="blog-listen-preview-note">
          {t('listen_preview_only', { defaultValue: 'Preview only' })}
        </span>
      ) : null}
      {progress ? (
        <span className="tabular-nums text-muted-foreground" data-testid="blog-listen-progress">
          {progress.at} / {progress.total}
        </span>
      ) : null}
    </div>
  );
}
