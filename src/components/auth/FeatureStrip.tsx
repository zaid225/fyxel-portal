// Three-up feature strip rendered below the login / signup card.
// Generic enough to not commit to specific tool categories — replaced
// with real tools once Batch 02 lands.

import { FileText, Wand2, Sparkles } from 'lucide-react';

const ITEMS = [
  { Icon: FileText, label: 'Convert files' },
  { Icon: Wand2, label: 'Format & transform' },
  { Icon: Sparkles, label: 'Free to start' },
];

export function FeatureStrip() {
  return (
    <div className="grid grid-cols-3 gap-3 text-center pt-2">
      {ITEMS.map(({ Icon, label }) => (
        <div key={label} className="space-y-2">
          <div className="w-10 h-10 mx-auto bg-primary/10 rounded-lg flex items-center justify-center shadow-sm">
            <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
          </div>
          <p className="text-xs text-muted-foreground font-medium">{label}</p>
        </div>
      ))}
    </div>
  );
}
