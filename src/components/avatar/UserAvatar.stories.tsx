/**
 * UserAvatar — Storybook stories (T-PROF-AUG-08, PRD-10 §6.1 + §6.8).
 *
 * Coverage matrix (the contract this file fulfils):
 *   5 sizes  (xs / sm / md / lg / xl)
 *   × 3 states (with-image / initials-only / anonymous)
 *   = 15 base stories, one named export per cell.
 *
 * Two extra supplementary stories cover role-ring variants (staff / admin /
 * super_admin) — they don't expand the base matrix but document the rest of
 * the component's prop surface.
 *
 * Why a local Storybook type shim
 * --------------------------------
 * This repo deliberately does NOT have Storybook installed yet — Batch 02 is
 * shipping app surfaces, Storybook infra is a later infra epic. T-PROF-AUG-08
 * still asks for the stories file because the per-component CSF3 story is the
 * canonical, version-controlled artifact that:
 *
 *   1. Documents every visual state in one greppable place (`*.stories.tsx`).
 *   2. Can be ingested as-is once Storybook lands (one-line import swap below).
 *   3. Pairs with the visual-regression matrix at
 *      `tests/visual/avatar/matrix.json` — same 15 cells, same naming, so the
 *      future Playwright `toHaveScreenshot()` loop can map story → baseline 1:1.
 *
 * The local `Meta` / `StoryObj` shim below is byte-compatible with
 * `@storybook/react`'s CSF3 types for the subset of fields we use. When
 * Storybook is installed in a future infra epic, the only change needed in
 * this file is to replace the marked shim block with:
 *
 *     import type { Meta, StoryObj } from '@storybook/react';
 *
 * No story body changes.
 */

import type { UserAvatarProps, UserAvatarSize } from './UserAvatar';
import { UserAvatar } from './UserAvatar';

// ---------------------------------------------------------------------------
// Local Storybook CSF3 type shim — delete when `@storybook/react` is installed.
// ---------------------------------------------------------------------------
type InferProps<TComponent> = TComponent extends (props: infer P) => unknown
  ? P
  : never;

interface Meta<TComponent> {
  title?: string;
  component?: TComponent;
  parameters?: Record<string, unknown>;
  tags?: readonly string[];
  args?: Partial<InferProps<TComponent>>;
  argTypes?: Record<string, unknown>;
}

interface StoryObj<TComponent> {
  name?: string;
  args?: Partial<InferProps<TComponent>>;
  parameters?: Record<string, unknown>;
}
// ---------------------------------------------------------------------------

/**
 * Sample image URL.
 *
 * Use a Clerk-hosted asset because in production every `src` we pass to
 * `<UserAvatar>` originates from `clerkUser.imageUrl`. A non-existent file is
 * fine for layout review — Radix's `<AvatarImage>` falls back to the
 * `<AvatarFallback>` initials on 404, which is itself a useful state to
 * eyeball when Storybook eventually renders these.
 */
const SAMPLE_IMAGE_URL =
  'https://images.clerk.dev/oauth_google/img_storybook_sample_alice.png';

const SAMPLE_USER: Pick<UserAvatarProps, 'name' | 'email'> = {
  name: 'Alice Doe',
  email: 'alice@example.com',
};

/**
 * Anonymous = nothing about the user is known.
 * Component falls back to `?` in `bg-muted` per `getInitials()` / `getFallbackBg()`.
 * This matches PRD-10 §6.8 row 13's intent — a visibly anonymous circle that is
 * deterministically rendered regardless of locale / browser / theme.
 */
const ANONYMOUS_USER: Pick<UserAvatarProps, 'name' | 'email'> = {
  name: null,
  email: null,
};

const SIZES = ['xs', 'sm', 'md', 'lg', 'xl'] as const satisfies readonly UserAvatarSize[];

const meta: Meta<typeof UserAvatar> = {
  title: 'Avatar/UserAvatar',
  component: UserAvatar,
  parameters: {
    docs: {
      description: {
        component:
          'Canonical user avatar. Byte-identical between `app/` and `admin/`. ' +
          'Renders the image when `src` is provided, otherwise a deterministic ' +
          'coloured circle with initials. See PRD-10 §6.1.',
      },
    },
    layout: 'centered',
  },
  argTypes: {
    size: { control: 'inline-radio', options: SIZES },
    role: {
      control: 'inline-radio',
      options: ['user', 'staff', 'admin', 'super_admin'],
    },
  },
  tags: ['autodocs'],
};

