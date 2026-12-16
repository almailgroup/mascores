import { Check, X } from "lucide-react";
import { TeamCrest } from "@/components/team-crest";
import { useNum, useTx } from "@/lib/auto-translate";

type Side = { id: string | null | undefined; name: string | null | undefined; logo: string | null | undefined };
export type ShootoutKick = { id: string; scored: boolean; side: "home" | "away"; name: string | null; onOpen?: (() => void) | undefined };

/**
 * The penalty shootout as its own scoreboard, apart from open play: the shootout
 * score, one row of scored/missed marks per team, then every kick in the order taken
 * with the running score beside it.
 */
export function PenaltyShootout({ kicks, home, away }: { kicks: ShootoutKick[]; home: Side; away: Side }) {
  const tx = useTx();
  const num = useNum();
  const tally = (side: "home" | "away", upTo = kicks.length) => kicks.slice(0, upTo).filter((k) => k.side === side && k.scored).length;
  const homeGoals = tally("home");
  const awayGoals = tally("away");
  const mark = (kick: ShootoutKick, size = "size-6") => (
    <span key={kick.id} aria-label={tx(kick.scored ? "Scored" : "Missed")}
      className={`grid ${size} shrink-0 place-items-center rounded-full ${kick.scored ? "bg-primary text-primary-foreground" : "bg-destructive text-destructive-foreground"}`}>
      {kick.scored ? <Check className="size-3.5" strokeWidth={3.5} /> : <X className="size-3.5" strokeWidth={3.5} />}
    </span>
  );
  const row = (side: "home" | "away", team: Side, goals: number) => (
    <div className="flex min-w-0 items-center gap-2.5">
      <TeamCrest name={team.name ?? ""} logo={team.logo ?? null} className="h-7 w-7 shrink-0" />
      <span className="min-w-0 flex-1 truncate text-xs font-bold">{tx(team.name) ?? ""}</span>
      <span className="flex shrink-0 flex-wrap justify-end gap-1">{kicks.filter((k) => k.side === side).map((k) => mark(k))}</span>
      <span className="w-6 shrink-0 text-end text-lg font-black tabular-nums">{num(goals)}</span>
    </div>
  );
  let homeTaken = 0;
  let awayTaken = 0;
  return (
    <li className="shootout-block border-y-2 border-primary/30 bg-linear-to-b from-primary/10 to-transparent">
      <div className="flex items-center justify-between gap-3 px-4 pt-3">
        <span className="text-[0.65rem] font-black uppercase tracking-widest text-primary">{tx("Penalty shootout")}</span>
        <span className="rounded-full bg-primary px-3 py-0.5 text-sm font-black tabular-nums text-primary-foreground" dir="ltr">{num(homeGoals)} – {num(awayGoals)}</span>
      </div>
      <div className="mx-3 mt-2.5 space-y-2 rounded-2xl border border-border bg-card/80 p-3">
        {row("home", home, homeGoals)}
        <div className="h-px bg-border" />
        {row("away", away, awayGoals)}
      </div>
      <ol className="mt-2 px-3 pb-3">
        {kicks.map((kick, index) => {
          const order = kick.side === "home" ? ++homeTaken : ++awayTaken;
          const body = (
            <>
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-[0.65rem] font-black tabular-nums text-muted-foreground">{num(order)}</span>
              {mark(kick, "size-5")}
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{kick.name ?? tx(kick.scored ? "Penalty scored" : "Penalty missed")}</span>
              <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[0.7rem] font-bold tabular-nums text-muted-foreground" dir="ltr">{num(tally("home", index + 1))}–{num(tally("away", index + 1))}</span>
            </>
          );
          const cls = `flex w-full min-w-0 items-center gap-2 rounded-xl px-1.5 py-1.5 text-start ${kick.side === "away" ? "flex-row-reverse text-end" : ""}`;
          return (
            <li key={kick.id}>
              {kick.onOpen ? <button type="button" onClick={kick.onOpen} className={`${cls} active:bg-muted/60`}>{body}</button> : <div className={cls}>{body}</div>}
            </li>
          );
        })}
      </ol>
    </li>
  );
}
