// DetectionResult.demo — hand-mountable fixtures for eyeballing the detector-v2
// UI WITHOUT a backend, route, or deploy. Import `DetectionResultDemo` into any
// throwaway route/story and render it, or use the individual fixtures in a test.
//
// Not wired into routing on purpose (task constraint: no public route, no deploy).

import { DetectionResult } from './DetectionResult';
import type { DetectorV2Result } from './types';

// Realistic-ish stylometric signal block reused across fixtures with tweaks.
function signals(overrides: Partial<Record<string, number>> = {}): Record<string, number> {
  return {
    meanSentenceLen: 18.4,
    sentLenSD: 6.2,
    sentLenCV: 0.34,
    ttr: 0.52,
    hapaxRatio: 0.41,
    lexicalDensity: 0.48,
    avgWordLen: 4.7,
    longWordRatio: 0.18,
    stopwordRatio: 0.44,
    fleschReadingEase: 58,
    fleschKincaidGrade: 9.1,
    gunningFog: 11.3,
    bigramRepetition: 0.08,
    trigramRepetition: 0.03,
    punctuationDensity: 0.11,
    ...overrides,
  };
}

const AI_CAVEAT =
  'This is a stylometric proxy trained on our own corpus — it is not GPTZero, Turnitin, or any external detector, and it can be wrong in both directions. Do not use it as sole evidence of authorship.';

/** Reads largely machine-like — high, confident AI band. */
export const aiFixture: DetectorV2Result = {
  version: 'detector-v2',
  docAiProb: 0.86,
  band: 'high',
  classification: 'full_ai',
  sentences: [
    { text: 'Artificial intelligence has fundamentally transformed the modern landscape of technology.', aiProb: 0.91 },
    { text: 'It is important to note that these systems offer numerous benefits across various domains.', aiProb: 0.88 },
    { text: 'Furthermore, organizations can leverage these tools to optimize their operational efficiency.', aiProb: 0.9 },
    { text: 'In conclusion, the potential applications are both vast and far-reaching in scope.', aiProb: 0.72 },
  ],
  signals: signals({ sentLenCV: 0.12, ttr: 0.38, bigramRepetition: 0.22, trigramRepetition: 0.14 }),
  caveat: AI_CAVEAT,
};

/** Reads very human — low AI band. */
export const humanFixture: DetectorV2Result = {
  version: 'detector-v2',
  docAiProb: 0.14,
  band: 'low',
  classification: 'full_human',
  sentences: [
    { text: 'Honestly? I wasn’t sure the old truck would even start that morning.', aiProb: 0.08 },
    { text: 'It coughed, sputtered, and then — somehow — rumbled to life.', aiProb: 0.12 },
    { text: 'My grandfather used to say the thing ran on stubbornness alone.', aiProb: 0.19 },
    { text: 'He wasn’t wrong, and I still miss arguing with him about it.', aiProb: 0.1 },
  ],
  signals: signals({ sentLenCV: 0.61, ttr: 0.74, bigramRepetition: 0.02, punctuationDensity: 0.19 }),
  caveat: AI_CAVEAT,
};

/** Mixed authorship signals — medium band, no confident direction. */
export const mixedFixture: DetectorV2Result = {
  version: 'detector-v2',
  docAiProb: 0.53,
  band: 'medium',
  classification: 'mix',
  sentences: [
    { text: 'I started the essay the night before it was due, as usual.', aiProb: 0.22 },
    { text: 'Leveraging a synergistic framework, the analysis proceeds systematically across each dimension.', aiProb: 0.84 },
    { text: 'But then I got tired and just wrote what I actually thought.', aiProb: 0.18 },
    { text: 'Consequently, the aforementioned methodology yields a comprehensive and robust set of conclusions.', aiProb: 0.79 },
    { text: 'Anyway, my teacher gave it a B minus and told me to pick a lane.', aiProb: 0.15 },
  ],
  signals: signals({ sentLenCV: 0.38, ttr: 0.6 }),
  caveat: AI_CAVEAT,
};

/** Too short / inconclusive — no confident read. */
export const inconclusiveFixture: DetectorV2Result = {
  version: 'detector-v2',
  docAiProb: 0.5,
  band: 'inconclusive',
  classification: 'inconclusive',
  sentences: [
    { text: 'Thanks for the update.', aiProb: 0.5 },
    { text: 'Talk soon.', aiProb: 0.5 },
  ],
  signals: signals({ meanSentenceLen: 3.5, sentLenSD: 0.7 }),
  caveat: AI_CAVEAT,
};

const FIXTURES: { key: string; label: string; result: DetectorV2Result; input: string }[] = [
  { key: 'ai', label: 'AI-styled (high band)', result: aiFixture, input: aiFixture.sentences.map((s) => s.text).join(' ') },
  { key: 'human', label: 'Human-styled (low band)', result: humanFixture, input: humanFixture.sentences.map((s) => s.text).join(' ') },
  { key: 'mixed', label: 'Mixed (medium band)', result: mixedFixture, input: mixedFixture.sentences.map((s) => s.text).join(' ') },
  {
    key: 'inconclusive',
    label: 'Inconclusive (too short)',
    result: inconclusiveFixture,
    input: inconclusiveFixture.sentences.map((s) => s.text).join(' '),
  },
];

/** Renders every fixture stacked, each in its own card, for a quick visual sweep. */
export function DetectionResultDemo() {
  return (
    <div className="mx-auto max-w-3xl space-y-12 p-6">
      {FIXTURES.map((f) => (
        <section key={f.key} className="space-y-4">
          <h2 className="text-lg font-semibold text-foreground">{f.label}</h2>
          <div className="rounded-lg border border-border bg-background p-6">
            <DetectionResult result={f.result} inputText={f.input} />
          </div>
        </section>
      ))}
      {/* Empty state */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-foreground">Empty state</h2>
        <div className="rounded-lg border border-border bg-background p-6">
          <DetectionResult result={null} inputText="" />
        </div>
      </section>
    </div>
  );
}

export default DetectionResultDemo;