export default meta;

type AvatarStory = StoryObj<typeof UserAvatar>;

// ===========================================================================
// 5 sizes × with-image  (rows 1–5 of the 15-cell matrix)
// ===========================================================================

export const XsWithImage: AvatarStory = {
  name: 'xs · with image',
  args: { ...SAMPLE_USER, src: SAMPLE_IMAGE_URL, size: 'xs' },
};

export const SmWithImage: AvatarStory = {
  name: 'sm · with image',
  args: { ...SAMPLE_USER, src: SAMPLE_IMAGE_URL, size: 'sm' },
};

export const MdWithImage: AvatarStory = {
  name: 'md · with image',
  args: { ...SAMPLE_USER, src: SAMPLE_IMAGE_URL, size: 'md' },
};

export const LgWithImage: AvatarStory = {
  name: 'lg · with image',
  args: { ...SAMPLE_USER, src: SAMPLE_IMAGE_URL, size: 'lg' },
};

export const XlWithImage: AvatarStory = {
  name: 'xl · with image',
  args: { ...SAMPLE_USER, src: SAMPLE_IMAGE_URL, size: 'xl' },
};

// ===========================================================================
// 5 sizes × initials-only  (rows 6–10 of the 15-cell matrix)
// ===========================================================================

export const XsInitialsOnly: AvatarStory = {
  name: 'xs · initials only',
  args: { ...SAMPLE_USER, src: null, size: 'xs' },
};

export const SmInitialsOnly: AvatarStory = {
  name: 'sm · initials only',
  args: { ...SAMPLE_USER, src: null, size: 'sm' },
};

export const MdInitialsOnly: AvatarStory = {
  name: 'md · initials only',
  args: { ...SAMPLE_USER, src: null, size: 'md' },
};

export const LgInitialsOnly: AvatarStory = {
  name: 'lg · initials only',
  args: { ...SAMPLE_USER, src: null, size: 'lg' },
};

export const XlInitialsOnly: AvatarStory = {
  name: 'xl · initials only',
  args: { ...SAMPLE_USER, src: null, size: 'xl' },
};

// ===========================================================================
// 5 sizes × anonymous  (rows 11–15 of the 15-cell matrix)
// ===========================================================================

export const XsAnonymous: AvatarStory = {
  name: 'xs · anonymous',
  args: { ...ANONYMOUS_USER, src: null, size: 'xs' },
};

export const SmAnonymous: AvatarStory = {
  name: 'sm · anonymous',
  args: { ...ANONYMOUS_USER, src: null, size: 'sm' },
};

export const MdAnonymous: AvatarStory = {
  name: 'md · anonymous',
  args: { ...ANONYMOUS_USER, src: null, size: 'md' },
};

export const LgAnonymous: AvatarStory = {
  name: 'lg · anonymous',
  args: { ...ANONYMOUS_USER, src: null, size: 'lg' },
};

export const XlAnonymous: AvatarStory = {
  name: 'xl · anonymous',
  args: { ...ANONYMOUS_USER, src: null, size: 'xl' },
};

// ===========================================================================
// Supplementary — role-ring variants (NOT part of the 15-cell matrix).
// Documents the rest of the prop surface so reviewers can see all visual
// states at a glance once Storybook is wired up.
// ===========================================================================

export const StaffRoleRing: AvatarStory = {
  name: 'md · staff role ring',
  args: { ...SAMPLE_USER, src: SAMPLE_IMAGE_URL, size: 'md', role: 'staff' },
};

export const AdminRoleRing: AvatarStory = {
  name: 'md · admin role ring',
  args: { ...SAMPLE_USER, src: SAMPLE_IMAGE_URL, size: 'md', role: 'admin' },
};

export const SuperAdminRoleRing: AvatarStory = {
  name: 'md · super_admin role ring',
  args: { ...SAMPLE_USER, src: SAMPLE_IMAGE_URL, size: 'md', role: 'super_admin' },
};
