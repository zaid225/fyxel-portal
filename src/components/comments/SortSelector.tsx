// SortSelector — sort dropdown for the comments list (T-235).
//
// Three modes per backend `ListCommentsQuerySchema.sort`:
//   - top: by like_count DESC, then created_at DESC
//   - new: by created_at DESC
//   - old: by created_at ASC

import { useTranslation } from 'react-i18next';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { CommentsSort } from '@/hooks/useComments';

interface SortSelectorProps {
  value: CommentsSort;
  onChange: (next: CommentsSort) => void;
  /** testid prefix so multiple selectors on the same page don't collide. */
  testIdPrefix?: string;
}

const SORT_OPTIONS: { value: CommentsSort; labelKey: string; defaultLabel: string }[] = [
  { value: 'top', labelKey: 'sort.top', defaultLabel: 'Top' },
  { value: 'new', labelKey: 'sort.new', defaultLabel: 'Newest' },
  { value: 'old', labelKey: 'sort.old', defaultLabel: 'Oldest' },
];

export function SortSelector({ value, onChange, testIdPrefix = 'comments-sort' }: SortSelectorProps) {
  const { t } = useTranslation('comments');
  return (
    <Select value={value} onValueChange={(v) => onChange(v as CommentsSort)}>
      <SelectTrigger
        className="h-8 w-32"
        data-testid={`${testIdPrefix}-trigger`}
        aria-label={t('sort.aria_label', { defaultValue: 'Sort comments' })}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {SORT_OPTIONS.map((opt) => (
          <SelectItem key={opt.value} value={opt.value} data-testid={`${testIdPrefix}-option-${opt.value}`}>
            {t(opt.labelKey, { defaultValue: opt.defaultLabel })}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
