// Live password-strength indicator.
//
// Renders a 4-segment bar with a label and (optionally) a requirements
// checklist. Pure presentation — evaluation logic lives in lib/validation.

import { Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { evaluatePassword, type PasswordStrengthResult } from '@/lib/validation';

interface PasswordStrengthProps {
  password: string;
  showRequirements?: boolean;
  className?: string;
}

const BAR_COLORS: Record<PasswordStrengthResult['label'], string> = {
  'too-short': 'bg-muted',
  weak: 'bg-destructive',
  fair: 'bg-orange-500',
  good: 'bg-yellow-500',
  strong: 'bg-emerald-500',
};

const LABEL_TEXT: Record<PasswordStrengthResult['label'], string> = {
  'too-short': 'Too short',
  weak: 'Weak',
  fair: 'Fair',
  good: 'Good',
  strong: 'Strong',
};

const REQUIREMENT_LABELS: Array<{ key: keyof PasswordStrengthResult['requirements']; label: string }> = [
  { key: 'minLength', label: 'At least 8 characters' },
  { key: 'hasUppercase', label: 'One uppercase letter' },
  { key: 'hasLowercase', label: 'One lowercase letter' },
  { key: 'hasNumber', label: 'One number' },
  { key: 'hasSpecial', label: 'One symbol (recommended)' },
];

export function PasswordStrength({ password, showRequirements = false, className }: PasswordStrengthProps) {
  if (!password) return null;

  const result = evaluatePassword(password);
  const filled = result.score;

  return (
    <div className={cn('space-y-2', className)}>
      <div className="flex items-center gap-2">
        <div className="flex flex-1 gap-1" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className={cn('h-1.5 flex-1 rounded-full transition-colors', i < filled ? BAR_COLORS[result.label] : 'bg-muted')}
            />
          ))}
        </div>
        <span
          className={cn('text-xs font-medium tabular-nums w-14 text-right', {
            'text-muted-foreground': result.label === 'too-short',
            'text-destructive': result.label === 'weak',
            'text-orange-500': result.label === 'fair',
            'text-yellow-500': result.label === 'good',
            'text-emerald-500': result.label === 'strong',
          })}
        >
          {LABEL_TEXT[result.label]}
        </span>
      </div>

      {showRequirements && (
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 text-xs">
          {REQUIREMENT_LABELS.map(({ key, label }) => {
            const met = result.requirements[key];
            return (
              <li key={key} className="flex items-center gap-1.5">
                {met ? (
                  <Check className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                ) : (
                  <X className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                )}
                <span className={met ? 'text-foreground' : 'text-muted-foreground'}>{label}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
