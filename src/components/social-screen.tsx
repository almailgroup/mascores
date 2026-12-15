import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useFullScreenOverlay } from '@/lib/overlay-store';

export function SocialScreen({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  useFullScreenOverlay(open);
  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value) onClose(); }}>
      <DialogContent aria-describedby={undefined} className="inset-0 left-0 top-0 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 bg-background p-0 sm:max-w-none [&>button]:hidden">
        <header className="flex shrink-0 items-center gap-3 border-b border-border/80 bg-card/90 px-4 pb-3.5 pt-[max(1rem,var(--sa-top))] backdrop-blur-md">
          <Button size="icon" variant="ghost" aria-label="Back" onClick={onClose} className="h-9 w-9 rounded-full bg-muted/70 hover:bg-muted">
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
          </Button>
          <DialogTitle className="text-base font-bold tracking-tight sm:text-lg">{title}</DialogTitle>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[max(1.5rem,var(--sa-bottom))] pt-5">
          <div className="mx-auto w-full max-w-2xl">{children}</div>
        </div>
      </DialogContent>
    </Dialog>
  );
}