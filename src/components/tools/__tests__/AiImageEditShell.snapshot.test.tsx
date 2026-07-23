// AiImageEditShell share-snapshot capture (SHARING-01 follow-up).
//
// Regression test: AI image-EDIT tools shared with NO input/output because
// AiImageEditShell never called recordToolRun on its success path (the one
// AI shell that was missing the recording the other AI shells already do).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

// Mock the AI runner — fixed success envelope with an edited image_url.
// `vi.hoisted` so both the fn and DATA_URL exist when the hoisted vi.mock
// factories run (they're hoisted above normal top-level consts).
const { mockRun, DATA_URL } = vi.hoisted(() => {
  const DATA_URL = 'data:image/png;base64,AAAA';
  return {
    DATA_URL,
    mockRun: vi.fn(async () => ({
      ok: true as const,
      outputs: { image_url: DATA_URL, tokens_in: 10, tokens_out: 20 },
      errorCode: null,
      errorMessage: null,
      durationMs: 30,
    })),
  };
});
vi.mock('@/lib/runners/ai-runner', () => ({ aiRunner: { run: mockRun } }));

// usePlan reads /api/me + Clerk — stub to a plan name.
vi.mock('@/hooks/usePlan', () => ({ usePlan: () => ({ name: 'Free' }) }));

// ImageInput owns a FileReader; stub it to a button that emits a data URL so
// the test can set the source image without simulating file I/O.
vi.mock('@/components/tools/ImageInput', () => ({
  ImageInput: ({ onChange, testidPrefix }: { onChange: (u: string) => void; testidPrefix?: string }) => (
    <button type="button" data-testid={`${testidPrefix ?? 'image-input'}-pick`} onClick={() => onChange(DATA_URL)}>
      pick
    </button>
  ),
  // The shell now imports this constant for its default maxBytes; the mock must
  // re-export it or the module load throws "No export is defined".
  AI_VISION_MAX_IMAGE_BYTES: Math.floor(4.4 * 1024 * 1024),
}));

import { AiImageEditShell } from '../AiImageEditShell';
import {
  getToolRunSnapshot,
  __resetToolRunRegistry,
} from '@/lib/sharing/share-snapshot';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US', ns: ['tools'], defaultNS: 'tools',
    resources: { 'en-US': { tools: {} } },
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
  return i18n;
}

const SLUG = '/tools/image/bg-remover';

beforeEach(() => {
  mockRun.mockClear();
  __resetToolRunRegistry();
});

describe('AiImageEditShell snapshot capture', () => {
  it('records the run snapshot on a successful edit', async () => {
    const user = userEvent.setup();
    render(
      <I18nextProvider i18n={makeI18n()}>
        <AiImageEditShell
          toolId="image.bg_remover"
          toolFullSlug={SLUG}
          inputLabel="Source image"
          testidPrefix="edit"
        />
      </I18nextProvider>,
    );

    expect(getToolRunSnapshot(SLUG)).toBeNull();

    // Pick an image (mocked ImageInput) → enables Run → run.
    await user.click(screen.getByTestId('edit-image-pick'));
    await user.click(screen.getByTestId('edit-run'));

    await waitFor(() => {
      const snap = getToolRunSnapshot(SLUG);
      expect(snap).not.toBeNull();
      expect(snap?.inputSnapshot).toMatchObject({ image: DATA_URL });
      expect(snap?.outputSnapshot).toMatchObject({ image_url: DATA_URL });
    });
  });
});
