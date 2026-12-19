import { getSeoInfo, seoHead } from "@/lib/seo-head";
import { ShareCardButton } from "@/components/share-image";
import { drawPlayerCard } from "@/lib/share-cards";
import { TeamCrest } from "@/components/team-crest";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Fragment, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SportsHeaderBackground } from "@/components/sports-header-background";
import { PlayerNotificationButton } from "@/components/player-notification-button";
import { SeasonMenu } from "@/components/season-menu";
import { useLogoAccent } from "@/lib/logo-accent";
import { MediaGallery } from "@/components/media-gallery";
import { AppShell, BackButton, EmptyState, LoadingSkeleton, SwipeTabGroup, SwipeTabPanels, SwipeTabs } from "@/components/app-shell";
import { ratingClass, supabase, formatKickoff, formatHeight, formatDob, type Player, type Team, type Match, type Transfer } from "@/lib/db";
import { FavoriteButton } from "@/hooks/use-favorites";
import { EventIcon } from "@/components/event-icon";
import { useHeightUnit } from "@/lib/units";
import { FlagIcon } from "@/components/flag";
import { useI18n } from "@/lib/i18n";
import { PlayerAvatar } from "@/components/player-avatar";
import { SocialLinksSection } from "@/components/social-links";
import { LinkedNews } from "@/components/linked-news";
import { formatMoney, useCurrency } from "@/lib/currency";
import { ArrowRight, CalendarClock, CalendarDays, CircleDollarSign, Hash, Ruler, Shirt, UserRound } from "lucide-react";
import { COUNTRIES } from "@/lib/countries";
import { useTx } from "@/lib/auto-translate";
import { useDates, useNum } from "@/lib/auto-translate";
import { fetchPlayerNationalTeams, findNationalTeamByCountry } from "@/lib/national";
import { isScheduledMove } from "@/lib/club-transfers";
import { playerClubMoves, type ClubMove } from "@/lib/player-club-moves";
import {
  computePlayerStats,
  isGoalkeeperPosition,
  playerMatchSeasons,
  playerRecentForm,
  type PlayerEventLite,
  type PlayerLineupLite,
} from "@/lib/player-stats";

export const Route = createFileRoute("/players/$id")({
  loader: ({ params }) => (typeof window === "undefined" ? getSeoInfo({ data: { kind: "player", id: params.id } }) : null),
  head: ({ params, loaderData }) => seoHead(loaderData, "Player — MaScores", `/players/${params.id}`),
  validateSearch: (search: Record<string, unknown>): { nt?: string } =>
    typeof search.nt === "string" ? { nt: search.nt } : {},
  component: PlayerPage,
});

type Tab = "details" | "matches" | "media" | "news";

type Comp = { id: string; slug: string; name: string; logo_url: string | null; country: string | null; country_code: string | null; sport: string | null };
type PlayerMatch = Match & { home: Team | null; away: Team | null; competition: Comp | null };
type PlayerMatchData = {
  rows: PlayerMatch[];
  events: PlayerEventLite[];
  ratings: Record<string, number>;
  benches: Record<string, boolean>;
  lineups: Record<string, PlayerLineupLite>;
};

function age(dob: string | null | undefined) {
  if (!dob) return null;
  const d = new Date(dob);
  const diff = Date.now() - d.getTime();
  return Math.floor(diff / (365.25 * 24 * 3600 * 1000));
}

