import { describe, it, expect } from 'vitest';
import { isEditableTarget } from '@/lib/is-editable-target';

describe('isEditableTarget', () => {
  it('returns false for null', () => {
    expect(isEditableTarget(null)).toBe(false);
  });
  it('returns true for an <input>', () => {
    const el = document.createElement('input');
    expect(isEditableTarget(el)).toBe(true);
  });
  it('returns true for a <textarea>', () => {
    const el = document.createElement('textarea');
    expect(isEditableTarget(el)).toBe(true);
  });
  it('returns true for a contenteditable element', () => {
    const el = document.createElement('div');
    el.setAttribute('contenteditable', 'true');
    Object.defineProperty(el, 'isContentEditable', { value: true });
    expect(isEditableTarget(el)).toBe(true);
  });
  it('returns false for a plain <button>', () => {
    const el = document.createElement('button');
    expect(isEditableTarget(el)).toBe(false);
  });
});
