import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { supabase, formatRating, ratingClass } from "@/lib/db";
import { useNum, useTx } from "@/lib/auto-translate";
import { useI18n } from "@/lib/i18n";
import { drawRoundTeamCard } from "@/lib/share-cards";
import { ShareCardButton } from "@/components/share-image";
import { PlayerAvatar } from "@/components/player-avatar";
import { TeamCrest } from "@/components/team-crest";
import { SeasonMenu } from "@/components/season-menu";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";
import { TemporaryPlayerDialog, type TemporaryPlayerInfo } from "@/components/temporary-player-dialog";

type RoundPlayer = { id: string; name: string; photo_url: string | null; rating: number; position: string; team_id: string; team_name: string; team_logo: string | null };
type RoundTeam = { key: string; round_number: number | null; round_label: string | null; available_at: string | null; ready: boolean; formation: string | null; players: RoundPlayer[] };

export function CompetitionRoundTeam({ competitionId, season, competition }: { competitionId: string; season: string | null; competition?: { name: string; name_ar: string | null } | null }) {
  const tx = useTx();
  const num = useNum();
  const { lang } = useI18n();
  const compName = competition ? (lang === "ar" && competition.name_ar ? competition.name_ar : competition.name) : "";
  const [selected, setSelected] = useState("");
  const [tempPlayer, setTempPlayer] = useState<TemporaryPlayerInfo | null>(null);
  const rounds = useQuery({
    queryKey: ["competition-round-team", competitionId, season],
    queryFn: async () => {
      let pending = supabase.from("matches").select("id", { count: "exact", head: true }).eq("competition_id", competitionId).not("status", "in", "(ft,aet,pen,awarded,cancelled)");
      if (season) pending = pending.eq("season", season);
      const [{ data, error }, whole, open] = await Promise.all([
        supabase.rpc("competition_round_teams", { _competition_id: competitionId, _season: season ?? undefined }),
        supabase.rpc("competition_season_team", { _competition_id: competitionId, _season: season ?? undefined }),
        pending,
      ]);
      if (error) throw error;
      const list = ((Array.isArray(data) ? data : []) as unknown as RoundTeam[]).slice();
      // Latest round first (Final … Round 1 at the bottom); an unreleased round without a time stays on top.
      const time = (r: RoundTeam) => r.available_at ? new Date(r.available_at).getTime() : Number.POSITIVE_INFINITY;
      list.sort((a, b) => time(b) - time(a) || (b.round_number ?? 0) - (a.round_number ?? 0));
      // Team of the Competition only appears once every match of the season is finished.
      const finished = !open.error && (open.count ?? 1) === 0;
      const comp = whole.data as unknown as RoundTeam | null;
      return finished && comp && Array.isArray(comp.players) && comp.players.length === 11 ? [comp, ...list] : list;
    },
  });
  // Refresh precisely at the next availability deadline while the page is open, not with a recurring job.
  useEffect(() => {
    const next = (rounds.data ?? []).filter(r => !r.ready && r.available_at && new Date(r.available_at).getTime() > Date.now()).map(r => new Date(r.available_at ?? "").getTime()).sort((a,b) => a-b)[0];
    if (!next) return;
    const timer = setTimeout(() => void rounds.refetch(), Math.min(2147483647, next-Date.now()+1000));
    return () => clearTimeout(timer);
  }, [rounds.data]);
  const available = rounds.data ?? [];
  const round = available.find(r => r.key === selected) ?? available[0];
  const roundIds = (round?.players ?? []).map((p) => p.id);
  const tempFlags = useQuery({
    enabled: roundIds.length > 0,
    queryKey: ["round-team-temp", roundIds.join(",")],
    queryFn: async () => {
      const { data } = await supabase.from("players").select("id,is_temporary").in("id", roundIds);
      return new Set((data ?? []).filter((r) => r.is_temporary).map((r) => r.id));
    },
  });
  return <><TemporaryPlayerDialog player={tempPlayer} onClose={() => setTempPlayer(null)} /><section aria-label={tx("Team of the Round")} className="overflow-hidden rounded-lg border border-border bg-card">
    <div className="flex items-center justify-between gap-3 border-b border-border px-3 py-3">
      <h2 className="text-sm font-bold">{tx("Team of the Round")}</h2>
      <div className="flex items-center gap-2">
        {round?.ready && round.players.length === 11 && <ShareCardButton
          label={tx("Share")}
          title={`${tx("Team of the Round")} · ${round.round_number != null ? `${tx("Round")} ${num(round.round_number)}` : tx(round.round_label ?? "Round")}`}
          render={() => drawRoundTeamCard({
            competition: compName,
            roundLabel: round.round_number != null ? `${tx("Round")} ${num(round.round_number)}` : tx(round.round_label ?? "Round"),
            formation: round.formation,
            players: round.players.map(p => ({ name: p.name, photo: p.photo_url, rating: p.rating, position: p.position, teamName: p.team_name, teamLogo: p.team_logo })),
          })}
        />}
        {available.length > 0 && <SeasonMenu label="Round" seasons={available.map(r => r.key)} value={round?.key} onChange={setSelected} formatValue={key => {
          const option = available.find(r => r.key === key);
          return option?.round_number != null ? `${tx("Round")} ${num(option.round_number)}` : tx(option?.round_label) ?? tx("Round");
        }} />}
      </div>
    </div>
    {rounds.isError ? <p className="p-4 text-xs text-destructive">{tx("Unable to load round ratings")}</p> : round?.ready && round.players.length === 11 ? <div className="round-team-pitch px-2 pb-4 pt-3">
      {["Forward","Midfielder","Defender","Goalkeeper"].map(position => <div key={position} className="relative z-10 flex min-h-24 items-start justify-around gap-1">
        {round.players.filter(p => p.position === position).map(player => {
          const isTemp = tempFlags.data?.has(player.id) ?? false;
          const content = <>
          <div className="relative h-11 w-11">
            <PlayerAvatar src={player.photo_url} name={player.name} temporary={isTemp} className="h-11 w-11" />
            <span className={`absolute -bottom-1 -start-2 rounded-sm px-1 text-[0.65rem] font-bold ${ratingClass(player.rating)}`}>{num(formatRating(player.rating))}</span>
            <TeamCrest name={player.team_name} logo={player.team_logo} className="absolute -bottom-1 -end-2 h-5 w-5" />
          </div>
          <span className="mt-2 w-full text-balance break-words text-[0.65rem] font-semibold leading-tight">{tx(player.name)}</span>
          </>;
          return isTemp ? (
            <button key={player.id} type="button" onClick={() => setTempPlayer({ name: player.name, photo_url: player.photo_url, position: player.position })} className="flex w-20 min-w-0 flex-col items-center pt-2 text-center">{content}</button>
          ) : (
            <Link key={player.id} to="/players/$id" params={{ id: player.id }} className="flex w-20 min-w-0 flex-col items-center pt-2 text-center">{content}</Link>
          );
        })}
      </div>)}
      <div dir="ltr" className="text-center text-[0.65rem] text-muted-foreground">{round.formation}</div>
    </div> : <p className="p-5 text-center text-xs text-muted-foreground">{tx(round?.ready ? "Waiting for enough player ratings to complete this round’s team" : "Available one hour after the round ends")}</p>}
  </section></>;
}