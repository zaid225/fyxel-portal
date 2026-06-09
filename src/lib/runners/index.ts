// Tool-runner registry (PRD-04 §2 "future Batch 03 pipeline will read
// tools.runner_key to dispatch").
//
// What this file is
// ────────────────────────────────────────────────────────────────────────
// A single-source-of-truth map from inventory `runner_key` →
// `RunnerModule`. The dispatcher (any UI page that runs a tool) looks
// up the runner via `getRunner(tool.runner_key)`, then calls
// `runner.run({ toolId, inputs, ... })`. Adding a new RUNNER-* task
// means:
//
//   1. Implementing the new runner module under `./<runner-key>.ts`
//      exporting `{ key, categories, run }` from `./types.ts#RunnerModule`.
//   2. Importing it here and adding the entry to `RUNNERS`.
//   3. The unit test in `__tests__/index.test.ts` (added when the second
//      runner lands) will catch desync between filename / `key` /
//      registry-map-key.
//
// Why a plain object map (not a hook / not a context provider)
// ────────────────────────────────────────────────────────────────────────
// Runners are pure modules — no React state, no per-mount lifecycle. A
// hook would force every tool page to dispatch via render — but dispatch
// should happen in an event handler / mutation (`useMutation` body), not
// inside a component tree. A plain map keeps that contract clean and
// lets the server-side dispatcher import the same module set without
// React being on the dependency graph.

import type { RunnerModule } from './types';
import { codeFormatterRunner } from './code-formatter';
import { codeRunner } from './code-runner';
import { colorConverterRunner } from './color-converter-runner';
import { cssRunner } from './css-runner';
import { encodingSecurityRunner } from './encoding_security-runner';
import { generatorsRunner } from './generators-runner';
import { hashGeneratorRunner } from './hash-generator';
import { jsonDataRunner } from './json_data-runner';
import { jsonToCodeRunner } from './json-to-code';
import { randomDataRunner } from './random-data';
import { aiRunner } from './ai-runner';
import { fileConversionRunner } from './file-conversion-runner';
import { imageCanvasRunner } from './image-canvas-runner';
import { mediaClientRunner } from './media-client-runner';
import { indiaRunner } from './india-runner';
import { mathRunner } from './math-runner';
import { networkingRunner } from './networking-runner';
import { pdfRunner } from './pdf-runner';
import { seoRunner } from './seo-runner';
import { socialMediaRunner } from './social-media-runner';
import { stringEscapeRunner } from './string-escape';
import { timeDateRunner } from './time-date-runner';
import { svgClientRunner } from './svg-client-runner';
import { textRunner } from './text-runner';
import { proxyRunner } from './proxy-runner';

/**
 * The active client-side runner set. Keyed by inventory `runner_key`.
 *
 * Server-side runners (the `app+backend` repo set in TOOLS_INVENTORY.json
 * `runner_key`s like `pdf-runner`, `image-photon-runner`, etc.) live in
 * `nexvert-backend/src/lib/runners/` and have a parallel registry there.
 * The Hono dispatcher mirrors this shape so a future hybrid-mode router
 * can fall back between client and server transparently.
 */
export const RUNNERS: Readonly<Record<string, RunnerModule>> = Object.freeze({
  [textRunner.key]: textRunner,
  [jsonDataRunner.key]: jsonDataRunner,
  [encodingSecurityRunner.key]: encodingSecurityRunner,
  [codeRunner.key]: codeRunner,
  [codeFormatterRunner.key]: codeFormatterRunner,
  [colorConverterRunner.key]: colorConverterRunner,
  [cssRunner.key]: cssRunner,
  [svgClientRunner.key]: svgClientRunner,
  [generatorsRunner.key]: generatorsRunner,
  [hashGeneratorRunner.key]: hashGeneratorRunner,
  [jsonToCodeRunner.key]: jsonToCodeRunner,
  [randomDataRunner.key]: randomDataRunner,
  [stringEscapeRunner.key]: stringEscapeRunner,
  [mathRunner.key]: mathRunner,
  [timeDateRunner.key]: timeDateRunner,
  [networkingRunner.key]: networkingRunner,
  [socialMediaRunner.key]: socialMediaRunner,
  [indiaRunner.key]: indiaRunner,
  [seoRunner.key]: seoRunner,
  [fileConversionRunner.key]: fileConversionRunner,
  [imageCanvasRunner.key]: imageCanvasRunner,
  [mediaClientRunner.key]: mediaClientRunner,
  [pdfRunner.key]: pdfRunner,
  [aiRunner.key]: aiRunner,
  [proxyRunner.key]: proxyRunner,
});

/**
 * Resolve a runner by `runner_key`. Returns `undefined` if no runner is
 * registered — callers should surface `UNKNOWN_TOOL` to the user rather
 * than throwing, mirroring the runner's own `UNKNOWN_TOOL` failure code.
 */
export function getRunner(runnerKey: string): RunnerModule | undefined {
  return RUNNERS[runnerKey];
}

export type { RunOptions, RunResult, RunSuccess, RunFailure, RunnerModule } from './types';
export {
  textRunner,
  jsonDataRunner,
  encodingSecurityRunner,
  codeRunner,
  codeFormatterRunner,
  colorConverterRunner,
  cssRunner,
  svgClientRunner,
  generatorsRunner,
  hashGeneratorRunner,
  jsonToCodeRunner,
  randomDataRunner,
  stringEscapeRunner,
  mathRunner,
  timeDateRunner,
  networkingRunner,
  socialMediaRunner,
  indiaRunner,
  seoRunner,
  fileConversionRunner,
  imageCanvasRunner,
  mediaClientRunner,
  pdfRunner,
  aiRunner,
  proxyRunner,
};
