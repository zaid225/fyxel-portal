// Amazon-style scope dropdown that sits on the left edge of the search input.
// 'all' searches everything; choosing a category restricts search + results.
// Built on the existing shadcn Select (Radix) primitive.

import { useTranslation } from 'react-i18next';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { CategoryOption } from '@/hooks/useGlobalSearch';
import type { SearchScope } from './types';

interface CategoryScopeSelectProps {
  scope: SearchScope;
  options: CategoryOption[];
  onChange: (scope: SearchScope) => void;
  className?: string;
}

export function CategoryScopeSelect({ scope, options, onChange, className }: CategoryScopeSelectProps) {
  const { t } = useTranslation(['nav']);
  return (
    <Select value={scope} onValueChange={(v) => onChange(v as SearchScope)}>
      <SelectTrigger
        aria-label={t('nav:search.scope_label', { defaultValue: 'Search scope' })}
        className={className}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{t('nav:search.scope_all', { defaultValue: 'All categories' })}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.id} value={o.id}>
            {o.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
