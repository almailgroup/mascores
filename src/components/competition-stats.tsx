import { EventIcon } from "@/components/event-icon";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, LoadingSkeleton } from "@/components/app-shell";
import { TeamCrest } from "@/components/team-crest";
import { PlayerAvatar } from "@/components/player-avatar";
import { fetchCompetitionStats, type PlayerStat, type TeamStat } from "@/lib/comp-stats";
import { ratingClass } from "@/lib/db";
import { qualifiesForRatingList } from "@/lib/stats-eligibility";
import { useNum, useTx } from "@/lib/auto-translate";
import { ShareCardButton } from "@/components/share-image";
import { drawLeaderboardCard } from "@/lib/share-cards";
import { TemporaryPlayerDialog, type TemporaryPlayerInfo } from "@/components/temporary-player-dialog";

type Mode = "players" | "teams";

/** Season-scoped statistics for a competition: player leaderboards and team averages. */
export function CompetitionStats({ competitionId, season }: { competitionId: string; season: string | null }) {
  const tx = useTx();
  const [mode, setMode] = useState<Mode>("players");
  const q = useQuery({
    queryKey: ["comp-stats", competitionId, season],
    queryFn: () => fetchCompetitionStats(competitionId, season),
  });

  return (
    <div>
      <div className="mb-4 inline-flex gap-1 rounded-full border border-border bg-card p-1 text-xs">
        {(["players", "teams"] as const).map((item) => (
          <button key={item} onClick={() => setMode(item)}
            className={`rounded-full px-4 py-1.5 font-semibold capitalize ${mode === item ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
            {tx(item === "players" ? "Players" : "Teams")}
          </button>
        ))}
      </div>

      {q.isLoading ? <LoadingSkeleton /> : !q.data || q.data.matches === 0 ? (
        <EmptyState title={tx("No statistics yet")} />
      ) : mode === "players" ? <PlayerStats rows={q.data.players} rounds={q.data.rounds_played} /> : <TeamStats rows={q.data.teams} />}
    </div>
  );
}

function Card({ title, children, rows, valueOf }: { title: string; children: React.ReactNode; rows?: PlayerStat[]; valueOf?: (p: PlayerStat) => string }) {
  const tx = useTx();
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2">
        <h3 className="py-1 text-sm font-bold">{tx(title)}</h3>
        {rows && valueOf && rows.length > 0 && (
          <ShareCardButton title={tx(title)} label={tx("Share")}
            render={() => drawLeaderboardCard({ title: tx(title), rows: rows.map((p) => ({ name: tx(p.name), sub: p.team_name ? tx(p.team_name) : null, image: p.photo_url, value: valueOf(p) })) })} />
        )}
      </div>
      <div className="divide-y divide-border">{children}</div>
    </section>
  );
}

function PlayerRow({ p, value, rank, onTemp }: { p: PlayerStat; value: React.ReactNode; rank: number; onTemp: (info: TemporaryPlayerInfo) => void }) {
  const tx = useTx();
  const num = useNum();
  const body = (
    <>
      <span className="w-4 shrink-0 text-xs font-bold tabular-nums text-muted-foreground">{num(rank)}</span>
      <PlayerAvatar src={p.photo_url} name={p.name} temporary={p.is_temporary} />
      <span className="min-w-0 flex-1 text-start">
        <span className="block truncate text-sm font-semibold">{tx(p.name)}</span>
        <span className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
          {p.team_logo && <img src={p.team_logo} alt="" className="h-3.5 w-3.5 object-contain" />}
          {tx(p.team_name) || "—"} · {num(p.appearances)} {tx("matches")}
        </span>
      </span>
      <span className="shrink-0">{value}</span>
    </>
  );
  return p.is_temporary ? (
    <button type="button" onClick={() => onTemp({ name: p.name, photo_url: p.photo_url })} className="flex w-full items-center gap-3 px-4 py-2.5 hover:bg-accent/50">
      {body}
    </button>
  ) : (
    <Link to="/players/$id" params={{ id: p.player_id }} className="flex items-center gap-3 px-4 py-2.5 hover:bg-accent/50">
      {body}
    </Link>
  );
}

function PlayerStats({ rows, rounds }: { rows: PlayerStat[]; rounds: number }) {
  const num = useNum();
  const [tempPlayer, setTempPlayer] = useState<TemporaryPlayerInfo | null>(null);
  const rated = rows.filter((p) => p.avg_rating != null && qualifiesForRatingList(p.appearances, rounds)).sort((a, b) => (b.avg_rating ?? 0) - (a.avg_rating ?? 0)).slice(0, 10);
  const scorers = rows.filter((p) => p.goals > 0).sort((a, b) => b.goals - a.goals).slice(0, 10);
  const assisters = rows.filter((p) => p.assists > 0).sort((a, b) => b.assists - a.assists).slice(0, 10);
  const booked = rows.filter((p) => p.yellow + p.red > 0).sort((a, b) => b.red - a.red || b.yellow - a.yellow).slice(0, 10);

  return (
    <><TemporaryPlayerDialog player={tempPlayer} onClose={() => setTempPlayer(null)} /><div className="grid gap-4 lg:grid-cols-2">
      <Card title="Average match rating" rows={rated} valueOf={(p) => (p.avg_rating ?? 0).toFixed(2)}>
        {rated.map((p, i) => (
          <PlayerRow key={p.player_id} p={p} rank={i + 1} onTemp={setTempPlayer}
            value={<span className={`rounded-md px-2 py-1 text-xs font-bold tabular-nums ${ratingClass(p.avg_rating ?? 0)}`}>{num((p.avg_rating ?? 0).toFixed(2))}</span>} />
        ))}
      </Card>
      <Card title="Goals scored" rows={scorers} valueOf={(p) => String(p.goals)}>
        {scorers.map((p, i) => <PlayerRow key={p.player_id} p={p} rank={i + 1} onTemp={setTempPlayer} value={<span className="text-sm font-bold tabular-nums">{num(p.goals)}</span>} />)}
      </Card>
      <Card title="Assists" rows={assisters} valueOf={(p) => String(p.assists)}>
        {assisters.map((p, i) => <PlayerRow key={p.player_id} p={p} rank={i + 1} onTemp={setTempPlayer} value={<span className="text-sm font-bold tabular-nums">{num(p.assists)}</span>} />)}
      </Card>
      <Card title="Cards" rows={booked} valueOf={(p) => `${p.yellow}Y ${p.red}R`}>
        {booked.map((p, i) => (
          <PlayerRow key={p.player_id} p={p} rank={i + 1} onTemp={setTempPlayer}
            value={<span className="flex items-center justify-end gap-1 text-xs font-semibold tabular-nums">{p.yellow > 0 && <><EventIcon type="yellow" className="h-4 w-4" />{num(p.yellow)}</>}{p.red > 0 && <><EventIcon type="red" className="h-4 w-4" />{num(p.red)}</>}</span>} />
        ))}
      </Card>
    </div></>
  );
}

function TeamStats({ rows }: { rows: TeamStat[] }) {
  const tx = useTx();
  const num = useNum();
  const sorted = [...rows].sort((a, b) => (b.avg_rating ?? 0) - (a.avg_rating ?? 0) || b.goals_for - a.goals_for);
  const stat = (label: string, value: React.ReactNode) => (
    <div className="rounded-xl bg-muted/50 px-2 py-2 text-center">
      <div className="text-sm font-bold tabular-nums">{value}</div>
      <div className="mt-0.5 truncate text-[0.6rem] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
    </div>
  );
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {sorted.map((t, index) => (
        <section key={t.team_id} className="rounded-2xl border border-border bg-card p-3.5">
          <Link to="/teams/$id" params={{ id: t.team_id }} className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-3 hover:text-primary">
            <span className="w-5 text-center text-xs font-bold tabular-nums text-muted-foreground">{num(index + 1)}</span>
            <TeamCrest name={t.name} logo={t.logo_url} className="h-9 w-9 shrink-0" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold">{tx(t.name)}</span>
              <span className="block text-[0.7rem] text-muted-foreground">{num(t.played)} {tx("played")}</span>
            </span>
            {t.avg_rating != null && <span className={`rounded-lg px-2 py-1 text-xs font-bold tabular-nums ${ratingClass(t.avg_rating)}`}>{num(t.avg_rating.toFixed(2))}</span>}
          </Link>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {stat(tx("Goals"), num(t.goals_for))}
            {stat(tx("Per match"), num(t.goals_per_match.toFixed(2)))}
            {stat(tx("Conceded"), num(t.goals_against))}
            {stat(tx("Possession"), t.avg_possession == null ? "—" : `${num(Math.round(t.avg_possession))}%`)}
            {stat(tx("Shots"), t.avg_shots == null ? "—" : num(t.avg_shots.toFixed(1)))}
            {stat(tx("Cards"), <span className="flex items-center justify-center gap-1"><EventIcon type="yellow" className="h-3.5 w-3.5" />{num(t.yellow)}<EventIcon type="red" className="h-3.5 w-3.5" />{num(t.red)}</span>)}
          </div>
        </section>
      ))}
    </div>
  );
}
