import { TeamCrest } from "@/components/team-crest";
import { useNum, useTx } from "@/lib/auto-translate";

type Side = { id: string | null | undefined; name: string | null | undefined; logo: string | null | undefined };
export type ShootoutKick = { id: string; scored: boolean; side: "home" | "away"; name: string | null; onOpen?: (() => void) | undefined };

/**
 * The penalty shootout as one compact card: for each team a row of scored/missed
 * dots with the shootout score, and the takers underneath in the order they kicked.
 */
export function PenaltyShootout({ kicks, home, away }: { kicks: ShootoutKick[]; home: Side; away: Side }) {
  const tx = useTx();
  const num = useNum();
  const row = (side: "home" | "away", team: Side) => {
    const own = kicks.filter((kick) => kick.side === side);
    const named = own.filter((kick) => kick.name);
    return (
      <div>
        <div className="flex items-center gap-3 rounded-full bg-muted/60 py-1 pe-4 ps-1">
          <TeamCrest name={team.name ?? ""} logo={team.logo ?? null} className="h-7 w-7 shrink-0" rounded="rounded-full" />
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2" aria-label={tx(team.name) ?? ""}>
            {own.map((kick) => (
              <span key={kick.id} aria-label={tx(kick.scored ? "Scored" : "Missed")}
                className={`size-2.5 shrink-0 rounded-full ${kick.scored ? "bg-success" : "bg-destructive"}`} />
            ))}
          </span>
          <span className="shrink-0 text-base font-black tabular-nums">{num(own.filter((kick) => kick.scored).length)}</span>
        </div>
        {named.length > 0 && (
          <p className="mt-1.5 ps-11 pe-3 text-xs font-medium leading-relaxed">
            {named.map((kick, index) => {
              const tone = kick.scored ? "text-success" : "text-destructive";
              return (
                <span key={kick.id}>
                  {kick.onOpen
                    ? <button type="button" onClick={kick.onOpen} className={tone}>{kick.name}</button>
                    : <span className={tone}>{kick.name}</span>}
                  {index < named.length - 1 && <span className="text-muted-foreground">, </span>}
                </span>
              );
            })}
          </p>
        )}
      </div>
    );
  };
  return (
    <li className="shootout-block px-3 py-3">
      <div className="space-y-3 rounded-2xl border border-border bg-card p-3">
        <h3 className="text-center text-sm font-bold">{tx("Penalty shootout")}</h3>
        {row("home", home)}
        {row("away", away)}
      </div>
    </li>
  );
}
