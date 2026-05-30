// Organization slug derivation (AUTH-INIT-06).
//
// The /api/users/initialize endpoint accepts an optional `organizationSlug`
// constrained by `/^[a-z0-9-]+$/` (max 100 chars — see
// nexvert-backend/src/routes/users/initialize.ts §40-§54). When the user
// supplies a free-form `organizationName` at /register we derive the slug
// here in the FE so the worker can store it directly without a second
// canonicalization pass.
//
// Trailing-hyphen guard: the 50-char `substring(0, 50)` can land mid-word
// and leave a dangling hyphen (e.g. "Acme Industries Of California" →
// "acme-industries-of-cali-"). The second `.replace(/-+$/, '')` strips it
// so we never violate the worker's regex with a trailing dash.

export function generateOrganizationSlug(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 50)
    .replace(/-+$/, '');
}
