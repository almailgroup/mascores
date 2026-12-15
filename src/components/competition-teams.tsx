import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, MapPin, Search, Trophy } from "lucide-react";
import { TeamCrest } from "@/components/team-crest";
import { EmptyState } from "@/components/app-shell";
import type { StandingRow, Team } from "@/lib/db";
import { useNum, useTx } from "@/lib/auto-translate";

export function CompetitionTeams({ teams, standings, titles, hidePositions = false, hideTitles = false }: { teams: Team[]; standings: (StandingRow & { team: Team | null })[]; titles: { team_id: string; titles: number }[]; hidePositions?: boolean; hideTitles?: boolean }) {
  const [search, setSearch] = useState("");
  const tx = useTx();
  const num = useNum();
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teams.filter((team) => !q || `${team.name} ${team.country ?? ""}`.toLowerCase().includes(q));
  }, [teams, search]);
  if (!teams.length) return <EmptyState title={tx("No teams yet")} />;
  const bestRank = new Map<string, number>();
  standings.forEach((row) => { if (row.team_id && !bestRank.has(row.team_id)) bestRank.set(row.team_id, row.sort_order ?? 0); });
  return <section className="space-y-4">
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-lg font-black tracking-tight">{tx("Teams")}</h2>
      <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-bold tabular-nums text-muted-foreground">{num(teams.length)}</span>
    </div>
    <label className="flex items-center gap-2 rounded-2xl border border-border bg-card px-3 shadow-xs focus-within:border-primary/50">
      <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
      <input value={search} onChange={(event) => setSearch(event.target.value)} autoCorrect="off" autoCapitalize="none" spellCheck={false} placeholder={tx("Find a team")} aria-label={tx("Find a team")} className="h-11 min-w-0 flex-1 bg-transparent text-base outline-hidden placeholder:text-muted-foreground" />
    </label>
    {filtered.length === 0 ? <EmptyState title={tx("No teams match your search")} /> : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {filtered.map((team) => {
        const table = standings.find((row) => row.team_id === team.id);
        const honours = titles.find((row) => row.team_id === team.id)?.titles ?? 0;
        const rank = bestRank.get(team.id);
        return <Link key={team.id} to="/teams/$id" params={{ id: team.id }} className="group relative overflow-hidden rounded-3xl border border-border/80 bg-card p-4 shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-primary/45 hover:shadow-lg">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary/80 via-primary/25 to-transparent" />
          <div className="flex items-start gap-4"><span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl border border-border/70 bg-muted/35 p-2 transition group-hover:scale-105"><TeamCrest name={team.name} logo={team.logo_url} className="h-12 w-12" /></span><div className="min-w-0 flex-1 pt-0.5"><h3 className="break-words text-base font-black leading-tight tracking-tight">{tx(team.name)}</h3><p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground"><MapPin className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{tx(team.country) || tx("Kuwait")}</span></p></div><ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:-translate-y-0.5 group-hover:text-primary rtl:rotate-[-90deg]" /></div>
          {!(hidePositions && hideTitles) && <div className={`mt-4 grid gap-2 border-t border-border/70 pt-3 text-center ${hidePositions ? "grid-cols-1" : hideTitles ? "grid-cols-2" : "grid-cols-3"}`}>
            {!hidePositions && <div><p className="text-[0.6rem] font-bold uppercase tracking-wider text-muted-foreground">{tx("Position")}</p><p className="mt-1 text-sm font-black tabular-nums">{rank ? num(rank) : tx("Not ranked")}</p></div>}
            {!hidePositions && <div><p className="text-[0.6rem] font-bold uppercase tracking-wider text-muted-foreground">{tx("Points")}</p><p className="mt-1 text-sm font-black tabular-nums">{table ? num(table.points ?? 0) : tx("Not available")}</p></div>}
            {!hideTitles && <div><p className="text-[0.6rem] font-bold uppercase tracking-wider text-muted-foreground">{tx("Titles")}</p><p className="mt-1 inline-flex items-center gap-1 text-sm font-black tabular-nums"><Trophy className="h-3.5 w-3.5 text-primary" />{num(honours)}</p></div>}
          </div>}
        </Link>;
      })}
    </div>}
  </section>;
}
