import { MediaCard } from "@/components/media-card";
import { isVotingOpen } from "@/lib/prediction-vote";
import { getSeoInfo, seoHead } from "@/lib/seo-head";
import { fillPossibleSlots, possibleLineupWindow, readPossibleSnapshot } from "@/lib/possible-lineup";
import { isListOnlyLineup } from "@/lib/lineup-mode";
import { hasStandings, headToHeadSummary, matchWinner } from "@/lib/match-result";
import { eventPlayers } from "@/lib/event-players";
import { eventOrdinal, eventPosition, matchEventOrder, resultScorers } from "@/lib/match-event-order";
import { MatchMissingPlayers } from "@/components/match-missing-players";
import { TemporaryPlayerDialog, type TemporaryPlayerInfo } from "@/components/temporary-player-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import lineupLogo from "@/assets/logo-mark-v2.png.asset.json";
import { LineupPortraits, PlayerAvatar } from "@/components/player-avatar";
import { TeamCrest } from "@/components/team-crest";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { AppShell, BackButton, EmptyState, LoadingSkeleton, SwipeTabGroup, SwipeTabPanels, SwipeTabs } from "@/components/app-shell";
import { supabase, STATUS_LABELS, roundLabel, matchClockSeconds, formatClock, formatLiveClock, eventLabel, ratingClass, formatRating, type Match, type Team, type MatchEvent, type Lineup, type Player, type StandingRow } from "@/lib/db";
import { useRealtime } from "@/lib/realtime";
import { ChevronRight, LayoutGrid, List, MessageCircle, PlayCircle, Radio } from "lucide-react";
import { usePlayerName, useTx, useNum, useDates } from "@/lib/auto-translate";
import { useI18n } from "@/lib/i18n";
import { MatchVoice } from "@/components/match-voice";
import { MatchPrediction } from "@/components/match-prediction";
import { MatchMomentum } from "@/components/match-momentum";
import { MapPin, Users, Navigation } from "lucide-react";
import { MatchReminders } from "@/components/match-reminders";
import { FlagIcon } from "@/components/flag";
import { EventIcon as EventArt, hasEventArt } from "@/components/event-icon";
import { nationalOverrideMap, applyCallUp } from "@/lib/national";
import { useLogoAccent } from "@/lib/logo-accent";
import { SportsHeaderBackground } from "@/components/sports-header-background";
import { StandingsTable, type PublicStandingRow } from "@/components/standings-table";
import { MatchShare } from "@/components/match-share";
import { PenaltyShootout } from "@/components/penalty-shootout";
import { MatchHighlightCard } from "@/components/match-highlight-card";
import { FavoriteButton, MatchNotificationButton, useFavorites } from "@/hooks/use-favorites";
import { useCollapsingHeader } from "@/hooks/use-collapsing-header";
import { compareTeamFixtures, estimatedFixtureDate } from "@/lib/competition-match-order";

/** Crest + name used inside the slim match hero. The follow star sits on the
 *  outer edge of each club: home star on the left, away star on the right. */
function HeroTeam({ team, onFollow, starSide }: { team: Team | null; onFollow?: () => void; starSide: "start" | "end" }) {
  const reverse = starSide === "end";
  const star = team ? (
    <span className="match-team-star shrink-0 [&_button]:h-10 [&_button]:w-10 [&_button]:border-0 [&_button]:bg-transparent [&_button]:text-match-foreground [&_svg]:h-6 [&_svg]:w-6">
      <FavoriteButton kind="team" id={team.id} onFollow={onFollow} />
    </span>
  ) : null;
  const crest = <span className="match-team-crest grid shrink-0 place-items-center">
    {team?.logo_url
      ? <img src={team.logo_url} alt="" className="h-full w-full object-contain drop-shadow-[0_3px_8px_rgba(0,0,0,0.35)]" />
      : <TeamCrest name={team?.name} logo={null} className="h-10 w-10" />}
  </span>;
  const column = team
    ? <Link to="/teams/$id" params={{ id: team.id }} className="flex min-w-0 flex-1 items-center justify-center">{crest}</Link>
    : <div className="flex min-w-0 flex-1 items-center justify-center">{crest}</div>;
  return (
    <div className={`flex min-w-0 items-center gap-2 text-match-foreground ${reverse ? "flex-row-reverse" : ""}`}>
      {star}{column}
    </div>
  );
}


/** Same slot keys the admin pitch board writes, so the public pitch mirrors it. */
function formationRows(formation: string | null | undefined): string[][] {
  const lines = (formation ?? "4-3-3").split("-").map((n) => Number(n)).filter((n) => n > 0);
  const rows: string[][] = [["GK"]];
  let idx = 1;
  for (const [li, count] of lines.entries()) {
    const row: string[] = [];
    for (let i = 0; i < count; i++) row.push(`L${li + 1}-${i + 1}`);
    rows.push(row);
    idx += count;
  }
  void idx;
  return rows.reverse();
}

export const Route = createFileRoute("/matches/$id")({
  loader: ({ params }) => (typeof window === "undefined" ? getSeoInfo({ data: { kind: "match", id: params.id } }) : null),
  head: ({ params, loaderData }) => seoHead(loaderData, "Match — MaScores", `/matches/${params.id}`),
  component: MatchPage,
});

/** Crest + name that navigates to the club page. Both sides keep the same
 *  crest box and name box height so one taller badge never pushes the other
 *  club's name onto two lines. */
function TeamHeadline({ team }: { team: Team | null }) {
  const tx = useTx();
  const body = (
    <>
        <span className="flex h-10 items-center justify-center">
        <TeamCrest name={team?.name} logo={team?.logo_url} className="h-10 w-10" rounded="rounded-2xl" />
      </span>
      <span className="mt-1 line-clamp-2 min-h-8 text-balance text-[0.8rem] font-bold leading-4">{tx(team?.name) ?? "TBD"}</span>
    </>
  );
  const cls = "flex min-w-0 flex-col items-center text-center";
  if (!team) return <div className={cls}>{body}</div>;
  return <Link to="/teams/$id" params={{ id: team.id }} className={`${cls} transition hover:text-primary`}>{body}</Link>;
}


