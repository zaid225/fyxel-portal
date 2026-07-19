// ListenToArticle — "Listen to this article" via the native Web Speech API
// (site-audit batch). SPA twin of the Worker page's listen island: zero
// external TTS services, zero cost, works offline-ish (voices are local).
//
// Mechanics (mirrors the island — keep the two in sync):
// - Renders nothing when speechSynthesis is unavailable (feature-detected).
// - Reads PROSE blocks only from the tagged article container
//   ([data-blog-article]): headings, paragraphs, list items, quotes — never
//   captions, code, or chrome. Text is collected lazily on first play so the
//   component never races the article render.
// - One utterance PER BLOCK, queued by index — long single utterances stall
//   silently in Chrome; per-block queuing also gives a natural progress unit
//   and makes pause/resume (cancel + continue from index) reliable everywhere.
// - Auto-pauses when the tab hides; cancels on unmount/navigation.

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Headphones, Pause, Play, Square } from 'lucide-react';

import { Button } from '@/components/ui/button';

const BLOCK_SELECTOR = 'h1,h2,h3,p,li,blockquote';
const SKIP_CLOSEST =
  'figure,figcaption,pre,section.sources,section.comments,section.faq,.lock,.rest-outline';

function collectBlocks(): string[] {
  const root = document.querySelector('[data-blog-article]');
  if (!root) return [];
  const out: string[] = [];
  root.querySelectorAll<HTMLElement>(BLOCK_SELECTOR).forEach((el) => {
    if (el.closest(SKIP_CLOSEST)) return;
    const text = (el.innerText || '').replace(/\s+/g, ' ').trim();
    if (text) out.push(text);
  });
  return out;
}

type ListenState = 'idle' | 'playing' | 'paused';

export function ListenToArticle() {
  const { t } = useTranslation('blog');
  const [state, setState] = useState<ListenState>('idle');
  const [progress, setProgress] = useState<{ at: number; total: number } | null>(null);
  const blocksRef = useRef<string[]>([]);
  const indexRef = useRef(0);
  const stateRef = useRef<ListenState>('idle');
  stateRef.current = state;

  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  // Cancel any queued speech when the reader unmounts (route change) and
  // auto-pause when the tab is hidden — background narration is disorienting.
  useEffect(() => {
    if (!supported) return;
    const onHide = () => {
      if (document.hidden && stateRef.current === 'playing') pause();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.speechSynthesis.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported]);

  if (!supported) return null;

  const speakFrom = (i: number) => {
    const blocks = blocksRef.current;
    if (i >= blocks.length) {
      stop();
      return;
    }
    indexRef.current = i;
    setProgress({ at: i + 1, total: blocks.length });
    const utterance = new SpeechSynthesisUtterance(blocks[i]!);
    utterance.onend = () => {
      if (stateRef.current === 'playing') speakFrom(indexRef.current + 1);
    };
    utterance.onerror = () => stop();
    window.speechSynthesis.speak(utterance);
  };

  const play = () => {
    if (blocksRef.current.length === 0) blocksRef.current = collectBlocks();
    if (blocksRef.current.length === 0) return;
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
    window.speechSynthesis.cancel();
  };

  return (
    <div
      className="flex flex-wrap items-center gap-2 rounded-full border bg-card/60 py-1 pl-1.5 pr-3 text-xs"
      data-testid="blog-listen"
    >
      <Button
        size="sm"
        variant={state === 'playing' ? 'secondary' : 'ghost'}
        className="h-7 gap-1.5 rounded-full px-3 text-xs"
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
          className="h-7 gap-1 rounded-full px-2 text-xs text-muted-foreground"
          onClick={stop}
          aria-label={t('listen_stop', { defaultValue: 'Stop listening' })}
          data-testid="blog-listen-stop"
        >
          <Square className="h-3 w-3" aria-hidden="true" />
        </Button>
      ) : (
        <Headphones className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
      )}
      {progress ? (
        <span className="tabular-nums text-muted-foreground" data-testid="blog-listen-progress">
          {progress.at} / {progress.total}
        </span>
      ) : null}
    </div>
  );
}
