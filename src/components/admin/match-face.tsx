import type { Match, Team } from "@/lib/db";
import { TeamCrest } from "@/components/team-crest";

type Side = Pick<Team, "name" | "logo_url"> | null | undefined;
const SHORT: Record<string, string> = { scheduled: "-", live: "LIVE", ht: "HT", ft: "FT", aet: "AET", pen: "PEN", postponed: "PP", cancelled: "CAN", awarded: "AWD", interrupted: "INT", etwait: "ET" };
const DONE = new Set(["ft", "aet", "pen", "awarded", "cancelled", "postponed"]);

/**
 * One fixture the way the owner's reference shows it: time and state on the left,
 * a thin divider, the two clubs stacked with their badges, scores on the right.
 * Names shrink and cut off inside their column, so a row can never widen the page.
 */
export function MatchFace({ match, home, away, missing = false, day }: { match: Match; home: Side; away: Side; missing?: boolean; day?: string | undefined }) {
  const live = match.status === "live" || match.status === "ht";
  const done = DONE.has(match.status);
  const time = match.kickoff_at ? new Date(match.kickoff_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "--:--";
  const state = missing ? "!" : (SHORT[match.status] ?? match.status.slice(0, 3).toUpperCase());
  const pens = match.home_pen != null && match.away_pen != null;
  return (
    <div className="grid min-w-0 grid-cols-[3.5rem_1px_minmax(0,1fr)_auto] items-center gap-x-3">
      <div dir="ltr" className="text-center text-[0.8rem] leading-5 tabular-nums text-muted-foreground">
        {day && <div className="truncate text-[0.65rem] leading-4">{day}</div>}
        <div>{time}</div>
        <div className={missing || live ? "font-bold text-destructive" : ""}>{state}</div>
      </div>
      <span className="h-full min-h-10 bg-border" />
      <div className={`min-w-0 space-y-1 ${done ? "text-muted-foreground" : ""}`}>
        {[home, away].map((team, index) => (
          <div key={index} className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-2.5">
            <TeamCrest name={team?.name ?? "TBD"} logo={team?.logo_url ?? null} className="h-5 w-5 shrink-0" />
            <span className="truncate text-[0.95rem] leading-6">{team?.name ?? "TBD"}</span>
          </div>
        ))}
      </div>
      <div dir="ltr" className={`min-w-4 space-y-1 text-end text-[0.95rem] leading-6 tabular-nums ${done ? "text-muted-foreground" : "font-semibold"}`}>
        <div>{match.home_score ?? ""}{pens ? <span className="ms-1 text-[0.7rem]">({match.home_pen})</span> : null}</div>
        <div>{match.away_score ?? ""}{pens ? <span className="ms-1 text-[0.7rem]">({match.away_pen})</span> : null}</div>
      </div>
    </div>
  );
}
