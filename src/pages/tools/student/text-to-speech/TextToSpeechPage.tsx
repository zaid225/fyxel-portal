// Text to Speech (student.text_to_speech).
//
// Uses the browser's native SpeechSynthesis API (window.speechSynthesis).
// No third-party SDK, no API call, no audio asset download. Voice
// selection enumerates whatever the user's OS/browser exposes; this
// varies wildly (Chrome on Windows has 20+, Safari on iOS has 1–2,
// headless test env has 0). The page degrades gracefully if the API or
// voices are absent.
//
// Controls: voice picker, rate (0.5–2), pitch (0.5–2), volume (0–1).
// Buttons: Play / Pause / Stop / Resume.

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Volume2, Play, Pause, Square, RotateCw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Slider } from '@/components/ui/slider';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

type SpeechState = 'idle' | 'playing' | 'paused';

const DEFAULT_TEXT = 'Hello! This sentence will be read aloud using your browser\'s built-in speech synthesizer.';

function hasSpeechSynthesis(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

export interface TextToSpeechPageProps { category: PublicCategory; tool: PublicTool; }
export default function TextToSpeechPage({ category, tool }: TextToSpeechPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body />
    </ToolPageShell>
  );
}

function Body() {
  const { t } = useTranslation('tools');
  const supported = hasSpeechSynthesis();

  const [text, setText] = useState(DEFAULT_TEXT);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoice, setSelectedVoice] = useState<string>('');
  const [rate, setRate] = useState(1);
  const [pitch, setPitch] = useState(1);
  const [volume, setVolume] = useState(1);
  const [state, setState] = useState<SpeechState>('idle');
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  // Voices load asynchronously on most browsers — subscribe to onvoiceschanged.
  useEffect(() => {
    if (!supported) return;
    const synth = window.speechSynthesis;
    const refresh = () => {
      const list = synth.getVoices();
      setVoices(list);
      if (list.length > 0 && selectedVoice === '') {
        // Prefer the system default (`v.default === true`) or fall back to
        // the first matching the document language.
        const preferred = list.find((v) => v.default) ?? list.find((v) => v.lang.startsWith(document.documentElement.lang || 'en')) ?? list[0]!;
        setSelectedVoice(preferred.name);
      }
    };
    refresh();
    synth.addEventListener('voiceschanged', refresh);
    return () => {
      synth.removeEventListener('voiceschanged', refresh);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- selectedVoice only seeds on first load
  }, [supported]);

  // On unmount, cancel any in-flight speech so a navigation doesn't leave
  // the page silently narrating in the background.
  useEffect(() => {
    if (!supported) return;
    return () => {
      window.speechSynthesis.cancel();
    };
  }, [supported]);

  function play() {
    if (!supported || text.trim().length === 0) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    const voice = voices.find((v) => v.name === selectedVoice);
    if (voice) utt.voice = voice;
    utt.rate = rate;
    utt.pitch = pitch;
    utt.volume = volume;
    utt.onstart = () => setState('playing');
    utt.onpause = () => setState('paused');
    utt.onresume = () => setState('playing');
    utt.onend = () => setState('idle');
    utt.onerror = () => { setState('idle'); toast.error(t('text_to_speech.speak_failed', { defaultValue: 'Speech playback failed — try a different voice.' })); };
    utteranceRef.current = utt;
    synth.speak(utt);
  }

  function pause() {
    if (!supported) return;
    window.speechSynthesis.pause();
    setState('paused');
  }

  function resume() {
    if (!supported) return;
    window.speechSynthesis.resume();
    setState('playing');
  }

  function stop() {
    if (!supported) return;
    window.speechSynthesis.cancel();
    setState('idle');
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Volume2 className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('text_to_speech.input_heading', { defaultValue: 'Text to read aloud' })}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!supported ? (
            <Alert variant="destructive" data-testid="tts-unsupported">
              <AlertDescription>
                {t('text_to_speech.unsupported', { defaultValue: 'Your browser does not expose the Speech Synthesis API. Try Chrome, Edge, Safari, or Firefox on a desktop OS.' })}
              </AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="tts-text">{t('text_to_speech.text_label', { defaultValue: 'Text' })}</Label>
            <Textarea
              id="tts-text"
              data-testid="tts-text"
              rows={8}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('text_to_speech.text_placeholder', { defaultValue: 'Paste or type text to be read aloud…' })}
              disabled={!supported}
            />
          </div>

          {supported && voices.length > 0 ? (
            <div className="space-y-1.5">
              <Label htmlFor="tts-voice">{t('text_to_speech.voice_label', { defaultValue: 'Voice' })} ({voices.length})</Label>
              <Select value={selectedVoice} onValueChange={setSelectedVoice}>
                <SelectTrigger id="tts-voice" data-testid="tts-voice" className="w-full max-w-md">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {voices.map((v) => (
                    <SelectItem key={v.name} value={v.name}>
                      {v.name} ({v.lang}){v.default ? ' · default' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <SliderRow
              id="tts-rate"
              testId="tts-rate"
              label={t('text_to_speech.rate_label', { defaultValue: 'Rate' })}
              value={rate}
              onChange={setRate}
              min={0.5}
              max={2}
              step={0.1}
              disabled={!supported}
            />
            <SliderRow
              id="tts-pitch"
              testId="tts-pitch"
              label={t('text_to_speech.pitch_label', { defaultValue: 'Pitch' })}
              value={pitch}
              onChange={setPitch}
              min={0.5}
              max={2}
              step={0.1}
              disabled={!supported}
            />
            <SliderRow
              id="tts-volume"
              testId="tts-volume"
              label={t('text_to_speech.volume_label', { defaultValue: 'Volume' })}
              value={volume}
              onChange={setVolume}
              min={0}
              max={1}
              step={0.05}
              disabled={!supported}
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {state === 'idle' ? (
              <Button onClick={play} disabled={!supported || text.trim().length === 0} className="gap-1.5" data-testid="tts-play">
                <Play className="h-4 w-4" aria-hidden="true" />
                {t('text_to_speech.play', { defaultValue: 'Read aloud' })}
              </Button>
            ) : null}
            {state === 'playing' ? (
              <Button onClick={pause} variant="secondary" className="gap-1.5" data-testid="tts-pause">
                <Pause className="h-4 w-4" aria-hidden="true" />
                {t('text_to_speech.pause', { defaultValue: 'Pause' })}
              </Button>
            ) : null}
            {state === 'paused' ? (
              <Button onClick={resume} className="gap-1.5" data-testid="tts-resume">
                <RotateCw className="h-4 w-4" aria-hidden="true" />
                {t('text_to_speech.resume', { defaultValue: 'Resume' })}
              </Button>
            ) : null}
            {state !== 'idle' ? (
              <Button onClick={stop} variant="outline" className="gap-1.5" data-testid="tts-stop">
                <Square className="h-4 w-4" aria-hidden="true" />
                {t('text_to_speech.stop', { defaultValue: 'Stop' })}
              </Button>
            ) : null}
            <Badge variant="outline" className="ml-auto text-[10px]" data-testid="tts-state">
              {state === 'idle' ? t('text_to_speech.state_idle', { defaultValue: 'Idle' })
                : state === 'playing' ? t('text_to_speech.state_playing', { defaultValue: 'Playing' })
                : t('text_to_speech.state_paused', { defaultValue: 'Paused' })}
            </Badge>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

interface SliderRowProps {
  id: string;
  testId: string;
  label: string;
  value: number;
  onChange: (next: number) => void;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
}

function SliderRow({ id, testId, label, value, onChange, min, max, step, disabled }: SliderRowProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <Label htmlFor={id}>{label}</Label>
        <span className="font-mono tabular-nums text-muted-foreground" data-testid={`${testId}-value`}>{value.toFixed(2)}</span>
      </div>
      <Slider
        id={id}
        data-testid={testId}
        value={[value]}
        onValueChange={(v) => onChange(v[0] ?? value)}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
      />
    </div>
  );
}
