// FeedbackModal (T-108, Batch 03 Slot 1).
//
// Modal form for user-facing feedback submission. Triggered by the header
// "Report Issue" button. Captures type / title / description and submits to
// POST /api/feedback via useFeedbackMutation.
//
// Attachment upload is reserved for Batch 03 Slot 2 (R2 binding).

import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Checkbox } from '@/components/ui/checkbox';
import { useFeedbackMutation, type FeedbackType } from '@/hooks/useFeedback';

const TYPE_OPTIONS: { value: FeedbackType; label: string; description: string }[] = [
  { value: 'bug', label: 'Bug', description: "Something isn't working as expected" },
  { value: 'feature_request', label: 'Feature request', description: 'Suggest something new' },
  { value: 'support', label: 'Support', description: 'I need help' },
  { value: 'other', label: 'Other', description: 'General feedback' },
];

interface FeedbackModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function FeedbackModal({ open, onOpenChange }: FeedbackModalProps) {
  const location = useLocation();
  const [type, setType] = useState<FeedbackType>('bug');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [notify, setNotify] = useState(true);
  const [submittedTicket, setSubmittedTicket] = useState<{ id: string; title: string } | null>(null);

  const mutation = useFeedbackMutation();

  const reset = () => {
    setType('bug');
    setTitle('');
    setDescription('');
    setNotify(true);
    setSubmittedTicket(null);
    mutation.reset();
  };

  const handleClose = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      // Reset after the dialog closes so animation doesn't show empty form.
      setTimeout(reset, 200);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim() || mutation.isPending) return;
    try {
      const ticket = await mutation.mutateAsync({
        type,
        title: title.trim(),
        description: description.trim(),
        related_tool_slug: extractToolSlugFromPath(location.pathname),
        notify_user_on_update: notify,
      });
      setSubmittedTicket({ id: ticket.id, title: ticket.title });
      toast.success('Feedback submitted');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to submit feedback';
      toast.error(msg);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-lg">
        {submittedTicket ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-primary" />
                Thanks for the feedback
              </DialogTitle>
              <DialogDescription>
                We've created ticket{' '}
                <span className="font-mono text-foreground">FB-{submittedTicket.id.slice(0, 8)}</span> for
                "{submittedTicket.title}". Our team will review it soon.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button onClick={() => handleClose(false)}>Close</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={handleSubmit}>
            <DialogHeader>
              <DialogTitle>Report an issue</DialogTitle>
              <DialogDescription>
                Tell us what's happening. We'll capture the page you're on automatically.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              {mutation.isError && (
                <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                  <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  <span>{mutation.error?.message ?? 'Failed to submit. Please try again.'}</span>
                </div>
              )}

              <div className="space-y-2">
                <Label>Type</Label>
                <RadioGroup
                  value={type}
                  onValueChange={(v) => setType(v as FeedbackType)}
                  className="grid grid-cols-2 gap-2"
                  disabled={mutation.isPending}
                >
                  {TYPE_OPTIONS.map((opt) => (
                    <label
                      key={opt.value}
                      htmlFor={`feedback-type-${opt.value}`}
                      className="flex cursor-pointer items-start gap-2 rounded-md border border-input p-3 text-sm transition-colors hover:bg-accent has-[:checked]:border-primary has-[:checked]:bg-primary/5"
                    >
                      <RadioGroupItem value={opt.value} id={`feedback-type-${opt.value}`} className="mt-0.5" />
                      <div className="space-y-0.5">
                        <div className="font-medium">{opt.label}</div>
                        <div className="text-xs text-muted-foreground">{opt.description}</div>
                      </div>
                    </label>
                  ))}
                </RadioGroup>
              </div>

              <div className="space-y-2">
                <Label htmlFor="feedback-title">Title</Label>
                <Input
                  id="feedback-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Short summary"
                  required
                  maxLength={200}
                  disabled={mutation.isPending}
                  autoFocus
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="feedback-description">Description</Label>
                <Textarea
                  id="feedback-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What happened? What did you expect?"
                  rows={5}
                  required
                  maxLength={5000}
                  disabled={mutation.isPending}
                />
                <div className="text-right text-xs text-muted-foreground">{description.length} / 5000</div>
              </div>

              <label className="flex items-start gap-2 text-sm">
                <Checkbox
                  checked={notify}
                  onCheckedChange={(v) => setNotify(v === true)}
                  disabled={mutation.isPending}
                />
                <span className="text-muted-foreground">Email me when there's an update on this ticket</span>
              </label>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleClose(false)} disabled={mutation.isPending}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!title.trim() || !description.trim() || mutation.isPending}
              >
                {mutation.isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Submitting…
                  </>
                ) : (
                  'Submit'
                )}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

// Heuristic: /tools/:category/:slug → slug, otherwise undefined.
function extractToolSlugFromPath(pathname: string): string | undefined {
  const match = pathname.match(/^\/tools\/([^/]+)\/([^/?#]+)/);
  if (match && match[2]) return `${match[1]}/${match[2]}`;
  return undefined;
}