function MatchPage() {
  const navigate = useNavigate();
  const tx = useTx();
  const pn = usePlayerName();
  const num = useNum();
  const dates = useDates();
  const { id } = Route.useParams();
  const { lang } = useI18n();
  const [tab, setTab] = useState<"details" | "lineups" | "stats" | "standings" | "previous" | "media">("details");
  const [selectedEvent, setSelectedEvent] = useState<(MatchEvent & { player: Player | null; sub_out: { id: string; name: string; photo_url?: string | null; is_temporary?: boolean } | null; assister?: { id: string; name: string; photo_url: string | null; is_temporary?: boolean } | null }) | null>(null);
  const [tempPlayer, setTempPlayer] = useState<TemporaryPlayerInfo | null>(null);
  const [lineupSide, setLineupSide] = useState<"home" | "away">("home");
  const [lineupView, setLineupView] = useState<"pitch" | "list">("pitch");
  const [timelineFilter, setTimelineFilter] = useState<"all" | "key">("all");
  useRealtime(["matches", "match_events", "match_lineups", "player_ratings", "match_stats", "match_chat_messages", "media_items", "standings_rows"]);
  const m = useQuery({
    queryKey: ["match", id],
    queryFn: async () => {
      const { data } = await supabase.from("matches")
        .select("*, home:home_team_id(id,name,logo_url,is_national), away:away_team_id(id,name,logo_url,is_national), competition:competition_id(id,name,name_ar,slug,logo_url,sport,country,country_code,format,hidden_tabs,video_thumbnail_url)")
        .eq("id", id).maybeSingle();
      return data as (Match & { home: Team | null; away: Team | null; competition: { id: string; name: string; name_ar: string | null; slug: string; logo_url: string | null; sport: string; country: string | null; country_code: string | null; format?: string | null; hidden_tabs?: string[] | null; video_thumbnail_url?: string | null } | null }) | null;
    },
  });
  const schedulePeers = useQuery({
    enabled: !!m.data && !m.data.kickoff_at && !m.data.kickoff_date && !!m.data.competition_id,
    queryKey: ["match-date-estimate", id, m.data?.competition_id, m.data?.season],
    queryFn: async () => {
      const match = m.data!;
      let query = supabase.from("matches").select("id,competition_id,season,round_number,kickoff_at,kickoff_date").eq("competition_id", match.competition_id);
      query = match.season == null ? query.is("season", null) : query.eq("season", match.season);
      const { data, error } = await query;
      if (error) throw error;
      return data ?? [];
    },
  });
  const heroRef = useCollapsingHeader(`${id}:${m.isLoading}`, 180);
  const events = useQuery({
    queryKey: ["match-events", id],
    queryFn: async () => {
      const { data } = await supabase.from("match_events")
        .select("*, player:player_id(id,name,name_ar,shirt_number,position,photo_url,is_temporary), team:team_id(id,name), sub_out:sub_out_player_id(id,name,photo_url,is_temporary), assister:assist_player_id(id,name,photo_url,is_temporary)")
        .eq("match_id", id).order("minute").order("extra").order("id");
      return (data ?? []) as unknown as (MatchEvent & { player: Player | null; team: Team | null; sub_out: { id: string; name: string; photo_url?: string | null; is_temporary?: boolean } | null; assister?: { id: string; name: string; photo_url: string | null; is_temporary?: boolean } | null })[];
    },
  });
  const lineups = useQuery({
    queryKey: ["match-lineups", id, m.data?.home?.is_national, m.data?.away?.is_national],
    queryFn: async () => {
      const { data } = await supabase.from("match_lineups")
        .select("*, player:player_id(id,name,name_ar,short_name,short_name_ar,shirt_number,position,photo_url,team_id,is_temporary)")
        .eq("match_id", id);
      const rows = (data ?? []) as unknown as (Lineup & { player: Player | null })[];
      const overrides = await nationalOverrideMap([m.data?.home ?? null, m.data?.away ?? null]);
      if (overrides.size === 0) return rows;
      // national squads may use a different photo and shirt number for the same player
      return rows.map((row) => {
        const call = overrides.get(row.player_id);
        if (!call || !row.player) return row;
        return { ...row, shirt_number: row.shirt_number ?? call.shirt_number, player: applyCallUp(row.player, call) };
      });
    },
  });
  // Possible lineups are an owner-only preview until the club confirms its eleven.
  const mainAdmin = useQuery({ queryKey: ["main-admin"], queryFn: async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return false;
    const { data, error } = await supabase.rpc("is_main_admin", { _uid: user.id });
    return !error && data === true;
  } });
  const possible = useQuery({
    queryKey: ["possible-lineups", id, m.data?.competition_id, m.data?.kickoff_at, m.data?.kickoff_date, m.data?.possible_lineup_snapshot],
    enabled: mainAdmin.data === true && !!m.data && !m.data.lineups_published && possibleLineupWindow(m.data.status, m.data.kickoff_at, m.data.kickoff_date),
    queryFn: async () => {
      const match = m.data; if (!match?.season) return { rows: [] as (Lineup & { player: Player | null })[], formations: {} as Record<string,string> };
      const season = match.season;
      const snapshot = readPossibleSnapshot(match.possible_lineup_snapshot);
      const sides = await Promise.all([match.home_team_id, match.away_team_id].map(async teamId => {
        if (!teamId) return null;
        const predicted = snapshot?.sides.find(side => side.team_id === teamId);
        if (predicted && snapshot) {
          const [{ data: players, error }, { data: absent, error: absentError }] = await Promise.all([
            supabase.from("players").select("*").eq("team_id", teamId).in("id", predicted.players.map(p => p.player_id)),
            supabase.from("match_missing_players").select("player_id").eq("match_id", id).eq("team_id", teamId),
          ]);
          if (error || absentError) throw error ?? absentError;
          const missing = new Set((absent ?? []).map(p => p.player_id));
          const rows: (Lineup & { player: Player | null })[] = predicted.players.flatMap(p => {
            const player = players?.find(row => row.id === p.player_id);
            return player && !missing.has(p.player_id) ? [{ id: `possible-${id}-${p.player_id}`, match_id: id, team_id: teamId,
              player_id: p.player_id, is_starting: true, position_code: p.position_code, shirt_number: p.shirt_number,
              created_at: snapshot.fetched_at, player }] : [];
          });
          return { teamId, formation: predicted.formation, rows };
        }
        const { data: history } = await supabase.from("matches").select("id,home_team_id,home_formation,away_formation").eq("competition_id",match.competition_id).eq("season",season).eq("lineups_published",true).in("status",["ft","aet","pen","awarded"]).or(`home_team_id.eq.${teamId},away_team_id.eq.${teamId}`).lt("kickoff_at",match.kickoff_at ?? `${match.kickoff_date}T00:00:00Z`).order("kickoff_at",{ascending:false}).limit(1).maybeSingle();
        if (!history) return null;
        const { data } = await supabase.from("match_lineups").select("*,player:player_id(*)").eq("match_id",history.id).eq("team_id",teamId);
        const { data: absent } = await supabase.from("match_missing_players").select("player_id").eq("match_id",id).eq("team_id",teamId);
        const missing = new Set((absent ?? []).map(p=>p.player_id));
        return { teamId, formation: (history.home_team_id === teamId ? history.home_formation : history.away_formation) ?? "4-3-3", rows: ((data ?? []) as unknown as (Lineup & {player:Player|null})[]).filter(row=> !missing.has(row.player_id) && (!row.player?.team_id || row.player.team_id===teamId)) };
      }));
      return { rows: sides.flatMap(s=>s ? fillPossibleSlots(s.rows, s.formation) : []), formations: Object.fromEntries(sides.flatMap(s=>s ? [[s.teamId,s.formation]] : [])) as Record<string,string> };
    }
  });
  const stats = useQuery({ queryKey: ["match-stats", id], queryFn: async () => (await supabase.from("match_stats").select("*").eq("match_id", id).order("sort_order")).data ?? [] });
  const prediction = useQuery({ queryKey: ["match-prediction", id], queryFn: async () => (await supabase.from("match_predictions").select("*").eq("match_id", id).maybeSingle()).data });
  const broadcasts = useQuery({ queryKey: ["match-broadcasts", id], queryFn: async () => (await supabase.from("match_broadcasts").select("channel:broadcast_channels(id,name,logo_url,country_code)").eq("match_id", id)).data ?? [] });
  const media = useQuery({ queryKey: ["match-media", id], queryFn: async () => (await supabase.from("media_items").select("*").eq("owner_type", "match").eq("owner_id", id).order("sort_order")).data ?? [] });
  const ratings = useQuery({ queryKey: ["match-ratings", id], queryFn: async () => (await supabase.from("player_ratings").select("player_id,rating").eq("match_id", id)).data ?? [] });
  // One coach read supplies both lineup portraits and the shared card.
  const coachNames = useQuery({
    queryKey: ["share-coaches", m.data?.home_team_id, m.data?.away_team_id, m.data?.home_coach_id, m.data?.away_coach_id, m.data?.status],
    enabled: !!m.data,
    queryFn: async () => {
      const pick = async (coachId: string | null | undefined, teamId: string | null | undefined) => {
        if (coachId) return (await supabase.from("coaches").select("id,name,photo_url,nationality").eq("id", coachId).maybeSingle()).data;
        if (teamId && m.data?.status === "scheduled") return (await supabase.from("coaches").select("id,name,photo_url,nationality").eq("team_id", teamId).limit(1).maybeSingle()).data;
        return null;
      };
      const [home,away]=await Promise.all([pick(m.data?.home_coach_id,m.data?.home_team_id),pick(m.data?.away_coach_id,m.data?.away_team_id)]);
      return {home,away};
    },
  });
  // The hero blends both badges: home colour on the left, away colour on the right.
  const homeAccent = useLogoAccent(m.data?.home?.logo_url ?? null);
  const awayAccent = useLogoAccent(m.data?.away?.logo_url ?? null);
  const { add: addFavorite } = useFavorites();
  const [, tickClock] = useState(0);
  useEffect(() => {
    if (!m.data?.timer_running) return;
    const interval = window.setInterval(() => tickClock((value) => value + 1), 1000);
    return () => window.clearInterval(interval);
  }, [m.data?.timer_running]);

  if (m.isLoading) return <AppShell><LoadingSkeleton /></AppShell>;
  if (!m.data) return <AppShell><EmptyState title={tx("Match not found")} /></AppShell>;
  const match = m.data;
  const estimatedDate = match.kickoff_at || match.kickoff_date ? null : estimatedFixtureDate(schedulePeers.data ?? [], match);
  const isLive = ["live", "ht"].includes(match.status);
  const hasStarted = !["scheduled", "postponed", "cancelled"].includes(match.status);
  const isPossible = mainAdmin.data === true && !match.lineups_published && possibleLineupWindow(match.status,match.kickoff_at,match.kickoff_date) && (possible.data?.rows.length ?? 0) > 0;
  const displayLineups = isPossible ? possible.data?.rows ?? [] : lineups.data ?? [];
  // A possible lineup is always drawn in its formation, whatever the match's own lineup style.
  const listOnlyLineup = !isPossible && isListOnlyLineup(match.lineup_mode);
  const lineupsVisible = !match.hide_lineups && (match.lineups_published && (lineups.data?.length ?? 0) > 0) || isPossible;
  const tabs: ("details" | "lineups" | "stats" | "standings" | "previous" | "media")[] = ["details", ...(lineupsVisible ? ["lineups" as const] : []), ...(match.hide_stats ? [] : ["stats" as const]), ...(hasStandings(match.competition) ? ["standings" as const] : []), "previous", ...(match.hide_media ? [] : ["media" as const])];
  const eventOrder = matchEventOrder(events.data ?? []);
  const ordinal = (n: number) => eventOrdinal(n, lang === "ar");
  const positionOf = (event: { id: string; minute: number | null; extra?: number | null }) => eventPosition(event, eventOrder, !!match.events_ordered, lang === "ar");
  const winner = match.status === "pen" ? matchWinner(match) : null;
  const penaltyWinner = winner === "home" ? match.home : winner === "away" ? match.away : null;
  const clock = matchClockSeconds(match);

  const scorerList = (teamId: string | null | undefined) => (events.data ?? [])
    .filter((event) => ["goal", "penalty_goal", "penalty", "own_goal", "red", "second_yellow"].includes(event.type) && event.team?.id === teamId)
    .map((event) => ({
      name: pn(event.player) || tx(event.description ?? eventLabel(event.type)) || tx("Goal"),
      minute: `${event.minute ?? ""}${event.extra ? `+${event.extra}` : ""}'${event.type === "own_goal" ? " (OG)" : event.type === "penalty" ? " (P)" : ""}`,
      type: event.type,
      order: eventOrder.get(event.id) ?? 1,
    }));
  // Header shows one row per player (minutes joined), at most three rows, then "+N goals".
  const groupScorers = (list: ReturnType<typeof scorerList>) => {
    const rows: { name: string; minute: string; type: string; count: number }[] = [];
    for (const s of list) {
      const kind = /red|yellow/.test(s.type) ? "card" : "goal";
      const hit = rows.find((r) => r.name === s.name && (/red|yellow/.test(r.type) ? "card" : "goal") === kind);
      if (hit) { hit.minute = `${hit.minute}, ${s.minute}`; hit.count++; } else rows.push({ ...s, count: 1 });
    }
    const shown = rows.slice(0, 3);
    const more = rows.slice(3).filter((r) => !/red|yellow/.test(r.type)).reduce((n, r) => n + r.count, 0);
    return { shown, more };
  };
  const homeScorers = scorerList(match.home_team_id);
  const awayScorers = scorerList(match.away_team_id);
  const starters = (teamId: string | null | undefined) => (lineups.data ?? [])
    .filter((row) => row.team_id === teamId && row.is_starting)
    .map((row) => ({ number: row.shirt_number ? String(row.shirt_number) : "", name: pn(row.player) }));
  const shareData = {
    competition: [tx(match.competition?.name) ?? "", roundLabel(match.round_number, match.round) ? tx(roundLabel(match.round_number, match.round)) : ""].filter(Boolean).join(" · "),
    kickoff: dates.kickoff(match.kickoff_at, match.kickoff_date, estimatedDate),
    status: match.status === "live" ? formatLiveClock(match, clock) : match.status === "scheduled" ? dates.kickoff(match.kickoff_at, match.kickoff_date, estimatedDate) : tx(STATUS_LABELS[match.status] ?? match.status) ?? match.status,
    home: { name: tx(match.home?.name) ?? "TBD", logo_url: match.home?.logo_url ?? null },
    away: { name: tx(match.away?.name) ?? "TBD", logo_url: match.away?.logo_url ?? null },
    homeScore: ["scheduled", "postponed", "cancelled"].includes(match.status) ? "" : String(match.home_score ?? 0),
    awayScore: ["scheduled", "postponed", "cancelled"].includes(match.status) ? "" : String(match.away_score ?? 0),
    homeScorers: resultScorers(homeScorers, !!match.events_ordered, lang === "ar"),
    awayScorers: resultScorers(awayScorers, !!match.events_ordered, lang === "ar"),
    homeLineup: starters(match.home_team_id),
    awayLineup: starters(match.away_team_id),
    // Canvas needs plain colours; the CSS colour-mix hero values cannot be parsed there.
    accent: homeAccent?.color ?? awayAccent?.color ?? "#16224a",
    accentAway: awayAccent?.color ?? homeAccent?.color ?? "#0b1020",
  };

  /** Following a club here also saves this match and switches its alerts on. */
  const followMatch = () => {
    void addFavorite("match", match.id);
    try {
      const muted = JSON.parse(localStorage.getItem("mas.match_notification_ids") ?? "[]") as string[];
      if (Array.isArray(muted) && muted.includes(match.id)) {
        localStorage.setItem("mas.match_notification_ids", JSON.stringify(muted.filter((item) => item !== match.id)));
      }
    } catch { /* nothing saved yet */ }
    window.dispatchEvent(new Event("mas:alerts-changed"));
  };

  return (
    <AppShell>
      <TemporaryPlayerDialog player={tempPlayer} onClose={() => setTempPlayer(null)} />
      <Dialog open={!!selectedEvent} onOpenChange={open=>{if(!open)setSelectedEvent(null);}}><DialogContent className="max-w-sm overflow-hidden rounded-lg p-0"><DialogHeader className="border-b border-border px-5 pb-4 pt-5"><DialogTitle className="flex items-center gap-3 text-base"><EventArt type={selectedEvent?.type ?? "goal"} className="h-6 w-6" />{tx(selectedEvent ? eventLabel(selectedEvent.type) : "Player")}<span className="ms-auto pe-6 text-xs font-medium tabular-nums text-muted-foreground">{selectedEvent ? positionOf(selectedEvent) : ""}</span></DialogTitle></DialogHeader><div className="divide-y divide-border px-2 pb-2">{selectedEvent && eventPlayers(selectedEvent).map(({player,role})=>{
        const content = <><PlayerAvatar src={player.photo_url} name={player.name} temporary={Boolean(player.is_temporary)} className="h-14 w-14 shrink-0" /><span className="min-w-0 flex-1 text-start"><span className={`mb-1 block text-[0.7rem] font-semibold ${role === "Out" ? "text-destructive" : role === "In" ? "text-success" : "text-muted-foreground"}`}>{tx(role === "Scorer" ? "Goal" : role)}</span><span className="block text-base font-bold leading-snug">{tx(player.name)}</span></span><ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" /></>;
        return player.is_temporary ? (
          <button key={player.id} type="button" onClick={() => { setSelectedEvent(null); setTempPlayer(player); }} className="flex min-h-24 w-full items-center gap-4 rounded-md px-3 py-4 transition-colors hover:bg-muted active:bg-muted">{content}</button>
        ) : (
          <Link key={player.id} to="/players/$id" params={{id:player.id}} onClick={()=>setSelectedEvent(null)} className="flex min-h-24 items-center gap-4 rounded-md px-3 py-4 transition-colors hover:bg-muted active:bg-muted">{content}</Link>
        );
      })}</div></DialogContent></Dialog>
      <SwipeTabGroup tabs={tabs} value={tab} onChange={setTab}>
      <div ref={heroRef} dir="ltr" className="match-hero sports-header -mx-4 mb-4 px-4 pb-0 text-match-foreground sm:-mx-6 sm:px-6">
        <SportsHeaderBackground start={homeAccent?.color} end={awayAccent?.color} />
        <div className="relative flex items-center justify-between px-1 pb-1">
          {/* plain arrow only, matching a native phone header */}
          <BackButton iconOnly className="text-match-foreground" />
          <div className="flex items-center gap-1 [&_button]:h-8 [&_button]:w-8 [&_button]:border-0 [&_button]:bg-transparent [&_button]:text-match-foreground [&_svg]:h-4 [&_svg]:w-4">
            <MatchShare data={shareData} mode="result" />
            <MatchNotificationButton matchId={match.id} competitionId={match.competition_id} teamIds={[match.home_team_id, match.away_team_id]} withSettings />
            <FavoriteButton kind="match" id={match.id} />
          </div>
        </div>

        <div className="match-hero-body">
        <div className="match-score-row grid grid-cols-[minmax(0,1fr)_6.5rem_minmax(0,1fr)] items-center gap-3 px-1 sm:px-4">
          <HeroTeam team={match.home} onFollow={followMatch} starSide="start" />
          <div className="min-w-[5.5rem] text-center">
            {["scheduled", "postponed", "cancelled"].includes(match.status)
              ? <div className="text-sm font-bold leading-5">{tx(STATUS_LABELS[match.status] ?? match.status)}</div>
              : <>
                {/* live matches show score and clock in red, like a broadcast ticker */}
                <div className={`match-score font-black tabular-nums leading-none ${isLive ? "text-match-live" : ""}`}>
                  {num(match.home_score ?? 0)} <span className={isLive ? "text-match-live/70" : "text-match-foreground/60"}>-</span> {num(match.away_score ?? 0)}
                </div>
                {(match.status === "pen" || match.status === "live") && match.home_pen != null && match.away_pen != null && (
                  <div className="text-xs text-match-foreground/70">({num(match.home_pen)}–{num(match.away_pen)} {tx("pens")})</div>
                )}
                <div className={`match-clock flex items-center justify-center gap-1.5 font-bold tabular-nums ${isLive ? "text-match-live" : "text-match-foreground/80"}`}>
                  {isLive && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-match-live" />}
                  {match.status === "live" ? num(formatLiveClock(match, clock)) : tx(STATUS_LABELS[match.status] ?? match.status)}
                </div>
              </>}
          </div>
          <HeroTeam team={match.away} onFollow={followMatch} starSide="end" />
        </div>

        {penaltyWinner && <div className="match-fading-detail px-2 text-center text-xs font-bold text-match-foreground">{tx(penaltyWinner.name)} · {tx("Won on penalties")}</div>}
        <div className="match-fading-detail px-2 text-center text-[0.65rem] font-semibold uppercase text-match-foreground/70">{match.status === "postponed" ? tx("Postponed") : num(dates.kickoff(match.kickoff_at, match.kickoff_date, estimatedDate))}</div>

        <div className="match-fading-detail mt-3 grid grid-cols-2 gap-8 px-5 text-center">
          <div className="min-w-0">
            <Link to="/teams/$id" params={{ id: match.home?.id ?? "" }} disabled={!match.home} className="block text-balance break-words text-[0.75rem] font-bold leading-4 text-match-foreground">{tx(match.home?.name) ?? "TBD"}</Link>
          </div>
          <div className="min-w-0">
            <Link to="/teams/$id" params={{ id: match.away?.id ?? "" }} disabled={!match.away} className="block text-balance break-words text-[0.75rem] font-bold leading-4 text-match-foreground">{tx(match.away?.name) ?? "TBD"}</Link>
          </div>
        </div>

        {(homeScorers.length > 0 || awayScorers.length > 0) && (
          <div className="match-fading-detail mt-3 grid grid-cols-2 items-start gap-8 px-4 text-[0.72rem] text-match-foreground/85">
            <div className="space-y-1.5 text-end">{groupScorers(homeScorers).shown.map((scorer, index) => <div key={index} className="flex min-w-0 items-center justify-end gap-1.5"><span className="truncate" dir={lang === "ar" ? "rtl" : "ltr"}>{scorer.name}{match.events_ordered ? "" : ` ${num(scorer.minute)}`}</span><EventIcon type={scorer.type} /></div>)}{groupScorers(homeScorers).more > 0 && <div className="pe-5">+{num(groupScorers(homeScorers).more)} {lang === "ar" ? "أهداف" : "goals"}</div>}</div>
            <div className="space-y-1.5 text-start">{groupScorers(awayScorers).shown.map((scorer, index) => <div key={index} className="flex min-w-0 items-center gap-1.5"><EventIcon type={scorer.type} /><span className="truncate" dir={lang === "ar" ? "rtl" : "ltr"}>{scorer.name}{match.events_ordered ? "" : ` ${num(scorer.minute)}`}</span></div>)}{groupScorers(awayScorers).more > 0 && <div className="ps-5">+{num(groupScorers(awayScorers).more)} {lang === "ar" ? "أهداف" : "goals"}</div>}</div>
          </div>
        )}

        </div>
        <div dir={lang === "ar" ? "rtl" : "ltr"} className="match-tabs border-t border-match-foreground/10 px-1">
          <SwipeTabs tabs={tabs} value={tab} onChange={setTab} indicatorClassName="bg-match-tab" indicatorInset={10} className="gap-1.5 text-sm">
            {tabs.map((item) => <button key={item} type="button" role="tab" aria-selected={tab === item} onClick={() => setTab(item)} className={`shrink-0 px-4 pb-3 pt-3 text-sm font-semibold capitalize transition-colors duration-200 ${tab === item ? "text-match-foreground" : "text-match-foreground/55 hover:text-match-foreground/85"}`}>{tx(item === "media" ? "Media" : item === "previous" ? "Matches" : item === "details" ? "Details" : item === "lineups" ? "Lineups" : item === "standings" ? "Standings" : "Stats")}</button>)}
          </SwipeTabs>
        </div>
      </div>

      <SwipeTabPanels
        swipeScope="[data-browse-surface]"
        className="px-4 pb-6 sm:px-6"
        renderPanel={(panelTab) => {
          if (panelTab === "details") {
            return <>
      {match.competition && (
        <Link to="/competitions/$slug" params={{ slug: match.competition.slug }}
          className="mb-3 flex items-center gap-2 rounded-2xl border border-border bg-card px-3 py-2 shadow-sm transition hover:border-primary">
          {match.competition.logo_url
            ? <img src={match.competition.logo_url} alt="" className="h-6 w-6 shrink-0 object-contain" />
            : <span className="h-6 w-6 shrink-0 rounded-full bg-muted" />}
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1 text-[0.75rem] font-semibold leading-4">
            <span className="shrink-0 capitalize">{tx(match.competition.sport)},</span>
            {match.competition.country && <span className="shrink-0">{tx(match.competition.country)},</span>}
            <span className="min-w-0 break-words">{lang === "ar" && match.competition.name_ar ? match.competition.name_ar : tx(match.competition.name)}</span>
            {roundLabel(match.round_number, match.round) ? <span className="shrink-0 text-muted-foreground">, {tx(roundLabel(match.round_number, match.round))}</span> : null}
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-primary" />
        </Link>
      )}


      <div className="mb-4">
          {match.highlight_url ? (() => {
            const pick = (teamId: string | null) => {
              const scorer = events.data?.find((e) => e.team_id === teamId && ["goal", "penalty_goal"].includes(e.type) && e.player?.photo_url)?.player?.photo_url;
              if (scorer) return scorer;
              const rows = (lineups.data ?? []).filter((l) => l.team_id === teamId && l.player?.photo_url) as { player?: { photo_url?: string | null; position?: string | null } | null }[];
              return (rows.find((l) => /forward|striker|wing|fw/i.test(l.player?.position ?? "")) ?? rows[0])?.player?.photo_url ?? null;
            };
            return <MatchHighlightCard href={match.highlight_url} leagueLogo={match.competition?.logo_url}
              score={match.home_score != null && match.away_score != null ? `${match.home_score}-${match.away_score}` : "VS"}
              home={{ name: match.home?.name, logo: match.home?.logo_url, photo: pick(match.home_team_id) }}
              away={{ name: match.away?.name, logo: match.away?.logo_url, photo: pick(match.away_team_id) }} />;
          })() : null}
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
        {hasStarted && !match.result_only && (() => {
          const isKeyType = (type: string) =>
            ["goal", "penalty_goal", "own_goal", "penalty_miss", "missed_penalty", "red", "red_card", "second_yellow", "var", "penalty_review", "shootout_goal", "shootout_miss"].includes(type);
          const isGoalType = (type: string) => ["goal", "penalty_goal", "own_goal", "shootout_goal"].includes(type);
          const isRedType = (type: string) => ["red", "red_card", "second_yellow", "penalty_miss", "missed_penalty", "shootout_miss"].includes(type);
          const isSubType = (type: string) => /sub/i.test(type);
          const allEvents = events.data ?? [];
          const keyEvents = allEvents.filter((e) => isKeyType(e.type));
          const canFilter = keyEvents.length > 0 && keyEvents.length < allEvents.length;
          const activeEvents = timelineFilter === "key" && canFilter ? keyEvents : allEvents;
          return (
            <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card">
              <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-2">
                <span className="text-[0.7rem] font-bold uppercase tracking-widest text-muted-foreground">{tx("Timeline")}</span>
                {canFilter && (
                  <div className="inline-flex gap-0.5 rounded-lg bg-background/80 p-0.5 text-[0.65rem]">
                    <button
                      type="button"
                      onClick={() => setTimelineFilter("all")}
                      className={`rounded-md px-2 py-0.5 font-semibold transition-colors ${timelineFilter === "all" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                    >
                      {tx("All")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTimelineFilter("key")}
                      className={`rounded-md px-2 py-0.5 font-semibold transition-colors ${timelineFilter === "key" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                    >
                      {tx("Key moments")}
                    </button>
                  </div>
                )}
              </div>
              {activeEvents.length > 0 ? (
                <ul className="divide-y divide-border">
                  {timelineWithBreaks(activeEvents, match.status, match.home_team_id, match.half_minutes ?? 45).slice().reverse().map((entry) => entry.kind === "divider" ? (
                    <li key={entry.key} className="flex items-center justify-center gap-2 bg-muted/40 px-4 py-1.5 text-[0.6rem] font-bold uppercase tracking-widest text-muted-foreground">
                      {tx(entry.label)}{entry.score ? <span className="tabular-nums">{num(entry.score)}</span> : null}
                    </li>
                  ) : entry.kind === "shootout" ? (
                    <PenaltyShootout key={entry.key}
                      home={{ id: match.home_team_id, name: match.home?.name, logo: match.home?.logo_url }}
                      away={{ id: match.away_team_id, name: match.away?.name, logo: match.away?.logo_url }}
                      kicks={entry.kicks.map((kick) => {
                        const only = eventPlayers(kick)[0];
                        return {
                          id: kick.id,
                          scored: kick.type === "shootout_goal",
                          side: kick.team_id && kick.team_id !== match.home_team_id ? "away" as const : "home" as const,
                          name: kick.player ? pn(kick.player) : null,
                          onOpen: only ? () => { if (only.player.is_temporary) setTempPlayer(only.player); else void navigate({ to: "/players/$id", params: { id: only.player.id } }); } : undefined,
                        };
                      })} />
                  ) : (() => {
                    const keyMoment = isKeyType(entry.event.type);
                    const goalMoment = isGoalType(entry.event.type);
                    const redMoment = isRedType(entry.event.type);
                    const subMoment = isSubType(entry.event.type);
                    const toneSurface = goalMoment
                      ? "bg-primary/[0.05]"
                      : redMoment
                        ? "bg-destructive/[0.05]"
                        : keyMoment
                          ? "bg-warning/[0.07]"
                          : "";
                    const accentRail = goalMoment
                      ? "bg-primary"
                      : redMoment
                        ? "bg-destructive"
                        : keyMoment
                          ? "bg-warning"
                          : "";
                    return (
                      <li key={entry.event.id} className={`relative min-w-0 ${toneSurface}`}>
                        {accentRail && (
                          <span
                            aria-hidden="true"
                            className={`pointer-events-none absolute inset-y-0 w-[3px] ${accentRail} ${entry.side === "away" ? "end-0" : "start-0"}`}
                          />
                        )}
                        <Button
                          variant="ghost"
                          onClick={() => {
                            const choices = eventPlayers(entry.event);
                            const only = choices[0];
                            if (choices.length === 1 && only) {
                              if (only.player.is_temporary) setTempPlayer(only.player);
                              else void navigate({ to: "/players/$id", params: { id: only.player.id } });
                            } else if (choices.length > 1) setSelectedEvent(entry.event);
                          }}
                          className={`relative flex h-auto w-full min-w-0 items-center justify-start gap-2.5 whitespace-normal rounded-none px-3.5 ${subMoment ? "py-1.5 opacity-90" : keyMoment ? "py-3" : "py-2"} ${entry.event.player ? "active:bg-muted/60 hover:bg-muted/40" : ""} ${entry.side === "away" ? "flex-row-reverse text-end" : "text-start"}`}
                        >
                          <span className={`w-11 shrink-0 whitespace-nowrap font-mono tabular-nums ${keyMoment ? "text-xs font-bold text-foreground" : "text-[0.7rem] text-muted-foreground"}`}>
                            {match.events_ordered ? ordinal(eventOrder.get(entry.event.id) ?? 1) : <>{entry.event.minute != null ? num(entry.event.minute) : "-"}{entry.event.extra ? `+${num(entry.event.extra)}` : ""}&apos;</>}
                          </span>
                          <EventIcon type={entry.event.type} />
                          <span className="min-w-0 flex-1">
                            {entry.event.player ? (
                              <span className="block min-w-0">
                                <span className={`flex items-center gap-1.5 ${entry.side === "away" ? "justify-end" : ""}`}>
                                  <span className={`truncate ${subMoment ? "text-xs font-semibold" : keyMoment ? "text-sm font-bold" : "text-sm font-semibold"}`}>
                                    {pn(entry.event.player)}
                                  </span>
                                  {keyMoment && (
                                    <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[0.58rem] font-bold uppercase tracking-wider ${goalMoment ? "bg-primary/15 text-primary" : redMoment ? "bg-destructive/15 text-destructive" : "bg-warning/20 text-warning-foreground dark:text-warning"}`}>
                                      {tx(eventLabel(entry.event.type))}
                                    </span>
                                  )}
                                </span>
                                {(() => {
                                  const other = (entry.event.assister ?? entry.event.sub_out) as { name: string; short_name?: string | null } | null | undefined;
                                  return other ? <span className="block truncate text-xs text-muted-foreground">{pn(other)}</span> : null;
                                })()}
                              </span>
                            ) : entry.event.description ? (
                              <span className="block truncate text-sm font-semibold">{entry.event.description}</span>
                            ) : (
                              <span className="block truncate text-sm font-semibold">{tx(eventLabel(entry.event.type))}</span>
                            )}
                          </span>
                        </Button>
                      </li>
                    );
                  })())}
                </ul>
              ) : <div className="px-4 py-6 text-center text-sm text-muted-foreground">{tx("No events yet.")}</div>}
            </div>
          );
        })()}

        <div className="space-y-4">
          {!["cancelled"].includes(match.status ?? "") && <MatchPrediction matchId={id} homeLogo={match.home?.logo_url} awayLogo={match.away?.logo_url} fallback={prediction.data ?? null} locked={!isVotingOpen(match.status)} />}

          <div className="overflow-hidden rounded-2xl border border-border bg-card">
            <div className="border-b border-border bg-muted/40 px-4 py-2.5 text-[0.7rem] font-bold uppercase tracking-widest text-muted-foreground">{tx("Match information")}</div>
            <dl className="grid gap-3 p-4 text-sm sm:grid-cols-2">
              {([["Competition", tx(match.competition?.name)], ["Date & time", num(dates.kickoff(match.kickoff_at, match.kickoff_date, estimatedDate))], ["Stadium", tx(match.venue)], ["City", tx(match.city)], ["Referee", tx(match.referee)]] as [string, string | null | undefined][]).filter((item): item is [string, string] => !!item[1]).map(([k, v]) => (
                <div key={k} className="min-w-0">
                  <dt className="flex items-center gap-1 text-[0.65rem] uppercase tracking-wide text-muted-foreground">{k === "Stadium" ? <MapPin className="h-3 w-3" /> : k === "Referee" ? <Users className="h-3 w-3" /> : null}{tx(k)}</dt>
                  <dd className="mt-0.5 break-words font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
          </div>

          <MatchReminders matchId={id} kickoffAt={match.kickoff_at} />

          <MatchVenueCard venueId={match.venue_id} venueName={match.venue} />

          <div className="overflow-hidden rounded-2xl border border-border bg-card">
              <div className="flex items-center gap-2 border-b border-border bg-muted/40 px-4 py-2.5 text-[0.7rem] font-bold uppercase tracking-widest text-muted-foreground"><Radio className="h-3.5 w-3.5" /> {tx("Where to watch")}</div>
              <div className="flex flex-wrap gap-2 p-4">
                {broadcasts.data?.length === 0 && <p className="text-sm text-muted-foreground">{tx("No channel yet.")}</p>}
                {broadcasts.data?.map((row, index) => {
                  const channel = Array.isArray(row.channel) ? row.channel[0] : row.channel;
                  return channel ? (
                    <div key={channel.id ?? index} className="flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold">
                      {channel.logo_url && <img src={channel.logo_url} alt="" className="h-6 w-6 object-contain" />}{tx(channel.name)}
                    </div>
                  ) : null;
                })}
              </div>
            </div>

          <MatchVoice matchId={id} />
          <Link to="/matches/$id/chat" params={{ id }} className="group flex items-center gap-3.5 rounded-2xl border border-border bg-card p-4 transition hover:border-primary/60 hover:bg-primary/5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-primary transition group-hover:bg-primary group-hover:text-primary-foreground">
              <MessageCircle className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-extrabold">{tx("Match chat")}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {lang === "ar" ? "ادخل الدردشة الكاملة المباشرة مع الجماهير" : "Open full live matchday chat with supporters"}
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary rtl:rotate-180" />
          </Link>
        </div>
      </div>
            </>;
          }
          if (panelTab === "lineups" && lineupsVisible) {
            return <LineupPortraits ready={!lineups.isPending && !coachNames.isPending} sources={[...displayLineups.map((item) => item.player?.photo_url),coachNames.data?.home?.photo_url,coachNames.data?.away?.photo_url]}><div className="space-y-4">
      {isPossible && <div className="space-y-1 text-center">
        <h3 className="text-sm font-bold">{tx("Possible lineup")}</h3>
        {match.possible_lineup_snapshot && <p className="text-xs text-muted-foreground">365Scores · {lang === "ar" ? "غير مؤكدة" : "Not confirmed"}</p>}
        {match.possible_lineup_snapshot && displayLineups.filter(row => row.team_id === (lineupSide === "home" ? match.home_team_id : match.away_team_id)).length < 11
          && <p className="text-xs text-muted-foreground">{lang === "ar" ? "تعذر ربط أحد اللاعبين بالتشكيلة الحالية؛ تُرك مكانه فارغاً." : "One predicted player could not be matched to the current squad; their slot is left empty."}</p>}
      </div>}
      <div dir="ltr" className="relative grid grid-cols-2 gap-1 rounded-full border border-border bg-muted/60 p-1">
        <span
          className="absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-primary shadow-sm transition-transform duration-300 ease-out"
          style={{ transform: lineupSide === "away" ? "translateX(calc(100% + 0.25rem))" : "translateX(0)" }}
        />
        {([["home", match.home], ["away", match.away]] as const).map(([side, team]) => (
          <button
            key={side}
            onClick={() => setLineupSide(side)}
            className={`relative z-10 flex min-w-0 items-center justify-center gap-2 rounded-full px-3 py-2 text-xs font-bold transition-colors sm:text-sm ${lineupSide === side ? "text-primary-foreground" : "text-muted-foreground"}`}
          >
            <TeamCrest name={team?.name} logo={team?.logo_url} className="h-5 w-5 shrink-0" />
             <span className="truncate" dir={lang === "ar" ? "rtl" : "ltr"}>{tx(team?.name) ?? "TBD"}</span>
          </button>
        ))}
      </div>
      <div>

      {([["home", match.home, match.home_formation], ["away", match.away, match.away_formation]] as const).filter(([side]) => side === lineupSide).map(([side, team, formation]) => {
        const rows = displayLineups.filter((item) => item.team_id === team?.id) ?? [];
        const starters = rows.filter((r) => r.is_starting);
        const bench = rows.filter((r) => !r.is_starting);
        // Substitution events for this team: player_id is who came on,
        // sub_out_player_id is who went off.
        const subByPlayer = new Map((events.data ?? [])
          .filter((e) => /sub/i.test(e.type) && e.team_id === team?.id && e.player_id)
          .map((e) => [e.player_id as string, e]));
        const activeFormation = (isPossible && team?.id ? possible.data?.formations[team.id] : formation) ?? "4-3-3";
        const showPitch = starters.length > 0 && !listOnlyLineup;
        const renderPitch = showPitch && lineupView === "pitch";
        const marksFor = (playerId: string) => (events.data ?? [])
          .map((e) => {
            if (e.player_id === playerId || e.player?.id === playerId) return e.type;
            if (e.sub_out_player_id === playerId) return "substitution";
            return "";
          })
          .filter((type) => type && !type.startsWith("shootout_") && (type === "assist" || hasEventArt(type)));
        // The dash for a missing rating only appears once the match has at least one rating.
        const hasRatings = (ratings.data ?? []).some((item) => item.rating != null);
        const shortOf = (lu: (typeof rows)[number]) => {
          const rVal = ratings.data?.find((item) => item.player_id === lu.player_id)?.rating;
          return {
            number: String(lu.shirt_number ?? lu.player?.shirt_number ?? ""),
            name: pn(lu.player),
            photo: lu.player?.photo_url,
            position: tx(lu.player?.position && lu.player.position !== "Unknown" ? lu.player.position : (lu.position_code === "GK" ? "GK" : (lu.position_code ?? "XI"))) ?? null,
            rating: rVal != null ? Number(rVal) : null,
            marks: marksFor(lu.player_id),
            sub: (() => {
              const e = subByPlayer.get(lu.player_id);
              return e ? { minute: positionOf(e), out: e.sub_out?.name ? tx(e.sub_out.name) : "" } : null;
            })(),
          };
        };
        const ratedStarters = starters.map((s) => ratings.data?.find((r) => r.player_id === s.player_id)?.rating).filter((r): r is number => r != null);
        const avgTeamRating = ratedStarters.length ? ratedStarters.reduce((a, b) => a + b, 0) / ratedStarters.length : null;
        // Came-on substitutes for a club, for the bench sections and the
        // shareable card, even when the submitted lineup missed them.
        const subsOf = (clubId: string | null | undefined) => (events.data ?? [])
          .filter((e) => /sub/i.test(e.type) && e.team_id === clubId && e.player_id)
          .map((e) => ({
            number: String(e.player?.shirt_number ?? ""),
            name: tx(e.player?.name) ?? "",
            photo: e.player?.photo_url,
            sub: { minute: positionOf(e), out: e.sub_out?.name ? tx(e.sub_out.name) : "" },
          }));
        // The shareable card mirrors what is on screen: formation, pitch, coach and bench.
        const lineupShare = {
          ...shareData,
          possibleLineup: isPossible,
          lineups: (["home", "away"] as const).map((clubSide) => {
            const club = clubSide === "home" ? match.home : match.away;
            const shape = (clubSide === "home" ? match.home_formation : match.away_formation) ?? "4-3-3";
            const squad = displayLineups.filter((item) => item.team_id === club?.id);
            return { teamName: tx(club?.name) ?? "TBD", logo: club?.logo_url, formation: shape,
              rows: formationRows(shape).map((row) => row.map((slot) => squad.find((p) => p.is_starting && p.position_code === slot)).filter((p): p is (typeof squad)[number] => Boolean(p)).map(shortOf)),
              bench: [...squad.filter((p) => !p.is_starting).map(shortOf), ...subsOf(club?.id).filter((s) => !squad.some((p) => !p.is_starting && (tx(p.player?.name) ?? "") === s.name))] };
          }),
          lineup: {
            teamName: tx(team?.name) ?? "TBD",
            logo: team?.logo_url ?? null,
            formation: activeFormation,
            coach: (side === "home" ? coachNames.data?.home?.name : coachNames.data?.away?.name) ?? null,
            coachPhoto: (side === "home" ? coachNames.data?.home?.photo_url : coachNames.data?.away?.photo_url) ?? null,
            avgRating: avgTeamRating,
            rows: formationRows(activeFormation).map((row) =>
              row.map((slot) => starters.find((s) => s.position_code === slot)).filter((lu): lu is (typeof starters)[number] => lu !== undefined).map(shortOf)),
            startersList: starters.map(shortOf),
            bench: [...bench.map(shortOf), ...subsOf(team?.id).filter((s) => !bench.some((r) => (tx(r.player?.name) ?? "") === s.name))],
          },
        };
        return (
          <div key={side}>
            {rows.length > 0 && <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                {showPitch && (
                  <div data-no-gesture className="inline-flex shrink-0 rounded-lg border border-border bg-muted/60 p-0.5 text-[0.68rem]">
                    <button
                      type="button"
                      onClick={() => setLineupView("pitch")}
                      aria-pressed={lineupView === "pitch"}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold transition-colors ${lineupView === "pitch" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}
                    >
                      <LayoutGrid className="h-3.5 w-3.5" />
                      <span>{tx("Pitch")}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLineupView("list")}
                      aria-pressed={lineupView === "list"}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold transition-colors ${lineupView === "list" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}
                    >
                      <List className="h-3.5 w-3.5" />
                      <span>{tx("List")}</span>
                    </button>
                  </div>
                )}
                {avgTeamRating != null && <span className={`shrink-0 rounded px-2 py-0.5 text-[0.65rem] font-black ${ratingClass(avgTeamRating)}`} title={tx("Team average rating")}>{num(formatRating(avgTeamRating))}</span>}
                {!listOnlyLineup && <span className="shrink-0 rounded bg-muted px-2 py-0.5 text-[0.65rem] font-semibold">{num(activeFormation)}</span>}
              </div>
              <div className="shrink-0">
                <MatchShare data={lineupShare} mode="lineups" lineupStyle={renderPitch ? "pitch" : "list"} compact />
              </div>
            </div>}
            {renderPitch && (
              // Turf and markings live on a clipped layer so player cards (and the
              // goalkeeper's rating on the bottom row) are never cut off.
              <div className="relative mx-auto mb-4 aspect-[7/10] w-full max-w-lg px-2 pb-10 pt-6" data-lineup-pitch>
                <img src={lineupLogo.url} alt="" aria-hidden="true" className="pointer-events-none absolute bottom-3 right-3 z-10 h-7 w-7 object-contain opacity-60 [filter:brightness(0)_invert(1)]" />
                <span className="match-lineup-turf pointer-events-none absolute inset-0 overflow-hidden" />
                <span className="match-lineup-marking pointer-events-none absolute inset-2 border-2" />
                <span className="match-lineup-marking pointer-events-none absolute left-2 right-2 top-1/2 border-t-2" />
                <span className="match-lineup-marking pointer-events-none absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border-2" />
                <span className="match-lineup-marking pointer-events-none absolute left-1/2 top-2 h-12 w-32 -translate-x-1/2 border-2 border-t-0" />
                <span className="match-lineup-marking pointer-events-none absolute bottom-2 left-1/2 h-12 w-32 -translate-x-1/2 border-2 border-b-0" />
                <div className="relative flex h-full flex-col justify-between overflow-visible">
                {formationRows(activeFormation).map((row, ri) => (
                <div key={ri} className="relative grid min-h-0 flex-1 auto-cols-fr grid-flow-col items-center gap-1 py-2">
                    {row.map((slot) => {
                      const lu = starters.find((s) => s.position_code === slot);
                      if (!lu) return <div key={slot} />;
                      const marks = marksFor(lu.player_id);
                      const pitchRating = ratings.data?.find((item) => item.player_id === lu.player_id)?.rating;
                      const isTemp = Boolean(lu.player?.is_temporary);
                      const pitchBody = (
                        <>
                          <span className="relative mb-2 block h-11 w-11 overflow-visible">
                            <PlayerAvatar src={lu.player?.photo_url} name={lu.player?.name} temporary={isTemp} className={`h-11 w-11 ${isTemp ? "" : lu.player?.team_id && lu.player.team_id !== lu.team_id ? "border-2 border-primary" : "border-2"}`} />
                            {(lu.shirt_number ?? lu.player?.shirt_number) != null && (
                              <span className="absolute -left-1 -top-1 z-30 flex h-4 min-w-4 items-center justify-center rounded-full bg-background px-1 text-[0.6rem] font-black leading-none text-foreground shadow ring-1 ring-border">{num(lu.shirt_number ?? lu.player?.shirt_number ?? "")}</span>
                            )}
                            {(() => {
                              // Corner badges like the reference: goals top-right, assists right, cards bottom-right, substitution left.
                              const goals = marks.filter((t) => /goal/.test(t) && t !== "own_goal");
                              const own = marks.filter((t) => t === "own_goal");
                              const assists = marks.filter((t) => t === "assist");
                              const card = [...marks].reverse().find((t) => /yellow|red/.test(t));
                              const sub = marks.find((t) => /substitution/.test(t));
                              const dot = "absolute z-30 flex h-[18px] min-w-[18px] items-center justify-center gap-px rounded-full bg-background px-0.5 shadow ring-1 ring-border";
                              const count = (n: number) => n > 1 ? <span className="text-[0.5rem] font-black leading-none text-foreground">{num(n)}</span> : null;
                              return <>
                                {(goals.length > 0 || own.length > 0) && <span className={`${dot} -right-2 -top-1.5`}>{goals.length > 0 ? <EventArt type="goal" className="h-3 w-3" /> : <EventArt type="own_goal" className="h-3 w-3" />}{(goals.length || own.length) > 1 && <span className="ps-0.5 pe-0.5 text-[0.6rem] font-black leading-none text-foreground">{num(goals.length || own.length)}</span>}</span>}
                                {assists.length > 0 && <span className={`${dot} -right-3 top-1/2 -translate-y-1/2`}><span className="text-[0.55rem] leading-none">{hasEventArt("assist") ? <EventArt type="assist" className="h-3 w-3" /> : <span className="font-black text-foreground">A</span>}</span>{count(assists.length)}</span>}
                                {card && <span className={`${dot} bottom-0 -right-2`}><EventArt type={card} className="h-3 w-3" /></span>}
                                {sub && <span className={`${dot} -left-3 top-1/2 -translate-y-1/2`}><EventArt type={sub} className="h-3 w-3" /></span>}
                              </>;
                            })()}
                            {pitchRating != null && <span className={`absolute -bottom-1 -left-3 z-40 h-4 rounded-full px-1.5 text-[0.65rem] font-black leading-4 ${ratingClass(Number(pitchRating))}`}>{num(formatRating(pitchRating))}</span>}
                          </span>
                          <span className="line-clamp-2 h-7 w-full break-words px-0.5 text-[0.65rem] font-semibold leading-3.5 text-match-foreground">{pn(lu.player)}</span>
                        </>
                      );
                      return isTemp ? (
                        <button key={slot} type="button" onClick={() => setTempPlayer({ name: lu.player?.name ?? "", photo_url: lu.player?.photo_url ?? null, shirt_number: lu.shirt_number ?? lu.player?.shirt_number ?? null, position: lu.player?.position ?? null })} className="relative z-10 flex min-w-0 flex-col items-center overflow-visible text-center">
                          {pitchBody}
                        </button>
                      ) : (
                        <Link key={slot} to="/players/$id" params={{ id: lu.player_id }} className="relative z-10 flex min-w-0 flex-col items-center overflow-visible text-center">
                          {pitchBody}
                        </Link>
                      );
                    })}
                  </div>
                ))}
                </div>
              </div>
            )}
            {(() => {
              const list = renderPitch ? bench : rows;
              const startersList = renderPitch ? [] : list.filter((r) => r.is_starting);
              const benchList = renderPitch ? bench : list.filter((r) => !r.is_starting);
              const row = (lu: (typeof rows)[number]) => {
                 const rating = ratings.data?.find((item) => item.player_id === lu.player_id)?.rating;
                const marks = marksFor(lu.player_id);
                const isTemp = Boolean(lu.player?.is_temporary);
                const rowBody = (
                  <>
                    <span className="w-6 shrink-0 text-center text-xs font-bold tabular-nums text-muted-foreground">{num(lu.shirt_number ?? lu.player?.shirt_number ?? "")}</span>
                    <PlayerAvatar src={lu.player?.photo_url} name={lu.player?.name} temporary={isTemp} className="h-9 w-9" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-start text-sm font-semibold">{pn(lu.player)}</span>
                      <span className="block truncate text-start text-[0.65rem] text-muted-foreground">{tx(lu.player?.position && lu.player.position !== "Unknown" ? lu.player.position : (lu.position_code === "GK" ? "Goalkeeper" : (lu.is_starting ? "XI" : "")))}</span>
                    </span>
                    {marks.length > 0 && <span className="flex shrink-0 items-center gap-1">{marks.filter((t) => hasEventArt(t)).slice(0, 4).map((t, k) => <EventArt key={k} type={t} className="h-4 w-4" />)}</span>}
                    <span className="grid w-9 shrink-0 place-items-center">{rating != null ? <span className={`grid h-6 w-8 place-items-center rounded-md text-[0.7rem] font-black tabular-nums ${ratingClass(Number(rating))}`}>{num(formatRating(rating))}</span> : hasRatings ? <span className="text-[0.7rem] leading-none text-muted-foreground">—</span> : null}</span>
                  </>
                );
                return isTemp ? (
                  <button key={lu.id} type="button" onClick={() => setTempPlayer({ name: lu.player?.name ?? "", photo_url: lu.player?.photo_url ?? null, shirt_number: lu.shirt_number ?? lu.player?.shirt_number ?? null, position: lu.player?.position ?? null })} className="flex w-full items-center gap-3 border-t border-border py-2 first:border-0">
                    {rowBody}
                  </button>
                ) : (
                  <Link key={lu.id} to="/players/$id" params={{ id: lu.player_id }} className="flex items-center gap-3 border-t border-border py-2 first:border-0">
                    {rowBody}
                   </Link>
                );
              };
              // Substitutes who came on come straight from the match events so
              // they appear even when the submitted bench missed them: minute on
              // the left, number badge and original substitution art on the photo, rating
              // pill, name in green with the replaced player's name underneath.
              const subsIn = (events.data ?? []).filter((e) => /sub/i.test(e.type) && e.team_id === team?.id && e.player_id);
              const subIds = new Set(subsIn.map((e) => e.player_id as string));
              const restBench = benchList.filter((r) => !subIds.has(r.player_id));
              const subCard = (e: MatchEvent & { player: Player | null; team: Team | null; sub_out: { id: string; name: string } | null }) => {
                const rating = ratings.data?.find((item) => item.player_id === e.player_id)?.rating;
                const minute = positionOf(e);
                const isTemp = Boolean(e.player?.is_temporary);
                const subBody = (
                  <>
                    <span className="flex h-11 w-full items-start justify-center gap-2">
                      <span className="w-7 shrink-0 pt-3 text-end text-[0.65rem] font-bold tabular-nums text-muted-foreground">{minute}</span>
                      <span className="relative block h-9 w-9">
                        <PlayerAvatar src={e.player?.photo_url} name={e.player?.name} temporary={isTemp} className="h-9 w-9" />
                        <span className="absolute -left-1.5 -top-1 z-30 flex h-4 min-w-4 items-center justify-center rounded-full bg-background px-1 text-[0.6rem] font-black leading-none text-foreground shadow ring-1 ring-border">{num(e.player?.shirt_number ?? "")}</span>
                        <span className="absolute -left-2 top-3 z-30 flex h-4 w-4 items-center justify-center rounded-full bg-background shadow ring-1 ring-border"><EventArt type="substitution" className="h-3 w-3" /></span>
                        {(rating != null || hasRatings) && <span className={`absolute -left-3 -bottom-1 z-30 rounded px-1 text-[0.55rem] font-black leading-3 ${rating != null ? ratingClass(Number(rating)) : "bg-muted text-muted-foreground"}`}>{rating != null ? num(formatRating(rating)) : "–"}</span>}
                        {(() => {
                          // Goals, cards and assists a substitute collected after coming on.
                          const own = marksFor(e.player_id as string).filter((t) => !/sub/i.test(t));
                          return own.length > 0 ? <span className="absolute -right-3 -top-1 z-30 flex items-center gap-0.5 rounded-full bg-background px-0.5 shadow ring-1 ring-border">{own.slice(0, 3).map((t, k) => <EventArt key={k} type={t} className="h-3.5 w-3.5" />)}</span> : null;
                        })()}
                      </span>
                    </span>
                    <span className="line-clamp-2 w-full break-words text-[0.65rem] font-semibold leading-3.5 text-success">{pn(e.player)}</span>
                    {e.sub_out?.name && <span className="line-clamp-2 w-full break-words text-[0.6rem] leading-3.5 text-muted-foreground">{pn({ name: e.sub_out.name })}</span>}
                  </>
                );
                return isTemp ? (
                  <button key={e.id} type="button" onClick={() => setTempPlayer({ name: e.player?.name ?? "", photo_url: e.player?.photo_url ?? null, shirt_number: e.player?.shirt_number ?? null, position: e.player?.position ?? null })} className="flex min-w-0 flex-col items-center gap-0.5 px-2 py-2 text-center">
                    {subBody}
                  </button>
                ) : (
                  <Link key={e.id} to="/players/$id" params={{ id: e.player_id as string }} className="flex min-w-0 flex-col items-center gap-0.5 px-2 py-2 text-center">
                    {subBody}
                  </Link>
                );
              };
              return (
                <>
                  {startersList.length > 0 && (
                    <div className="mb-3 overflow-hidden rounded-2xl border border-border bg-card px-3">
                      <div className="border-b border-border py-2 text-[0.65rem] font-bold uppercase tracking-widest text-muted-foreground">
                        {tx("Starting XI")}{listOnlyLineup ? "" : ` · ${num(activeFormation)}`}
                      </div>
                      {startersList.map(row)}
                    </div>
                  )}
                  <TeamCoach coach={side === "home" ? coachNames.data?.home : coachNames.data?.away} />
                  {subsIn.length > 0 && (
                    <div className="mt-3">
                      <h4 className="mb-1 text-[0.65rem] font-bold uppercase tracking-widest text-muted-foreground">{tx("Substitutes")}</h4>
                      <div className="grid grid-cols-2 gap-y-1 sm:grid-cols-3">{subsIn.map(subCard)}</div>
                    </div>
                  )}
                  {restBench.length > 0 && (
                    <div className="mt-3 px-3">
                      <h4 className="mb-1 text-[0.65rem] font-bold uppercase tracking-widest text-muted-foreground">{tx("Bench")}</h4>
                      {restBench.map(row)}
                    </div>
                  )}
                </>
              );
            })()}
            {team?.id && <MatchMissingPlayers matchId={id} teamId={team.id} />}
            {rows.length === 0 && <p className="text-sm text-muted-foreground">{tx("No lineup posted.")}</p>}
          </div>
        );
      })}
      </div>
      {!match.hide_momentum && <MatchMomentum matchId={id} home={match.home} away={match.away} minutes={match.momentum_minutes ?? 90} events={(events.data ?? []).map((e) => ({ minute: e.minute, type: e.type, team_id: e.team_id }))} />}
      </div></LineupPortraits>;
          }
          if (panelTab === "stats" && !match.hide_stats) return <MatchStatsPanel rows={stats.data ?? []} status={match.status} home={match.home} away={match.away} />;
          if (panelTab === "previous") return <PreviousMatches home={match.home} away={match.away} currentId={match.id} />;
          if (panelTab === "standings" && hasStandings(match.competition)) return <MatchStandings competitionId={match.competition_id} season={match.season} liveTeamIds={isLive ? [match.home_team_id, match.away_team_id].filter(Boolean) as string[] : []} highlightIds={[match.home_team_id, match.away_team_id].filter(Boolean) as string[]} />;
          if (panelTab === "media" && !match.hide_media) return <div><h3 className="mb-3 font-bold">{tx("Videos & media")}</h3><div className="grid gap-3 sm:grid-cols-2">{media.data?.map((item) => <MediaCard key={item.id} url={item.url} title={tx(item.title) || tx("Open media")} source={item.source} home={{ name: match.home?.name, logo: match.home?.logo_url }} away={{ name: match.away?.name, logo: match.away?.logo_url }} score={match.home_score != null && match.away_score != null ? `${match.home_score} - ${match.away_score}` : null} />)}{media.data?.length === 0 && <p className="text-sm text-muted-foreground">{tx("No media posted.")}</p>}</div></div>;
          return null;
        }}
      />
      </SwipeTabGroup>
    </AppShell>
  );
}

function PreviousMatches(props: { home: Team | null; away: Team | null; currentId: string }) {
  return <PreviousMatchesInner {...props} />;
}

/**
 * Coach block under each lineup. A coach chosen for this specific match wins;
 * otherwise the club's current coach is shown as a fallback.
 */
function TeamCoach({ coach }: { coach?: { id: string; name: string; photo_url: string | null; nationality: string | null } | null }) {
  const tx = useTx();
  if (!coach) return null;
  return (
    <div className="mt-3">
      <h4 className="mb-1 text-[0.65rem] font-bold uppercase tracking-widest text-muted-foreground">{tx("Coach")}</h4>
      <Link to="/coaches/$id" params={{ id: coach.id }} className="flex items-center gap-3 py-2 hover:text-primary">
        <PlayerAvatar src={coach.photo_url} name={coach.name} className="h-9 w-9" />
        <span className="min-w-0 flex-1 truncate font-semibold">{tx(coach.name)}</span>
        <span className="shrink-0 text-xs text-muted-foreground">{tx(coach.nationality) ?? ""}</span>
      </Link>
    </div>
  );
}

/** Head-to-head: only earlier meetings between these two clubs, any competition. */
type PastRow = Match & {
  home: Pick<Team, "id" | "name" | "logo_url"> | null;
  away: Pick<Team, "id" | "name" | "logo_url"> | null;
  competition: { id: string; name: string; logo_url: string | null; country: string | null; country_code: string | null } | null;
};

/**
 * Matches tab: head-to-head by default, with a switch to either club's own
 * past matches, plus "at home" and "this competition" filters.
 */
function PreviousMatchesInner({ home, away, currentId }: {
  home: Team | null; away: Team | null; currentId: string;
}) {
  const tx = useTx();
  const num = useNum();
  const dates = useDates();
  const [mode, setMode] = useState<"home" | "h2h" | "away">("h2h");
  const homeId = home?.id ?? null;
  const awayId = away?.id ?? null;

  const q = useQuery({
    enabled: !!homeId || !!awayId,
    queryKey: ["match-history", homeId, awayId, currentId],
    queryFn: async () => {
      const ids = [homeId, awayId].filter(Boolean) as string[];
      const { data } = await supabase.from("matches")
        .select("*, home:home_team_id(id,name,logo_url), away:away_team_id(id,name,logo_url), competition:competition_id(id,name,logo_url,country,country_code)")
        .or(`home_team_id.in.(${ids.join(",")}),away_team_id.in.(${ids.join(",")})`)
        .neq("id", currentId)
        .in("status", ["ft", "aet", "pen", "awarded", "postponed", "cancelled"])
        .order("kickoff_at", { ascending: false }).limit(80);
      return (data ?? []) as unknown as PastRow[];
    },
  });
  const meetings = useQuery({
    enabled: !!homeId && !!awayId,
    queryKey: ["head-to-head", homeId, awayId, currentId],
    queryFn: async () => {
      const { data, error } = await supabase.from("matches")
        .select("*, home:home_team_id(id,name,logo_url), away:away_team_id(id,name,logo_url), competition:competition_id(id,name,logo_url,country,country_code)")
        .or(`and(home_team_id.eq.${homeId},away_team_id.eq.${awayId}),and(home_team_id.eq.${awayId},away_team_id.eq.${homeId})`)
        .neq("id", currentId)
        .in("status", ["ft", "aet", "pen", "awarded"]);
      if (error) throw error;
      return ((data ?? []) as unknown as PastRow[]).sort(compareTeamFixtures);
    },
  });

  if (!homeId && !awayId) return <p className="text-sm text-muted-foreground">{tx("Teams are needed to show matches.")}</p>;

  const focusId = mode === "away" ? awayId : homeId;
  const all = q.data ?? [];
  const h2h = meetings.data ?? [];
  const rows = mode === "h2h" ? h2h : all.filter((m) => !!focusId && (m.home_team_id === focusId || m.away_team_id === focusId));

  // Every completed meeting counts, independently of either club's history limit.
  const { homeWins, awayWins, draws } = headToHeadSummary(h2h, homeId ?? "");

  // Group the visible list by competition, keeping the newest-first order.
  const groups: { key: string; comp: PastRow["competition"]; list: PastRow[] }[] = [];
  for (const m of rows) {
    const key = m.competition_id;
    const existing = groups.find((g) => g.key === key);
    if (existing) existing.list.push(m);
    else groups.push({ key, comp: m.competition, list: [m] });
  }


  return (
    <div className="grid gap-4">
      {h2h.length > 0 && (
        <div className="rounded-2xl border border-border bg-card p-4 text-center">
          <h3 className="text-sm font-bold">{tx("Head-to-head")}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{num(h2h.length)} {tx("matches")}</p>
          <div className="mt-3 grid grid-cols-3 items-center gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <TeamCrest name={home?.name} logo={home?.logo_url} className="h-9 w-9 shrink-0" />
              <div className="min-w-0 text-start"><div className="text-xl font-black text-primary">{num(homeWins)}</div><div className="truncate text-xs">{tx(home?.name)}</div></div>
            </div>
            <div><div className="text-xl font-black text-muted-foreground">{num(draws)}</div><div className="text-[0.6rem] uppercase tracking-widest text-muted-foreground">{tx("Draws")}</div></div>
            <div className="flex min-w-0 items-center justify-end gap-2">
              <div className="min-w-0 text-end"><div className="text-xl font-black text-primary">{num(awayWins)}</div><div className="truncate text-xs">{tx(away?.name)}</div></div>
              <TeamCrest name={away?.name} logo={away?.logo_url} className="h-9 w-9 shrink-0" />
            </div>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-border bg-card p-4">
        <div className="grid grid-cols-3 gap-1 rounded-full bg-muted/60 p-1">
          {([["home", home], ["h2h", null], ["away", away]] as const).map(([key, team]) => (
            <button key={key} onClick={() => setMode(key)}
              className={`flex min-w-0 items-center justify-center gap-1.5 rounded-full px-2 py-2 text-xs font-bold ${mode === key ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
              {team ? <TeamCrest name={team.name} logo={team.logo_url} className="h-5 w-5 shrink-0" /> : null}
              {key === "h2h" ? tx("H2H") : <span className="truncate">{tx(team?.name) ?? "TBD"}</span>}
            </button>
          ))}
        </div>
      </div>

      {groups.map((group) => (
        <div key={group.key} className="overflow-hidden rounded-2xl border border-border bg-card">
          <div className="flex items-center gap-3 border-b border-border px-4 py-3">
            {group.comp?.logo_url ? <img src={group.comp.logo_url} alt="" className="h-7 w-7 shrink-0 object-contain" /> : <span className="h-7 w-7 shrink-0 rounded-full bg-muted" />}
            <div className="min-w-0">
              <div className="truncate text-sm font-bold">{tx(group.comp?.name) ?? tx("Competition")}</div>
              {group.comp?.country && <div className="flex items-center gap-1 text-[0.7rem] text-muted-foreground"><FlagIcon value={group.comp.country_code ?? group.comp.country} />{tx(group.comp.country)}</div>}
            </div>
          </div>
          <div>
            {group.list.map((m) => {
              const off = ["postponed", "cancelled"].includes(m.status);
              const winner = m.home_score != null && m.away_score != null ? (m.home_score > m.away_score ? "home" : m.away_score > m.home_score ? "away" : null) : null;
              return (
                <Link key={m.id} to="/matches/$id" params={{ id: m.id }} className="flex items-center gap-3 border-t border-border px-4 py-2.5 first:border-0 hover:bg-accent/50">
                  <span className="w-16 shrink-0 text-[0.7rem] leading-tight text-muted-foreground">
                    <span className={`block ${off ? "line-through" : ""}`}>{num(dates.kickoff(m.kickoff_at, m.kickoff_date))}</span>
                    <span className="block">{off ? "" : tx(STATUS_LABELS[m.status] ?? m.status)}</span>
                  </span>
                  <span className="min-w-0 flex-1 space-y-1">
                    {([["home", m.home, m.home_score] as const, ["away", m.away, m.away_score] as const]).map(([side, team, score]) => (
                      <span key={side} className="flex min-w-0 items-center gap-2">
                        <TeamCrest name={team?.name} logo={team?.logo_url} className="h-5 w-5 shrink-0" />
                        <span className={`min-w-0 flex-1 truncate text-sm ${winner === side ? "font-bold" : "text-muted-foreground"}`}>{tx(team?.name) ?? "TBD"}</span>
                        <span className={`shrink-0 text-sm tabular-nums ${winner === side ? "font-bold" : "text-muted-foreground"}`}>{score != null ? num(score) : ""}</span>
                      </span>
                    ))}
                    {off && <span className="block text-[0.7rem] font-semibold text-destructive">{tx(STATUS_LABELS[m.status] ?? m.status)}</span>}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
      {rows.length === 0 && <p className="text-sm text-muted-foreground">{tx("No matches to show with these filters.")}</p>}
    </div>
  );
}


/** League table for the match's competition, with the two clubs highlighted (live-tinted while playing). */
function MatchStandings({ competitionId, season, liveTeamIds, highlightIds }: { competitionId: string; season: string | null; liveTeamIds: string[]; highlightIds: string[] }) {
  const tx = useTx();
  const q = useQuery({
    queryKey: ["match-standings", competitionId, season],
    queryFn: async () => {
      let query = supabase.from("standings_rows").select("*, team:team_id(id,name,logo_url,short_name)").eq("competition_id", competitionId);
      if (season) query = query.eq("season", season);
      const { data } = await query.order("group_label", { ascending: true, nullsFirst: true }).order("sort_order");
      return (data ?? []) as unknown as PublicStandingRow[];
    },
  });
  const labels = useQuery({
    queryKey: ["match-standings-labels", competitionId, season],
    queryFn: async () => {
      let query = supabase.from("standings_position_labels").select("*").eq("competition_id", competitionId);
      if (season) query = query.eq("season", season);
      const { data } = await query;
      return data ?? [];
    },
  });
  if (!q.data?.length) return <EmptyState title={tx("No standings yet")} />;
  // Group competitions: show only the group(s) these two clubs are in.
  const myGroups = new Set(q.data.filter((r) => highlightIds.includes(r.team_id)).map((r) => r.group_label ?? null));
  const rows = myGroups.size ? q.data.filter((r) => myGroups.has(r.group_label ?? null)) : q.data;
  return <StandingsTable showCompetition rows={rows} labels={labels.data ?? []} highlightTeamIds={highlightIds} liveTeamIds={liveTeamIds} />;
}


function EventIcon({ type }: { type: string }) {
  return <EventArt type={type} className="h-5 w-5" />;
}

type TimelineEvent = MatchEvent & { player: Player | null; team: Team | null; sub_out: { id: string; name: string } | null; assister?: { id: string; name: string; photo_url: string | null } | null };
type TimelineEntry =
  | { kind: "divider"; key: string; label: string; score?: string }
  | { kind: "shootout"; key: string; kicks: TimelineEvent[] }
  | { kind: "event"; event: TimelineEvent; side: "home" | "away" };

/** Insert half-time and full-time dividers into an ordered event list. */
function timelineWithBreaks(events: TimelineEvent[], status: string, homeTeamId: string | null, halfMinutes = 45): TimelineEntry[] {
  const out: TimelineEntry[] = [];
  let htAdded = false;
  const isShootout = (type: string) => type === "shootout_goal" || type === "shootout_miss";
  const sideOf = (event: TimelineEvent) => (event.team_id && event.team_id !== homeTeamId ? "away" as const : "home" as const);
  for (const event of events) {
    if (isShootout(event.type)) continue;
    if (!htAdded && (event.minute ?? 0) > halfMinutes) {
      out.push({ kind: "divider", key: "ht", label: "HT" });
      htAdded = true;
    }
    out.push({ kind: "event", event, side: sideOf(event) });
  }
  // Shootout kicks sit in their own block after open play, in the order they were taken.
  const kicks = events.filter((event) => isShootout(event.type)).sort((x, y) => x.created_at.localeCompare(y.created_at));
  if (kicks.length > 0) out.push({ kind: "shootout", key: "pens", kicks });
  if (!["scheduled", "live", "ht"].includes(status)) out.push({ kind: "divider", key: "ft", label: "FT" });
  return out;
}
type StatRow = { id: string; label: string; home_value: string | number | null; away_value: string | number | null };

/** Colour-accented comparison bars for published match statistics. */
/** Stats shown at 0 (possession 50/50) once a match kicks off, until real numbers arrive. */
const STARTED_STAT_DEFAULTS: [string, string][] = [
  ["Ball possession", "50%"], ["Total shots", "0"], ["Shots on target", "0"], ["Corner kicks", "0"],
  ["Fouls", "0"], ["Offsides", "0"], ["Yellow cards", "0"], ["Red cards", "0"],
];

function MatchStatsPanel({ rows: published, status, home, away }: { rows: StatRow[]; status?: string | null; home?: Partial<Team> | null; away?: Partial<Team> | null }) {
  const tx = useTx();
  const num = useNum();
  // Bars take each club's own badge colour instead of a fixed blue/green pair.
  const homeAccent = useLogoAccent(home?.logo_url ?? null);
  const awayAccent = useLogoAccent(away?.logo_url ?? null);
  const homeColor = homeAccent?.color ?? "var(--primary)";
  const awayColor = awayAccent?.color ?? "var(--muted-foreground)";
  const rows: StatRow[] = published.length || !status || ["scheduled", "postponed", "cancelled"].includes(status)
    ? published
    : STARTED_STAT_DEFAULTS.map(([label, v]) => ({ id: `default-${label}`, label, home_value: v, away_value: v }));
  if (rows.length === 0) {
    return <div className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">{tx("No statistics published yet.")}</div>;
  }
  const val = (v: string | number | null) => {
    const n = Number(String(v ?? "").replace("%", ""));
    return Number.isFinite(n) ? Math.max(0, n) : 0;
  };
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3" style={{ background: `linear-gradient(90deg, color-mix(in oklab, ${homeColor} 16%, var(--card)) 0%, var(--card) 50%, color-mix(in oklab, ${awayColor} 16%, var(--card)) 100%)` }}>
        <div className="flex min-w-0 items-center gap-2">
          <TeamCrest name={home?.name} logo={home?.logo_url ?? null} className="h-6 w-6 shrink-0" />
          <span className="truncate text-xs font-bold">{tx(home?.short_name || home?.name || "")}</span>
        </div>
        <span className="text-[0.65rem] font-bold uppercase tracking-wide text-muted-foreground">{tx("Statistics")}</span>
        <div className="flex min-w-0 items-center justify-end gap-2">
          <span className="truncate text-xs font-bold">{tx(away?.short_name || away?.name || "")}</span>
          <TeamCrest name={away?.name} logo={away?.logo_url ?? null} className="h-6 w-6 shrink-0" />
        </div>
      </div>
      <div className="divide-y divide-border">
        {rows.map((item) => {
          const h = val(item.home_value);
          const a = val(item.away_value);
          const total = h + a;
          const hp = total > 0 ? (h / total) * 100 : 50;
          return (
            <div key={item.id} className="px-4 py-3">
              <div className="flex items-center justify-between text-sm">
                <strong style={h >= a ? { color: homeColor } : undefined} className={h >= a ? "" : "text-muted-foreground"}>{num(item.home_value)}</strong>
                <span className="text-xs font-semibold text-muted-foreground">{tx(item.label)}</span>
                <strong style={a >= h ? { color: awayColor } : undefined} className={a >= h ? "" : "text-muted-foreground"}>{num(item.away_value)}</strong>
              </div>
              <div className="mt-2 flex h-2 gap-1 overflow-hidden rounded-full">
                <div className="flex justify-end rounded-full" style={{ width: `${hp}%`, background: `color-mix(in oklab, ${homeColor} 18%, transparent)` }}>
                  <span className="h-full w-full rounded-full" style={{ background: `linear-gradient(270deg, ${homeColor} 0%, color-mix(in oklab, ${homeColor} 60%, transparent) 100%)` }} />
                </div>
                <div className="rounded-full" style={{ width: `${100 - hp}%`, background: `color-mix(in oklab, ${awayColor} 18%, transparent)` }}>
                  <span className="block h-full w-full rounded-full" style={{ background: `linear-gradient(90deg, ${awayColor} 0%, color-mix(in oklab, ${awayColor} 60%, transparent) 100%)` }} />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Stadium block on the match page, with a maps link when one is set. */
function MatchVenueCard({ venueId, venueName }: { venueId: string | null; venueName: string | null }) {
  const tx = useTx();
  const venue = useQuery({
    enabled: !!(venueId || venueName),
    queryKey: ["match-venue", venueId, venueName],
    queryFn: async () => {
      const base = supabase.from("venues").select("id,name,city,country,capacity,image_url,map_url");
      const { data } = venueId ? await base.eq("id", venueId).maybeSingle() : await base.eq("name", venueName!).maybeSingle();
      return data;
    },
  });
  const v = venue.data;
  if (!v) return null;
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="border-b border-border bg-muted/40 px-4 py-2.5 text-[0.7rem] font-bold uppercase tracking-widest text-muted-foreground">{tx("Stadium")}</div>
      {v.image_url && <img src={v.image_url} alt="" className="h-40 w-full object-cover" />}
      <Link to="/venues/$id" params={{ id: v.id }} className="flex items-center gap-3 px-4 py-3 hover:bg-accent">
        <MapPin className="h-5 w-5 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-bold">{tx(v.name)}</div>
          <div className="truncate text-xs text-muted-foreground">{[tx(v.city), tx(v.country)].filter(Boolean).join(", ")}</div>
        </div>
      </Link>
      {/* Directions always work: a saved map link wins, otherwise we search maps for the stadium. */}
      <a
        href={v.map_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([v.name, v.city, v.country].filter(Boolean).join(", "))}`}
        target="_blank"
        rel="noreferrer"
        className="flex items-center gap-3 border-t border-border px-4 py-3 text-sm font-bold text-primary hover:bg-accent"
      >
        <Navigation className="h-4 w-4" /> {tx("Directions to the stadium")}
      </a>
    </div>
  );
}
