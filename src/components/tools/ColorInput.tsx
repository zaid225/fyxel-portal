// Shared color input — pairs a hex/text Input with a native HTML5 color
// picker swatch. Used by every tool page that accepts a CSS color so
// the user can either type the value or open the system color picker.
//
// Behaviour
// ─────────────────────────────────────────────────────────────────────────
//   * If the current value normalises to 6-digit hex (`#abc` → `#aabbcc`),
//     render a real `<input type="color">` synced bi-directionally with
//     the text input. Picking a color in the OS dialog updates the text
//     value and vice-versa.
//   * If the value is in any other format (`rgb()`, `hsl()`, named
//     color, partial hex while the user is mid-type), fall back to a
//     plain colored swatch `<div>` so the picker UI doesn't desync.
//
// This keeps the text input as the source of truth — users can paste
// any CSS color string — while giving everyone who wants to *click* a
// real picker that opens the system color palette.

import { Input } from '@/components/ui/input';

const HEX6 = /^#[0-9a-fA-F]{6}$/;
const HEX3 = /^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/;

/** Normalise to 6-digit lowercase hex when possible, else null. */
function toHex6(v: string): string | null {
  if (HEX6.test(v)) return v.toLowerCase();
  const m = HEX3.exec(v);
  if (m) return `#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}`.toLowerCase();
  return null;
}

export interface ColorInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  'data-testid'?: string;
  /** ARIA label for the native color picker. Defaults to "Pick color". */
  pickerLabel?: string;
}

export function ColorInput({
  id,
  value,
  onChange,
  placeholder,
  'data-testid': testId,
  pickerLabel = 'Pick color',
}: ColorInputProps) {
  const hex6 = toHex6(value);
  return (
    <div className="flex items-center gap-2">
      <Input
        id={id}
        data-testid={testId}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="font-mono"
      />
      {hex6 ? (
        <input
          type="color"
          value={hex6}
          onChange={(e) => onChange(e.target.value)}
          aria-label={pickerLabel}
          data-testid={testId ? `${testId}-picker` : undefined}
          className="h-9 w-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-0 [&::-webkit-color-swatch-wrapper]:p-0.5 [&::-webkit-color-swatch]:rounded-sm [&::-webkit-color-swatch]:border-0"
        />
      ) : (
        <div
          className="h-9 w-9 shrink-0 rounded-md border"
          style={{ backgroundColor: value }}
          aria-hidden="true"
        />
      )}
    </div>
  );
}