function PlayerPage() {
  const tx = useTx();
  const num = useNum();
  const dates = useDates();
  const { id } = Route.useParams();
  const { nt } = Route.useSearch();
  const { t: tr, lang } = useI18n();
  const { currency } = useCurrency();
  const { heightUnit } = useHeightUnit();
  const [tab, setTab] = useState<Tab>("details");
  const [statsSeason, setStatsSeason] = useState<string | null>(null);

  const qc = useQueryClient();
  const followers = useQuery({ queryKey: ["player-followers", id], queryFn: async () => {
    const { data, error } = await supabase.rpc("player_follower_count", { _player_id: id });
    if (error) throw error;
    return data ?? 0;
  }});
  const q = useQuery({ queryKey: ["player", id], queryFn: async () => {
    const { data } = await supabase.from("players").select("*, team:team_id(id,name,logo_url)").eq("id", id).maybeSingle();
    return data as (Player & { team: Team | null }) | null;
  }});
  const transfers = useQuery({ queryKey: ["player-transfers", id], queryFn: async () => {
    const { data } = await supabase.from("transfers").select("*").eq("person_id", id).eq("person_type", "player")
      .order("moved_on", { ascending: false, nullsFirst: false });
    return (data ?? []) as Transfer[];
  }});
  const national = useQuery({ queryKey: ["player-national", id], queryFn: () => fetchPlayerNationalTeams(id) });
  /** Opened from a national squad: keep that squad's photo and shirt number. */
  const callUp = nt ? national.data?.find((c) => c.team_id === nt) ?? null : null;
  const countryTeam = useQuery({
    enabled: !!q.data?.nationality || !!q.data?.nationality_code,
    queryKey: ["country-team", q.data?.nationality_code ?? q.data?.nationality],
    queryFn: () => findNationalTeamByCountry(q.data?.nationality, q.data?.nationality_code),
  });
  const matches = useQuery({ enabled: !!q.data, queryKey: ["player-matches", id], queryFn: async () => {
    const { data: lineups } = await supabase.from("match_lineups").select("match_id,team_id,is_starting").eq("player_id", id);
    const ids = [...new Set((lineups ?? []).map((l) => l.match_id))];
    if (!ids.length) {
      return {
        rows: [],
        events: [],
        ratings: {} as Record<string, number>,
        benches: {} as Record<string, boolean>,
        lineups: {} as Record<string, PlayerLineupLite>,
      };
    }
    const [{ data }, { data: events }, { data: ratings }] = await Promise.all([
      supabase.from("matches")
        .select("*, home:home_team_id(id,name,logo_url,is_national), away:away_team_id(id,name,logo_url,is_national), competition:competition_id(id,slug,name,logo_url,country,country_code,sport)")
        .in("id", ids).order("kickoff_at", { ascending: false }),
      supabase.from("match_events").select("match_id,type,minute,player_id,assist_player_id,sub_out_player_id").in("match_id", ids),
      supabase.from("player_ratings").select("match_id,rating").eq("player_id", id).in("match_id", ids),
    ]);
    const lineupMap: Record<string, PlayerLineupLite> = {};
    for (const l of lineups ?? []) {
      if (l.match_id) lineupMap[l.match_id] = { match_id: l.match_id, team_id: l.team_id ?? null, is_starting: Boolean(l.is_starting) };
    }
    return {
      rows: (data ?? []) as unknown as PlayerMatch[],
      events: (events ?? []).filter((e) => e.player_id === id || e.assist_player_id === id || e.sub_out_player_id === id) as PlayerEventLite[],
      ratings: Object.fromEntries((ratings ?? []).filter((r) => r.match_id).map((r) => [r.match_id as string, Number(r.rating)])) as Record<string, number>,
      benches: Object.fromEntries((lineups ?? []).filter((l) => l.match_id && l.is_starting === false).map((l) => [l.match_id as string, true])) as Record<string, boolean>,
      lineups: lineupMap,
    };
  }});
  const transferClubs = useQuery({
    enabled: (transfers.data?.length ?? 0) > 0,
    queryKey: ["player-transfer-clubs", id, transfers.data?.length ?? 0],
    queryFn: async () => {
      const names = [...new Set((transfers.data ?? []).flatMap((row) => [row.from_club, row.to_club]).filter((name): name is string => Boolean(name)))];
      if (names.length === 0) return [];
      const { data } = await supabase.from("teams").select("id,name,logo_url,is_temporary").in("name", names);
      return (data ?? []) as Pick<Team, "id" | "name" | "logo_url" | "is_temporary">[];
    },
  });

  const headerAccent = useLogoAccent(q.data?.team?.logo_url);
  const matchRows = matches.data?.rows ?? [];
  const matchSeasons = useMemo(() => playerMatchSeasons(matchRows), [matchRows]);
  const seasonOptions = useMemo(() => (matchSeasons.length > 1 ? ["all", ...matchSeasons] : matchSeasons), [matchSeasons]);
  const activeStatsSeason = statsSeason && seasonOptions.includes(statsSeason) ? statsSeason : (matchSeasons[0] ?? "all");
  const seasonStats = useMemo(
    () => computePlayerStats({
      playerId: id,
      matches: matchRows,
      lineups: matches.data?.lineups ?? {},
      events: matches.data?.events ?? [],
      ratings: matches.data?.ratings ?? {},
      seasonFilter: activeStatsSeason,
      fallbackTeamId: q.data?.team_id ?? null,
    }),
    [id, matchRows, matches.data, activeStatsSeason, q.data?.team_id],
  );
  const recentForm = useMemo(
    () => playerRecentForm({
      playerId: id,
      matches: matchRows,
      lineups: matches.data?.lineups ?? {},
      events: matches.data?.events ?? [],
      ratings: matches.data?.ratings ?? {},
      fallbackTeamId: q.data?.team_id ?? null,
      limit: 6,
    }),
    [id, matchRows, matches.data, q.data?.team_id],
  );

  if (q.isLoading) return <AppShell><LoadingSkeleton /></AppShell>;
  if (!q.data) return <AppShell><EmptyState title={tx("Player not found")} /></AppShell>;
  const p = q.data;
  const nat = p.nationality_code ?? p.nationality;
  const followerCount = followers.data ?? 0;
  const isGk = isGoalkeeperPosition(p.position);
  const notAvailable = lang === "ar" ? "غير متاح" : "Not available";
  const country = COUNTRIES.find((item) => item.code === p.nationality_code?.toUpperCase());
  const nationalityName = (lang === "ar" ? country?.nameAr : country?.name) ?? tx(p.nationality) ?? notAvailable;
  const heightValue = p.height_cm ? formatHeight(p.height_cm, heightUnit) : notAvailable;
  const marketValue = p.market_value ? formatMoney(p.market_value, currency) : notAvailable;

  return (
    <AppShell>
      <div className="sports-header club-profile-header relative -mx-4 mb-4 px-4 sm:-mx-6 sm:px-6">
      <SportsHeaderBackground start={headerAccent?.color} />
      <div className="relative flex h-10 items-center justify-between">
        <BackButton iconOnly className="text-match-foreground" />
        <div data-no-gesture className="relative z-10 flex items-center gap-1 [&_button]:border-0 [&_button]:bg-transparent [&_button]:text-current">
          <ShareCardButton iconOnly title={tx(p.name)} label={lang === "ar" ? "مشاركة اللاعب" : "Share player"} render={() => drawPlayerCard({ name: tx(p.name), photo: callUp?.photo_url ?? p.photo_url, club: p.team ? tx(p.team.name) : tr("player.freeAgent"), clubLogo: p.team?.logo_url, shirt: (callUp?.shirt_number ?? p.shirt_number) != null ? num(String(callUp?.shirt_number ?? p.shirt_number)) : notAvailable, position: tx(p.position) ?? notAvailable, rtl: lang === "ar", facts: [
            { label: tx("Nationality"), value: nationalityName },
            { label: tx("Position"), value: tx(p.position) ?? notAvailable },
            { label: tx("Age"), value: p.dob && age(p.dob) != null ? num(age(p.dob)!) : notAvailable },
            { label: tx("Height"), value: heightValue },
            { label: tx("Shirt number"), value: (callUp?.shirt_number ?? p.shirt_number) != null ? num(String(callUp?.shirt_number ?? p.shirt_number)) : notAvailable },
            { label: tx("Market value"), value: marketValue },
          ] })} />
          <PlayerNotificationButton playerId={p.id} />
          <FavoriteButton kind="player" id={p.id} size="md" onFavoriteChange={(active) => {
            void qc.cancelQueries({ queryKey: ["player-followers", id] });
            qc.setQueryData<number>(["player-followers", id], (c) => Math.max(0, (c ?? 0) + (active ? 1 : -1)));
          }} onFavoriteSaved={() => { void qc.invalidateQueries({ queryKey: ["player-followers", id] }); }} />
        </div>
      </div>
      <div className="relative flex items-center gap-3 py-3">
        <PlayerAvatar src={callUp?.photo_url ?? p.photo_url} name={p.name} size="md" className="shrink-0" />
        <div className="min-w-0 flex-1">
          <h1 className="profile-title">{tx(p.name)}</h1>
          {p.team ? (
            <Link to="/teams/$id" params={{ id: p.team.id }} className="mt-0.5 inline-flex min-w-0 max-w-full items-center gap-1.5 text-[0.75rem] font-medium opacity-90">
              <TeamCrest name={p.team.name} logo={p.team.logo_url} className="h-4 w-4 shrink-0" />
              <span className="truncate">{tx(p.team.name)}</span>
            </Link>
          ) : <div className="mt-0.5 text-[0.75rem] font-medium opacity-80">{tr("player.freeAgent")}</div>}
        </div>
        <div className="sports-header-chip w-16 shrink-0 rounded-lg px-1.5 py-2 text-center">
          <div className="text-xs font-semibold leading-none tabular-nums">{num(followerCount >= 1000 ? `${(followerCount / 1000).toFixed(1)}K` : followerCount)}</div>
          <div className="mt-1 text-[0.6rem] leading-tight opacity-70">{tx(followerCount === 1 ? "Follower" : "Followers")}</div>
        </div>
      </div>
        {(national.data?.length ?? 0) > 0 && (
           <div className="relative flex flex-wrap gap-1.5 pb-3">
            {national.data!.map((call) => call.team ? (
              <Link key={call.id} to="/teams/$id" params={{ id: call.team.id }}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-[0.65rem] font-semibold text-foreground hover:border-primary">
                <FlagIcon value={call.team.country_code ?? call.team.country} size="sm" />
                <span className="truncate">{tx(call.team.name)}</span>
                <span className="text-muted-foreground">{tx("National team")}{call.shirt_number != null ? ` · #${call.shirt_number}` : ""}</span>
              </Link>
            ) : null)}
          </div>
        )}
      </div>

      <SwipeTabGroup tabs={["details", "matches", "media", "news"] as const} value={tab} onChange={setTab}>
      <div className="mb-4 border-b border-border">
      <SwipeTabs tabs={["details", "matches", "media", "news"] as const} value={tab} onChange={setTab} indicatorClassName="bg-foreground" indicatorInset={12} className="gap-1 text-[0.85rem]">
        {(["details", "matches", "media", "news"] as const).map((k) => (
           <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`relative whitespace-nowrap px-4 pb-2.5 pt-2 font-semibold transition-colors duration-200 ${tab === k ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
            {tr(`tab.${k}`)}
          </button>
        ))}
      </SwipeTabs>
      </div>

      <SwipeTabPanels
        renderPanel={(panelTab: "details" | "matches" | "media" | "news") => {
          if (panelTab === "details") {
            return (
        <div className="space-y-5">
          <section className="overflow-hidden rounded-3xl border border-border/80 bg-card shadow-xs">
            <div className="flex items-center gap-2 border-b border-border/70 px-4 py-3"><UserRound className="h-4 w-4 text-primary" /><h2 className="text-xs font-black uppercase tracking-[0.16em]">{tx("Player profile")}</h2></div>
            <div className="p-3 sm:p-4">
              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border/80 bg-border/70 sm:grid-cols-3">
                {countryTeam.data ? (
                  <Link to="/teams/$id" params={{ id: countryTeam.data.id }} className="group flex min-h-28 flex-col justify-between bg-card p-4 transition hover:bg-primary/5">
                    <span className="flex items-center justify-between gap-2"><span className="flex items-center gap-2 text-[0.62rem] font-black uppercase tracking-[0.14em] text-muted-foreground"><FlagIcon value={nat} size="sm" className="!h-5 !w-5 rounded-full object-cover" />{tx("Nationality")}</span><ArrowRight className="h-3.5 w-3.5 text-primary transition group-hover:translate-x-0.5 rtl:rotate-180" /></span>
                    <span className="mt-3 break-words text-base font-black leading-tight tracking-tight text-foreground">{nationalityName}</span>
                  </Link>
                ) : <Stat label={tx("Nationality")} value={nationalityName} icon={<FlagIcon value={nat} size="sm" className="!h-5 !w-5 rounded-full object-cover" />} />}
                <Stat label={tx("Age")} value={p.dob && age(p.dob) != null ? `${num(age(p.dob)!)} ${tx("yrs") ?? "yrs"}` : notAvailable} hint={p.dob ? num(dates.dob(p.dob)) : undefined} icon={<CalendarDays className="h-4 w-4" />} />
                <Stat label={tx("Height")} value={heightValue} icon={<Ruler className="h-4 w-4" />} />
                <Stat label={tx("Position")} value={tx(p.position) ?? notAvailable} icon={<Shirt className="h-4 w-4" />} />
                <Stat label={tx("Shirt number")} value={p.shirt_number != null ? `#${num(String(p.shirt_number))}` : notAvailable} icon={<Hash className="h-4 w-4" />} />
                <Stat label={tx("Market value")} value={marketValue} icon={<CircleDollarSign className="h-4 w-4" />} />
              </dl>
            </div>
          </section>

          {seasonStats.appearances > 0 && (
            <section className="overflow-hidden rounded-2xl border border-border bg-card p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{tx("Season stats")}</h2>
                {seasonOptions.length > 0 && (
                  <SeasonMenu
                    seasons={seasonOptions}
                    value={activeStatsSeason}
                    onChange={setStatsSeason}
                    formatValue={(v) => (v === "all" ? (tx("All seasons") ?? "All seasons") : v)}
                  />
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                <MetricCard
                  label={tx("Matches")}
                  value={num(String(seasonStats.appearances))}
                  sub={`${num(String(seasonStats.starts))} ${tx("Started")}`}
                />
                {isGk ? (
                  <MetricCard label={tx("Clean sheets")} value={num(String(seasonStats.cleanSheets))} accent />
                ) : (
                  <MetricCard label={tx("Goals")} value={num(String(seasonStats.goals))} accent />
                )}
                <MetricCard label={tx("Assists")} value={num(String(seasonStats.assists))} />
                <MetricCard label={tx("Minutes")} value={`${num(String(seasonStats.minutes))}'`} />
                <div className="col-span-2 flex flex-col items-center justify-center rounded-xl border border-border/80 bg-background/70 px-3 py-2.5 text-center sm:col-span-1">
                  <div className="text-[0.65rem] font-semibold uppercase tracking-wide text-muted-foreground">{tx("Avg rating")}</div>
                  <div className="mt-1">
                    {seasonStats.averageRating != null ? (
                      <span className={`inline-block rounded-lg px-2.5 py-0.5 text-sm font-black tabular-nums ${ratingClass(seasonStats.averageRating)}`}>
                        {num(seasonStats.averageRating.toFixed(2))}
                      </span>
                    ) : (
                      <span className="text-base font-black text-muted-foreground">—</span>
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}

          {recentForm.length > 0 && (
            <section className="overflow-hidden rounded-2xl border border-border bg-card p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{tx("Recent form & ratings")}</h2>
                <button type="button" onClick={() => setTab("matches")} className="text-xs font-semibold text-primary hover:underline">
                  {tx("All matches")}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {recentForm.map((item) => (
                  <Link
                    key={item.match.id}
                    to="/matches/$id"
                    params={{ id: item.match.id }}
                    className="flex flex-col items-center gap-1.5 rounded-xl border border-border/80 bg-background/70 px-2 py-2.5 text-center transition-colors hover:border-primary/50 hover:bg-accent/35"
                  >
                    <TeamCrest name={item.opponent?.name} logo={item.opponent?.logo_url} className="h-7 w-7" />
                    <span className="w-full truncate text-[0.65rem] font-semibold text-muted-foreground">
                      {tx(item.opponent?.name) ?? "—"}
                    </span>
                    {item.rating != null ? (
                      <span className={`!grid !h-7 !w-9 !min-w-9 !place-items-center !rounded-lg !p-0 text-[0.7rem] font-black tabular-nums shadow-sm ring-2 ring-background ${ratingClass(item.rating)}`}>
                        {num(item.rating.toFixed(1))}
                      </span>
                    ) : (
                      <span className="rounded-md bg-muted px-2 py-0.5 text-[0.65rem] font-bold text-muted-foreground">
                        {item.outcome ?? "—"}
                      </span>
                    )}
                    {(item.goals > 0 || item.assists > 0) && (
                      <span className="flex items-center gap-1 text-[0.6rem] font-bold text-foreground">
                        {item.goals > 0 && <span className="inline-flex items-center gap-0.5"><EventIcon type="goal" className="h-3 w-3" />{item.goals > 1 ? num(String(item.goals)) : ""}</span>}
                        {item.assists > 0 && <span className="inline-flex items-center gap-0.5"><EventIcon type="assist" className="h-3 w-3" />{item.assists > 1 ? num(String(item.assists)) : ""}</span>}
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            </section>
          )}



          <section>
            <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">{tx("Career & transfer timeline")}</h2>
            {transfers.data && transfers.data.length > 0 ? (
              <div className="relative space-y-3 ps-5">
                <span aria-hidden="true" className="absolute bottom-4 start-[7px] top-4 w-0.5 rounded-full bg-border" />
                {transfers.data.map((r, idx) => {
                  const from = transferClubs.data?.find((team) => team.name === r.from_club);
                  const to = transferClubs.data?.find((team) => team.name === r.to_club);
                  const loanish = /loan/i.test(r.transfer_type ?? "");
                  const deal = r.transfer_type ?? "Transfer";
                  const scheduled = isScheduledMove(r.moved_on);
                  const dateText = r.moved_on ? num(dates.date(r.moved_on, { day: "numeric", month: "short", year: "numeric" })) : r.season ? num(r.season) : "";
                  const nodeTone = idx === 0 ? "bg-primary ring-4 ring-primary/15" : loanish ? "bg-warning" : "bg-muted-foreground/50";
                  const inner = (
                    <div className="flex items-center gap-3 p-3.5">
                      <TeamCrest name={to?.name ?? r.to_club} logo={to?.logo_url ?? r.to_club_logo_url ?? null} className="h-10 w-10 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-foreground">{tx(r.to_club) ?? tr("player.freeAgent")}</span>
                          <span className={`rounded-full px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider ${loanish ? "bg-warning/15 text-warning-foreground dark:text-warning" : "bg-primary/12 text-primary"}`}>
                            {tx(deal)}
                          </span>
                        </div>
                        {r.from_club && (
                          <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                            <span>{tx("From")}</span>
                            <TeamCrest name={from?.name ?? r.from_club} logo={from?.logo_url ?? r.from_club_logo_url ?? null} className="h-4 w-4 shrink-0" rounded="rounded" />
                            <span className="truncate font-medium text-foreground/80">{tx(r.from_club)}</span>
                            <ArrowRight className="h-3 w-3 shrink-0 text-primary rtl:rotate-180" />
                          </div>
                        )}
                        {dateText && (
                          <div className="mt-1 inline-flex items-center gap-1 text-[0.68rem] tabular-nums text-muted-foreground">
                            {scheduled && <CalendarClock className="h-3 w-3 text-warning-foreground dark:text-warning" />}
                            <span>{scheduled ? `${tx("Scheduled")} · ${dateText}` : dateText}</span>
                          </div>
                        )}
                      </div>
                      <div className="shrink-0 text-end">
                        <div className="text-xs font-bold tabular-nums text-foreground">
                          {r.fee ? tx(r.fee) : loanish ? tx("Loan") : tx("Free")}
                        </div>
                      </div>
                    </div>
                  );
                  const cls = "block overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-primary/40 hover:bg-accent/35";
                  return (
                    <div key={r.id} className="relative">
                      <span aria-hidden="true" className={`absolute -start-[17px] top-5 h-2.5 w-2.5 rounded-full ${nodeTone}`} />
                      {to && !to.is_temporary
                        ? <Link to="/teams/$id" params={{ id: to.id }} className={cls}>{inner}</Link>
                        : <div className={cls}>{inner}</div>}
                    </div>
                  );
                })}
              </div>
            ) : <EmptyState title={tx("No transfers recorded")} />}
          </section>

          <div><SocialLinksSection value={p.social_links} /></div>
        </div>
            );
          }
          if (panelTab === "matches") {
            return (matches.data?.rows.length ?? 0) > 0
              ? <PlayerMatches data={matches.data!} playerId={id} playerTeamId={p.team_id ?? null} transfers={transfers.data ?? []} />
              : <EmptyState title={tx("No matches yet")} />;
          }
          if (panelTab === "media") {
            return (p.media_urls?.length ?? 0) > 0
              ? <MediaGallery urls={p.media_urls} />
              : <EmptyState title={tx("No media yet")} />;
          }
          if (panelTab === "news") return <LinkedNews kind="player" id={p.id} />;
          return null;
        }}
      />
      </SwipeTabGroup>
    </AppShell>
  );
}

function Stat({ label, value, icon, hint }: { label: string; value: string; icon?: React.ReactNode; hint?: string }) {
  return <div className="flex min-h-28 min-w-0 flex-col justify-between bg-card p-4 transition hover:bg-muted/25">
    <div className="flex items-center gap-2 text-[0.6rem] font-black uppercase tracking-[0.14em] text-muted-foreground"><span className="grid h-5 w-5 shrink-0 place-items-center text-primary">{icon}</span><span>{label}</span></div>
    <div className="mt-3 min-w-0"><div className="break-words text-base font-black leading-tight tracking-tight text-foreground">{value}</div>{hint && <div className="mt-1 text-[0.65rem] leading-snug text-muted-foreground">{hint}</div>}</div>
  </div>;
}

function MetricCard({ label, value, sub, accent = false }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-border/80 bg-background/70 px-3 py-2.5 text-center">
      <div className="truncate text-[0.65rem] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={`mt-0.5 text-lg font-black leading-tight tabular-nums ${accent ? "text-primary" : "text-foreground"}`}>{value}</div>
      {sub && <div className="mt-0.5 truncate text-[0.62rem] text-muted-foreground">{sub}</div>}
    </div>
  );
}

const STATUS_SHORT: Record<string, string> = { ft: "FT", aet: "AET", pen: "PEN", awarded: "AWD", postponed: "PST", cancelled: "CAN", interrupted: "INT" };

function PlayerMatches({ data, playerId, playerTeamId, transfers }: { data: PlayerMatchData; playerId: string; playerTeamId: string | null; transfers: Transfer[] }) {
  const tx = useTx();
  const num = useNum();
  const dates = useDates();
  const [comp, setComp] = useState<string>("all");

  const comps = [...new Map(data.rows.filter((m) => m.competition).map((m) => [m.competition!.id, m.competition!])).values()];
  const rows = comp === "all" ? data.rows : data.rows.filter((m) => m.competition?.id === comp);

  // consecutive groups by competition, preserving date order
  // A club change always starts a new block, so the transfer divider sits between the two clubs' matches.
  const moves = playerClubMoves(rows, data.lineups);
  const clubs = new Map(rows.flatMap((m) => [m.home, m.away]).filter((t): t is Team => !!t).map((t) => [t.id, t]));
  const groups: { comp: Comp | null; matches: PlayerMatch[]; move: ClubMove | null }[] = [];
  for (const m of rows) {
    const last = groups[groups.length - 1];
    const move = moves.get(m.id) ?? null;
    if (!move && last && last.comp?.id === (m.competition?.id ?? null)) last.matches.push(m);
    else groups.push({ comp: m.competition ?? null, matches: [m], move });
  }
  const moveDate = (move: ClubMove) => {
    const name = clubs.get(move.to)?.name?.trim().toLowerCase();
    const row = name ? transfers.find((t) => t.moved_on && t.to_club?.trim().toLowerCase() === name) : undefined;
    return row?.moved_on ? num(dates.date(row.moved_on, { day: "numeric", month: "short", year: "numeric" })) : null;
  };

  return (
    <div className="space-y-3">
      <SeasonMenu label="Competition" seasons={["all", ...comps.map((c) => c.id)]} value={comp} onChange={setComp} className="min-w-0 max-w-full"
        formatValue={(v) => v === "all" ? (tx("All competitions") ?? "All competitions") : (tx(comps.find((c) => c.id === v)?.name) ?? "")}
        renderIcon={(v) => { const url = comps.find((c) => c.id === v)?.logo_url; return url ? <img src={url} alt="" className="h-5 w-5 shrink-0 object-contain" /> : null; }} />

      {groups.map((g, gi) => (
        <Fragment key={`${g.comp?.id ?? "none"}-${gi}`}>
        {g.move && (
          <div role="separator" aria-label={tx("Transfer") ?? "Transfer"} className="grid grid-cols-[minmax(0.75rem,1fr)_auto_minmax(0.75rem,1fr)] items-center gap-2 py-1">
            <span className="h-px bg-border" />
            <span className="grid min-w-0 max-w-[17rem] grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[0.68rem] font-bold shadow-xs">
              <TeamCrest name={clubs.get(g.move.from)?.name} logo={clubs.get(g.move.from)?.logo_url} className="h-4 w-4 shrink-0" rounded="rounded-full" />
              <span className="truncate text-muted-foreground">{tx(clubs.get(g.move.from)?.name) ?? ""}</span>
              <span className="flex items-center gap-1.5"><ArrowRight className="h-3.5 w-3.5 shrink-0 text-primary rtl:rotate-180" /><TeamCrest name={clubs.get(g.move.to)?.name} logo={clubs.get(g.move.to)?.logo_url} className="h-4 w-4 shrink-0" rounded="rounded-full" /></span>
              <span className="truncate">{tx(clubs.get(g.move.to)?.name) ?? ""}</span>
              {moveDate(g.move) && <span className="col-span-4 text-center text-[0.6rem] font-semibold text-muted-foreground">{tx("Transfer")} · {moveDate(g.move)}</span>}
            </span>
            <span className="h-px bg-border" />
          </div>
        )}
        <section className="overflow-hidden rounded-2xl border border-border bg-card">
          <div className="flex items-center gap-2 px-3 py-2">
            <TeamCrest name={g.comp?.name} logo={g.comp?.logo_url} className="h-6 w-6" rounded="rounded-full" />
            <div className="min-w-0">
              <div className="truncate text-[0.8rem] font-bold">{tx(g.comp?.name) ?? tx("Matches")}</div>
              <div className="flex items-center gap-1 text-[0.65rem] text-muted-foreground">
                <FlagIcon value={g.comp?.country_code ?? g.comp?.country} size="sm" />
                <span className="truncate">{tx(g.comp?.country) ?? ""}</span>
              </div>
            </div>
          </div>
          <div className="divide-y divide-border">
            {g.matches.map((m) => {
              const evs = data.events.filter((e) => e.match_id === m.id);
              const goals = evs.filter((e) => e.player_id === playerId && (e.type === "goal" || e.type === "penalty_goal")).length;
              const assists = evs.filter((e) => e.assist_player_id === playerId).length;
              const yellow = evs.some((e) => e.player_id === playerId && (e.type === "yellow" || e.type === "yellow_card"));
              const red = evs.some((e) => e.player_id === playerId && (e.type === "red" || e.type === "red_card" || e.type === "second_yellow"));
              const rating = data.ratings[m.id];
              const sideId = data.lineups[m.id]?.team_id ?? playerTeamId;
              const isHome = sideId && m.home_team_id === sideId;
              const isAway = sideId && m.away_team_id === sideId;
              return (
                <Link key={m.id} to="/matches/$id" params={{ id: m.id }} className="flex items-center gap-2.5 px-3 py-2 hover:bg-accent">
                  <div className="w-11 shrink-0 text-center text-[0.6rem] leading-tight text-muted-foreground">
                    {["live", "ht"].includes(m.status) ? (
                      <span className="font-bold text-primary">{m.status === "live" ? "LIVE" : "HT"}</span>
                    ) : ["postponed", "cancelled", "interrupted"].includes(m.status) ? (
                      <span className="block font-semibold">{tx(STATUS_SHORT[m.status] ?? "")}</span>
                    ) : (
                      <>
                        <div className="tabular-nums">{m.kickoff_at ? num(dates.date(m.kickoff_at, { day: "2-digit", month: "2-digit", year: "2-digit" })) : "—"}</div>
                        {["ft", "aet", "pen", "awarded"].includes(m.status)
                          ? <div className="font-semibold uppercase">{STATUS_SHORT[m.status]}</div>
                          : m.kickoff_at
                            ? <div className="tabular-nums">{num(dates.time(m.kickoff_at))}</div>
                            : null}
                      </>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <TeamLine team={m.home} dim={!!isAway} />
                    <TeamLine team={m.away} dim={!!isHome} />
                  </div>
                  <div className="flex w-11 shrink-0 items-center justify-end gap-0.5 text-[0.65rem]">
                    {goals > 0 && <span className="flex items-center gap-0.5"><EventIcon type="goal" className="h-3.5 w-3.5" />{goals > 1 ? num(String(goals)) : ""}</span>}
                    {assists > 0 && <EventIcon type="assist" className="h-3.5 w-3.5" />}
                    {yellow && <EventIcon type="yellow" className="h-3.5 w-3.5" />}
                    {red && <EventIcon type="red" className="h-3.5 w-3.5" />}
                  </div>
                  <div className="w-5 shrink-0 text-right text-[0.8rem] font-bold leading-tight tabular-nums">
                    <div className={isAway ? "text-muted-foreground" : ""}>{m.home_score != null ? num(String(m.home_score)) : ""}</div>
                    <div className={isHome ? "text-muted-foreground" : ""}>{m.away_score != null ? num(String(m.away_score)) : ""}</div>
                  </div>
                  <div className="flex w-12 shrink-0 justify-end text-[0.7rem] font-bold">
                    {rating != null ? <span className={`${ratingClass(rating)} !grid !h-7 !w-9 !min-w-9 !place-items-center !rounded-lg !p-0 text-center text-[0.7rem] shadow-sm ring-2 ring-background`}>{num(rating.toFixed(1))}</span>
                      : data.benches[m.id] ? <BenchIcon className="h-4 w-6 text-muted-foreground" />
                      : <span className="font-semibold text-muted-foreground">{tx("N/A")}</span>}
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
        </Fragment>
      ))}
    </div>
  );
}

function BenchIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M3.5 6h17a1.4 1.4 0 0 1 0 2.8h-17a1.4 1.4 0 0 1 0-2.8Z" />
      <path d="M5.2 10.4h13.6a1.2 1.2 0 0 1 1.2 1.2v1.2a1.2 1.2 0 0 1-1.2 1.2H5.2A1.2 1.2 0 0 1 4 12.8v-1.2a1.2 1.2 0 0 1 1.2-1.2Z" />
      <path d="M6.2 15.2h2.6v3.6H6.2zM15.2 15.2h2.6v3.6h-2.6z" />
    </svg>
  );
}

function TeamLine({ team, dim }: { team: Team | null; dim: boolean }) {
  const tx = useTx();
  return (
    <div className={`flex min-w-0 items-center gap-1.5 text-[0.75rem] font-semibold ${dim ? "text-muted-foreground" : ""}`}>
      <TeamCrest name={team?.name} logo={team?.logo_url} className="h-4 w-4 shrink-0" rounded="rounded-full" />
      <span className="truncate">{tx(team?.name) ?? "TBD"}</span>
    </div>
  );
}
