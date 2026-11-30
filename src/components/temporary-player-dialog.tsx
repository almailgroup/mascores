import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { PlayerAvatar } from "@/components/player-avatar";
import { useNum, useTx } from "@/lib/auto-translate";

export type TemporaryPlayerInfo = {
  name: string;
  photo_url?: string | null;
  shirt_number?: number | null;
  position?: string | null;
};

export function TemporaryPlayerDialog({
  player,
  onClose,
}: {
  player: TemporaryPlayerInfo | null;
  onClose: () => void;
}) {
  const tx = useTx();
  const num = useNum();
  return (
    <Dialog open={!!player} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-sm rounded-2xl p-6 text-center">
        <DialogHeader className="items-center space-y-3 text-center">
          {player && (
            <PlayerAvatar
              src={player.photo_url}
              name={player.name}
              size="md"
              temporary
              className="h-16 w-16"
            />
          )}
          <div className="space-y-1">
            <span className="inline-block rounded-full border border-dashed border-warning bg-warning/15 px-2.5 py-0.5 text-[0.7rem] font-bold text-warning-foreground dark:text-warning">
              {tx("Temporary player")}
            </span>
            <DialogTitle className="text-lg font-bold">{player ? tx(player.name) : ""}</DialogTitle>
            {player && (player.shirt_number != null || player.position) && (
              <p className="text-xs font-medium text-muted-foreground">
                {[player.shirt_number != null ? `#${num(player.shirt_number)}` : null, player.position ? tx(player.position) : null].filter(Boolean).join(" · ")}
              </p>
            )}
          </div>
          <DialogDescription className="text-sm text-muted-foreground">
            {tx("This player is listed as a temporary match player and does not have a full profile page.")}
          </DialogDescription>
        </DialogHeader>
        <Button onClick={onClose} className="mt-2 w-full rounded-xl">
          {tx("Close")}
        </Button>
      </DialogContent>
    </Dialog>
  );
}