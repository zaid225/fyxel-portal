// FeedbackButton (T-108, Batch 03 Slot 1).
//
// Header trigger for the feedback widget. Opens FeedbackModal on click.
// Hidden on small screens to keep the header tidy — users can find the same
// entry point in the profile menu (added in Slot 3 once Settings page exists).

import { useState } from 'react';
import { MessageSquareWarning } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { FeedbackModal } from './FeedbackModal';

export function FeedbackButton() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <TooltipProvider delayDuration={400}>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setOpen(true)}
              aria-label="Report an issue"
              className="hidden md:inline-flex"
            >
              <MessageSquareWarning className="h-5 w-5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Report an issue</TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <FeedbackModal open={open} onOpenChange={setOpen} />
    </>
  );
}
