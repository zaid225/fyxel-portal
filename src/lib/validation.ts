// Password validation rules for Nexvert auth.
//
// Used by:
//   - lib/schemas/auth.ts — zod refinements
//   - components/ui/password-strength.tsx — live UI indicator

export interface PasswordRequirements {
  minLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
  hasNumber: boolean;
  hasSpecial: boolean;
}

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'too-short' | 'weak' | 'fair' | 'good' | 'strong';
  requirements: PasswordRequirements;
  meetsMinimum: boolean;
}

export const PASSWORD_MIN_LENGTH = 8;

export function evaluatePassword(password: string): PasswordStrengthResult {
  const requirements: PasswordRequirements = {
    minLength: password.length >= PASSWORD_MIN_LENGTH,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasNumber: /[0-9]/.test(password),
    hasSpecial: /[^A-Za-z0-9]/.test(password),
  };

  const passing = Object.values(requirements).filter(Boolean).length;

  let score: 0 | 1 | 2 | 3 | 4;
  let label: PasswordStrengthResult['label'];

  if (!requirements.minLength) {
    score = 0;
    label = 'too-short';
  } else if (passing <= 2) {
    score = 1;
    label = 'weak';
  } else if (passing === 3) {
    score = 2;
    label = 'fair';
  } else if (passing === 4) {
    score = 3;
    label = 'good';
  } else {
    score = 4;
    label = 'strong';
  }

  return {
    score,
    label,
    requirements,
    meetsMinimum: requirements.minLength && passing >= 3,
  };
}
