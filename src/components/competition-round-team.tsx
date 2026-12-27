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
import { TemporaryPlayerDialog, type TemporaryPlayerInfo } from "@/components/temporary-player-dialog";
import { currentRoundTeamOption, roundTeamHistory } from "@/lib/round-team-current";

type RoundPlayer = { id: string; name: string; photo_url: string | null; rating: number; position: string; team_id: string; team_name: string; team_logo: string | null };
type RoundTeam = { key: string; round_number: number | null; round_label: string | null; available_at: string | null; ready: boolean; formation: string | null; players: RoundPlayer[] };

const SEASON_KEY = "competition";

/** Team of the round and/or team of the season, each shown only when its competition switch is on. */
export function CompetitionRoundTeam({ competitionId, season, competition, matches = [], showRounds = true, showSeason = false }: { competitionId: string; season: string | null; competition?: { name: string; name_ar: string | null } | null; matches?: Parameters<typeof currentRoundTeamOption>[0]; showRounds?: boolean; showSeason?: boolean }) {
  const tx = useTx();
  const num = useNum();
  const { lang } = useI18n();
  const compName = competition ? (lang === "ar" && competition.name_ar ? competition.name_ar : competition.name) : "";
  const [selected, setSelected] = useState("");
  const [tempPlayer, setTempPlayer] = useState<TemporaryPlayerInfo | null>(null);
  const seasonTeam = useQuery({
    enabled: showSeason,
    queryKey: ["competition-season-team", competitionId, season],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("competition_season_team", { _competition_id: competitionId, _season: season ?? undefined });
      if (error) throw error;
      return (data ?? null) as unknown as RoundTeam | null;
    },
  });
  const rounds = useQuery({
    enabled: showRounds,
    queryKey: ["competition-round-team", competitionId, season],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("competition_round_teams", { _competition_id: competitionId, _season: season ?? undefined });
      if (error) throw error;
      const list = ((Array.isArray(data) ? data : []) as unknown as RoundTeam[]).slice();
      // Numbered rounds always run in number order (latest first), even when an old round was replayed late; knockout rounds sit above them, newest first.
      const time = (r: RoundTeam) => r.available_at ? new Date(r.available_at).getTime() : Number.POSITIVE_INFINITY;
      list.sort((a, b) => {
        if (a.round_number != null && b.round_number != null) return b.round_number - a.round_number;
        if (a.round_number != null) return 1;
        if (b.round_number != null) return -1;
        return time(b) - time(a);
      });
      return list;
    },
  });
  // Refresh precisely at the next availability deadline while the page is open, not with a recurring job.
  useEffect(() => {
    const next = (rounds.data ?? []).filter(r => !r.ready && r.available_at && new Date(r.available_at).getTime() > Date.now()).map(r => new Date(r.available_at ?? "").getTime()).sort((a,b) => a-b)[0];
    if (!next) return;
    const timer = setTimeout(() => void rounds.refetch(), Math.min(2147483647, next-Date.now()+1000));
    return () => clearTimeout(timer);
  }, [rounds.data]);
  // Rounds come first so the newest round opens by default; the season team is one more choice in the same menu.
  const seasonEntry: RoundTeam[] = showSeason ? [seasonTeam.data ?? { key: SEASON_KEY, round_number: null, round_label: null, available_at: null, ready: !seasonTeam.isLoading, formation: null, players: [] }] : [];
  const current = showRounds ? currentRoundTeamOption(matches, season) : null;
  const history = roundTeamHistory(rounds.data ?? [], current);
  const available: RoundTeam[] = [...(showRounds ? current && !history.some(r => r.key === current.key) ? [current, ...history] : history : []), ...seasonEntry];
  const round = available.find(r => r.key === selected) ?? available.find(r => r.key === current?.key) ?? available[0];
  const isSeason = round?.key === SEASON_KEY;
  const heading = isSeason ? "Team of the Season" : "Team of the Round";
  const roundIds = (round?.players ?? []).map((p) => p.id);
  const tempFlags = useQuery({
    enabled: roundIds.length > 0,
    queryKey: ["round-team-temp", roundIds.join(",")],
    queryFn: async () => {
      const { data } = await supabase.from("players").select("id,is_temporary").in("id", roundIds);
      return new Set((data ?? []).filter((r) => r.is_temporary).map((r) => r.id));
    },
  });
  const complete = Boolean(round?.ready && round.players.length === 11);
  const roundName = isSeason ? (tx("Season") ?? "Season") : round ? (round.round_number != null ? `${tx("Round")} ${num(round.round_number)}` : tx(round.round_label ?? "Round") ?? "") : "";
  const average = complete && round ? round.players.reduce((sum, p) => sum + Number(p.rating), 0) / round.players.length : null;
  return <><TemporaryPlayerDialog player={tempPlayer} onClose={() => setTempPlayer(null)} /><section aria-label={tx(heading)} className="overflow-hidden rounded-3xl border border-border bg-card">
    <div className="flex items-center justify-between gap-3 px-4 pb-3 pt-4">
      <div className="min-w-0">
        <h2 className="truncate text-base font-black tracking-tight">{tx(heading)}</h2>
        {complete && round && <p dir="ltr" className="mt-0.5 flex items-center gap-1.5 text-[0.7rem] font-semibold text-muted-foreground rtl:justify-end">
          <span>{num(round.formation ?? "")}</span>
          {average != null && <><span className="size-1 rounded-full bg-muted-foreground/50" /><span className={`rounded px-1 ${ratingClass(average)}`}>{num(formatRating(average))}</span></>}
        </p>}
      </div>
      {available.length > (showRounds ? 0 : 1) && <SeasonMenu label="Round" seasons={available.map(r => r.key)} value={round?.key} onChange={setSelected} formatValue={key => {
        if (key === SEASON_KEY) return tx("Season") ?? "Season";
        const option = available.find(r => r.key === key);
        return option?.round_number != null ? `${tx("Round")} ${num(option.round_number)}` : tx(option?.round_label) ?? tx("Round");
      }} />}
    </div>
    {(isSeason ? seasonTeam.isError : rounds.isError) ? <p className="p-4 text-xs text-destructive">{tx("Unable to load round ratings")}</p> : complete && round ? <>
      <div className="relative mx-3 overflow-hidden rounded-2xl border border-border bg-background">
        <span className="pointer-events-none absolute inset-2 rounded-lg border border-border" />
        <span className="pointer-events-none absolute left-2 right-2 top-1/2 border-t border-border" />
        <span className="pointer-events-none absolute left-1/2 top-1/2 size-16 -translate-x-1/2 -translate-y-1/2 rounded-full border border-border" />
        <span className="pointer-events-none absolute bottom-2 left-1/2 h-10 w-28 -translate-x-1/2 border border-b-0 border-border" />
        <div className="relative z-10 flex flex-col gap-5 px-2 py-6">
          {["Forward","Midfielder","Defender","Goalkeeper"].map(position => <div key={position} className="grid auto-cols-fr grid-flow-col items-start gap-1">
            {round.players.filter(p => p.position === position).map(player => {
              const isTemp = tempFlags.data?.has(player.id) ?? false;
              const content = <>
                <span className="relative block size-12">
                  <PlayerAvatar src={player.photo_url} name={player.name} temporary={isTemp} className="size-12 ring-2 ring-border" />
                  <TeamCrest name={player.team_name} logo={player.team_logo} className="absolute -end-1.5 -top-1 size-5 drop-shadow" />
                  <span className={`absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-md px-1.5 text-[0.65rem] font-black leading-4 shadow-sm ${ratingClass(player.rating)}`}>{num(formatRating(player.rating))}</span>
                </span>
                <span className="mt-2.5 line-clamp-2 w-full text-balance text-[0.66rem] font-bold leading-tight text-foreground">{tx(player.name)}</span>
              </>;
              const cls = "mx-auto flex w-full min-w-0 max-w-20 flex-col items-center text-center";
              return isTemp ? (
                <button key={player.id} type="button" onClick={() => setTempPlayer({ name: player.name, photo_url: player.photo_url, position: player.position })} className={cls}>{content}</button>
              ) : (
                <Link key={player.id} to="/players/$id" params={{ id: player.id }} className={cls}>{content}</Link>
              );
            })}
          </div>)}
        </div>
      </div>
      <div className="p-3">
        <ShareCardButton
          wide
          label={tx(isSeason ? "Share team of the season" : "Share team of the round") ?? "Share"}
          title={`${tx(heading)} · ${roundName}`}
          render={() => drawRoundTeamCard({
            competition: compName,
            roundLabel: roundName,
            formation: round.formation,
            players: round.players.map(p => ({ name: p.name, photo: p.photo_url, rating: p.rating, position: p.position, teamName: p.team_name, teamLogo: p.team_logo })),
          })}
        />
      </div>
    </> : <p className="px-5 pb-6 pt-2 text-center text-xs text-muted-foreground">{tx(isSeason ? "Waiting for enough player ratings to complete the season’s team" : round?.ready ? "Waiting for enough player ratings to complete this round’s team" : "Available one hour after the round ends")}</p>}
  </section></>;
}
