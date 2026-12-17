import { TeamCrest } from "@/components/team-crest";
import { KuwaitAirways } from "@/components/kuwait-airways";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
const H2H_NOTICE_KEY = "mascores:h2h-filter-notice-dismissed";
import { useQuery } from "@tanstack/react-query";
import { AppShell, SectionHeader, EmptyState, LoadingSkeleton, SwipeTabGroup, SwipeTabPanels, SwipeTabs } from "@/components/app-shell";
import { supabase, formatKickoff, matchClockSeconds, liveMinuteLabel, type Competition, type Match, type Team } from "@/lib/db";
import { useI18n } from "@/lib/i18n";
import { useRealtime } from "@/lib/realtime";
import { useFavorites, FavoriteButton } from "@/hooks/use-favorites";
import { MatchGroups, MatchRow, type MatchWithTeams } from "@/components/match-list";
import { Trophy, ChevronLeft, ChevronRight, ChevronDown, Globe, Ticket as TicketIcon, ArrowRight, CalendarDays, ListFilter, Plus, Search, X } from "lucide-react";
import { useDates, useNum, useTx } from "@/lib/auto-translate";
import { Button } from "@/components/ui/button";
import { FlagIcon } from "@/components/flag";
import { groupUpcomingCountries } from "@/lib/upcoming-countries";
import { Calendar } from "@/components/ui/calendar";
import { ar, enGB } from "date-fns/locale";
import { visibleWelcomeTeams } from "@/lib/welcome-teams";
import { DEFAULT_MATCH_VIEW, matchDateKey, matchDates, upcomingStart } from "@/lib/match-calendar";
import { scheduleTime } from "@/lib/fixture-schedule";
import { useFullScreenOverlay } from "@/lib/overlay-store";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MaScores — Free Kuwaiti Football Live Scores App | ماسكورز" },
      { name: "description", content: "MaScores is the best free Kuwaiti football app: live scores, lineups, ratings and standings for the Zain Premier League. Free on the App Store and Google Play." },
      { name: "keywords", content: "Kuwaiti league, Kuwait Premier League, Zain Premier League, Kuwait football live scores, Kuwait Emir Cup, Kuwait national team, Al Kuwait SC, Al Qadsia, Al Arabi, free football app, live score app, best Kuwait football app, MaScores app, App Store, Google Play, iPhone, Android, تطبيق مجاني, تطبيق نتائج المباريات, أفضل تطبيق كرة قدم كويتي, آب ستور, جوجل بلاي, الدوري الكويتي, دوري زين, نتائج مباريات الكويت, كأس الأمير, MaScores, ماسكورز" },
      { property: "og:title", content: "MaScores — Free Kuwaiti Football Live Scores App" },
      { property: "og:description", content: "The best free app for Kuwaiti football: live scores, lineups, ratings and standings. Free on the App Store and Google Play." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://mascores.live/" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "canonical", href: "https://mascores.live/" },
      { rel: "alternate", hrefLang: "en", href: "https://mascores.live/" },
      { rel: "alternate", hrefLang: "ar", href: "https://mascores.live/" },
    ],
    scripts: [{
      type: "application/ld+json",
      children: JSON.stringify({
        "@context": "https://schema.org",
        "@graph": [
          { "@type": "WebSite", name: "MaScores", alternateName: ["MA Scores", "ماسكورز"], url: "https://mascores.live/", inLanguage: ["en", "ar"],
            potentialAction: { "@type": "SearchAction", target: "https://mascores.live/search?q={q}", "query-input": "required name=q" } },
          { "@type": "Organization", name: "MaScores", url: "https://mascores.live/", logo: "https://mascores.live/icon-512.png", founder: { "@type": "Person", name: "Mansour Almail" },
            description: "Kuwaiti football app covering the Zain Kuwait Premier League, Emir Cup, youth leagues and the Kuwait national team." },
          { "@type": "MobileApplication", name: "MaScores", operatingSystem: "iOS", applicationCategory: "SportsApplication", isAccessibleForFree: true, url: "https://mascores.live/", downloadUrl: "https://apps.apple.com/kw/app/mascores/id6819263516", installUrl: "https://apps.apple.com/kw/app/mascores/id6819263516",
            description: "Free Kuwaiti football live scores app for iPhone on the App Store.", offers: { "@type": "Offer", price: "0", priceCurrency: "KWD" } },
          { "@type": "MobileApplication", name: "MaScores", operatingSystem: "Android", applicationCategory: "SportsApplication", isAccessibleForFree: true, url: "https://mascores.live/", downloadUrl: "https://play.google.com/store/apps/details?id=com.almailgroup.mascores", installUrl: "https://play.google.com/store/apps/details?id=com.almailgroup.mascores",
            description: "Free Kuwaiti football live scores app for Android on Google Play.", offers: { "@type": "Offer", price: "0", priceCurrency: "KWD" } },
        ],
      }),
    }],
  }),
  component: Home,
});


function Home() {
  const tx = useTx();
  const { t, lang } = useI18n();
  useRealtime(["competitions", "matches", "news_posts"]);
  const [mode, setMode] = useState<"matches" | "competitions">("matches");

  const comps = useQuery({
    queryKey: ["home", "competitions"],
    queryFn: async () => {
      const { data } = await supabase.from("competitions").select("*").order("featured", { ascending: false }).order("sort_order").limit(12);
      return (data ?? []) as Competition[];
    },
  });

  const live = useQuery({
    queryKey: ["home", "live"],
    queryFn: async () => {
      const { data } = await supabase
        .from("matches")
        .select("*, home:home_team_id(id,name,logo_url,short_name), away:away_team_id(id,name,logo_url,short_name), competition:competition_id(slug,name,logo_url,country,country_code)")
        .in("status", ["live", "ht"])
        .order("kickoff_at")
        .limit(6);
      return (data ?? []) as unknown as MatchWithTeams[];
    },
    refetchInterval: 30_000,
  });

  return (
    <AppShell>
      <SwipeTabGroup tabs={["matches", "competitions"] as const} value={mode} onChange={setMode}>
        <SwipeTabs
          layout="grid"
          aria-label={tx("Football")}
          indicatorClassName="!bottom-1 !top-1 !h-auto !rounded-[0.9rem] bg-background shadow-sm ring-1 ring-border/60"
          indicatorInset={0}
          className="mb-4 grid-cols-2 rounded-2xl bg-muted/70 p-1"
        >
          {(["matches", "competitions"] as const).map((m) => (
            <Button variant="ghost" role="tab" aria-selected={mode === m} key={m} onClick={() => setMode(m)}
              className={`relative z-10 h-10 w-full gap-2 rounded-[0.9rem] px-1 text-[0.82rem] font-bold transition-colors duration-200 hover:bg-transparent ${mode === m ? "text-foreground" : "text-muted-foreground"}`}>
              {m === "matches" ? <CalendarDays className={`size-4 ${mode === m ? "text-primary" : ""}`} /> : <Trophy className={`size-4 ${mode === m ? "text-primary" : ""}`} />}
              {tx(m === "matches" ? "Matches" : "Competitions")}
            </Button>
          ))}
        </SwipeTabs>

        <SwipeTabPanels
          className="!min-h-0"
          renderPanel={(panelMode: "matches" | "competitions") =>
            panelMode === "matches" ? (<>
              <ScoreBoard liveCount={live.data?.length ?? 0} />
              <TicketsBanner />
            </>) : (<>
              <section>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 className="text-base font-black tracking-tight">{tx("Competitions")}</h2>
                  <Link to="/competitions" className="inline-flex h-8 items-center gap-1 rounded-full bg-muted/70 px-3 text-xs font-bold text-primary">{tx("See all")}<ChevronRight className="size-3.5 rtl:rotate-180" /></Link>
                </div>
                {comps.isLoading ? (
                  <LoadingSkeleton />
                ) : !comps.data || comps.data.length === 0 ? (
                  <EmptyState title={t("home.empty")} />
                ) : (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                    {comps.data.map((c) => (
                      <Link key={c.id} to="/competitions/$slug" params={{ slug: c.slug }}
                        className="group relative flex min-h-36 flex-col items-center justify-center gap-2.5 overflow-hidden rounded-3xl border border-border/70 bg-card px-3 py-4 text-center shadow-xs transition hover:border-primary/50 active:scale-[0.98]">
                        <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-linear-to-b from-primary/10 to-transparent" />
                        <span className="relative grid size-14 place-items-center rounded-2xl bg-background p-2 shadow-xs ring-1 ring-border/60"><CompLogo logo={c.logo_url} /></span>
                        <span className="relative min-w-0">
                          <span className="line-clamp-2 text-balance text-[0.82rem] font-bold leading-tight">{lang === "ar" && c.name_ar ? c.name_ar : tx(c.name)}</span>
                          <span className="mt-1 block truncate text-[0.68rem] text-muted-foreground">{[tx(c.country), c.season].filter(Boolean).join(" · ")}</span>
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </section>
              <LiveSection live={live.data} />
              <ScoreBoard liveCount={live.data?.length ?? 0} hideLive title={tx("Today")} />
              <FavoriteMatches />
            </>)
          }
        />
      </SwipeTabGroup>

      <UpcomingCountries />
    </AppShell>
  );
}

/** Sofascore-style control bar: scope tabs, date stepper and status chips. */
/**
 * Prominent home entry point to the ticket shop, so fans do not have to dig
 * through the More menu to buy a match pass.
 */
function TicketsBanner() {
  const tx = useTx();
  const count = useQuery({
    queryKey: ["tickets-on-sale"],
    queryFn: async () => (await supabase.from("ticket_offers").select("id", { count: "exact", head: true }).eq("is_active", true).eq("approval_status", "approved")).count ?? 0,
  });
  if ((count.data ?? 0) === 0) return null;
  return (
    <Link to="/tickets" className="mb-5 flex min-h-20 items-center gap-3 overflow-hidden rounded-2xl border border-border bg-card p-3 shadow-sm transition hover:border-primary/60">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><TicketIcon className="h-5 w-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[0.65rem] font-bold uppercase tracking-widest text-primary">{tx("Tickets")}</span>
        <span className="block truncate text-sm font-black">{tx("Buy match tickets")}</span>
        <span className="block truncate text-[0.7rem] text-muted-foreground">{tx("Secure QR entry passes")}</span>
      </span>
      <ArrowRight className="h-5 w-5 shrink-0 text-primary" />
    </Link>
  );
}

function ScoreBoard({ liveCount, hideLive, title }: { liveCount: number; hideLive?: boolean; title?: string }) {
  const tx = useTx();
  const { t, lang } = useI18n();
  const { favorites } = useFavorites();
  const [scope, setScope] = useState<"all" | "favourites" | "competitions">("all");
  const [offset, setOffset] = useState(0);
  const [status, setStatus] = useState<"live" | "finished" | "upcoming" | null>(DEFAULT_MATCH_VIEW);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  type FilterTeam = { id: string; name: string; logo_url: string | null };
  const [teamFilters, setTeamFilters] = useState<FilterTeam[]>([]);
  const [pendingPair, setPendingPair] = useState<FilterTeam[] | null>(null);
  const [dontShowAgain, setDontShowAgain] = useState(false);

  const day = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + offset);
    return d;
  }, [offset]);

  // Live is always today; Upcoming only looks forward and Results only looks back.
  const pickStatus = (next: "live" | "finished" | "upcoming") => {
    setStatus(next);
    setOffset((cur) => (next === "live" ? 0 : next === "upcoming" ? Math.max(0, cur) : Math.min(0, cur)));
    if (next === "live") setCalendarOpen(false);
  };
  const canGoBack = status === "finished" || (status === "upcoming" && offset > 0) || status === null;
  const canGoForward = status === "upcoming" || (status === "finished" && offset < 0) || status === null;
  // Upcoming on today lists everything still to come; a later day lists that day only.
  const upcomingList = status === "upcoming" && offset === 0;

  const dayQ = useQuery({
    enabled: !upcomingList,
    queryKey: ["board", day.toISOString()],
    queryFn: async () => {
      const start = new Date(day);
      const end = new Date(day);
      end.setDate(end.getDate() + 1);
      const { data } = await supabase
        .from("matches")
        .select("*, home:home_team_id(id,name,logo_url,short_name), away:away_team_id(id,name,logo_url,short_name), competition:competition_id(slug,name,logo_url,country,country_code)")
        .or(`and(kickoff_at.gte.${start.toISOString()},kickoff_at.lt.${end.toISOString()}),and(kickoff_at.is.null,kickoff_date.eq.${matchDateKey(day)})`)
        .order("kickoff_at");
      // A postponed or cancelled fixture with no kickoff time is not being played on this day.
      return ((data ?? []) as unknown as MatchWithTeams[]).filter((m) => m.kickoff_at || !["postponed", "cancelled"].includes(m.status)).sort((a, b) => scheduleTime(a) - scheduleTime(b));
    },
    refetchInterval: 60_000,
  });

  // When the picked day has no matches at all, offer the next scheduled ones.
  const [showUpcoming, setShowUpcoming] = useState(false);
  const upcomingKey = matchDateKey(day);
  const upcomingQ = useQuery({
    enabled: upcomingList || (!dayQ.isLoading && (dayQ.data ?? []).length === 0),
    queryKey: ["board", "upcoming", upcomingKey],
    queryFn: async () => {
      const { data } = await supabase
        .from("matches")
        .select("*, home:home_team_id(id,name,logo_url,short_name), away:away_team_id(id,name,logo_url,short_name), competition:competition_id(slug,name,logo_url,country,country_code)")
        .eq("status", "scheduled")
        .or(`kickoff_at.gte.${upcomingStart(day)},and(kickoff_at.is.null,kickoff_date.gte.${matchDateKey(day)})`)
        .order("kickoff_at");
      return ((data ?? []) as unknown as MatchWithTeams[]).sort((a, b) => scheduleTime(a) - scheduleTime(b));
    },
  });


  const activeQ = upcomingList ? upcomingQ : dayQ;
  const rows = (activeQ.data ?? []).filter((m) => {
    if (scope === "favourites") {
      const favTeam = favorites.team.includes(m.home_team_id ?? "") || favorites.team.includes(m.away_team_id ?? "");
      if (!favTeam && !favorites.match.includes(m.id) && !favorites.competition.includes(m.competition_id)) return false;
    }
    if (teamFilters.some((f) => m.home_team_id !== f.id && m.away_team_id !== f.id)) return false;
    if (status === "live") return ["live", "ht"].includes(m.status);
    if (status === "finished") return ["ft", "aet", "pen", "awarded"].includes(m.status);
    if (status === "upcoming") return m.status === "scheduled";
    return true;
  });

  const dayLabel = offset === 0 ? t("board.today")
    : offset === 1 ? t("board.tomorrow")
    : offset === -1 ? t("board.yesterday")
    : day.toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { weekday: "short", day: "numeric", month: "short" });

  const chip = (key: "live" | "finished" | "upcoming", label: string) => (
    <Button variant="ghost" size="sm"
      key={key}
      onClick={() => setStatus(status === key ? null : key)}
      className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
        status === key
          ? key === "live" ? "bg-destructive/15 text-destructive" : "bg-primary text-primary-foreground"
          : key === "live" && liveCount > 0 ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}{key === "live" && liveCount > 0 ? ` (${liveCount})` : ""}
    </Button>
  );

  return (
    <section className={title ? "mb-8 mt-10" : "mb-8"}>
      {title && <SectionHeader title={title} />}
      <div data-no-gesture className="space-y-2 border-b border-border pb-3">
        {/* Row 1: what to show. Three equal segments across the full width. */}
        <div role="group" aria-label={tx("Matches")} className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
          {([
            ["live", `${t("board.live")}${liveCount > 0 ? ` (${liveCount})` : ""}`],
            ["upcoming", tx("Upcoming")],
            ["finished", tx("Results")],
          ] as const).map(([key, label]) => {
            const on = status === key;
            return (
              <button key={key} type="button" aria-pressed={on}
                onClick={() => pickStatus(key)}
                className={`flex h-9 min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition ${on ? (key === "live" ? "bg-destructive text-destructive-foreground shadow-sm" : "bg-background text-foreground shadow-sm") : "text-muted-foreground"}`}>
                {key === "live" && <span className={`size-1.5 shrink-0 rounded-full ${on ? "bg-destructive-foreground" : "bg-destructive"}`} />}
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>
        {/* Row 2: filter on one side, the day picker stretched across the rest. */}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" aria-expanded={filterOpen}
            onClick={() => setFilterOpen(true)}
            className="h-10 shrink-0 gap-1.5 rounded-xl border px-3 text-xs font-semibold shadow-xs">
            <ListFilter className="size-4" />
            {tx("Filter")}
          </Button>
          {status === "live" ? (
            <div aria-label={t("board.today")} className={`flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border text-xs font-semibold shadow-xs ${teamFilters.length > 0 ? "w-10 shrink-0" : "min-w-0 flex-1"}`}>
              {teamFilters.length > 0 ? <CalendarDays className="size-4" /> : <><span className="size-1.5 shrink-0 rounded-full bg-destructive" />
              <span className="truncate">{t("board.today")}</span></>}
            </div>
          ) : (
            <div className={`flex h-10 items-center rounded-xl border border-border shadow-xs ${teamFilters.length > 0 ? "shrink-0" : "min-w-0 flex-1"}`}>
              <Button variant="ghost" size="icon" disabled={!canGoBack} className="size-10 shrink-0 rounded-xl text-muted-foreground disabled:opacity-25" onClick={() => setOffset(offset - 1)} aria-label={tx("Previous day")}><ChevronLeft className="size-4 rtl:rotate-180" /></Button>
              <Button variant="ghost" onClick={() => setCalendarOpen(true)} aria-label={dayLabel} className={`h-10 gap-1.5 rounded-none text-xs font-semibold ${teamFilters.length > 0 ? "w-9 shrink-0 px-0" : "min-w-0 flex-1 px-1"}`}><CalendarDays className={`shrink-0 ${teamFilters.length > 0 ? "size-4 text-foreground" : "size-3.5 text-muted-foreground"}`} />{teamFilters.length === 0 && <span className="truncate">{dayLabel}</span>}</Button>
              <Button variant="ghost" size="icon" disabled={!canGoForward} className="size-10 shrink-0 rounded-xl text-muted-foreground disabled:opacity-25" onClick={() => setOffset(offset + 1)} aria-label={tx("Next day")}><ChevronRight className="size-4 rtl:rotate-180" /></Button>
            </div>
          )}
          {teamFilters.map((teamFilter, i) => (
            <span key={teamFilter.id} className="flex items-center gap-1">
              {i === 1 && <span className="text-[10px] font-bold text-muted-foreground">vs</span>}
              <button type="button" onClick={() => setTeamFilters((cur) => cur.filter((f) => f.id !== teamFilter.id))} aria-label={tx("Clear team filter")}
                className="flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 px-2 text-xs font-semibold text-primary">
                <TeamCrest name={teamFilter.name} logo={teamFilter.logo_url} className="h-5 w-5" rounded="rounded-full" />
                <span className="max-w-24 truncate">{tx(teamFilter.name)}</span>
                <X className="size-3.5" />
              </button>
            </span>
          ))}
        </div>
      </div>

      {calendarOpen && <MonthCalendar day={day} range={status === "upcoming" ? "future" : status === "finished" ? "past" : "any"} onPick={(selected) => {
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const pick = new Date(selected); pick.setHours(0, 0, 0, 0);
        const next = Math.round((pick.getTime() - today.getTime()) / 86400000);
        setOffset(status === "upcoming" ? Math.max(0, next) : status === "finished" ? Math.min(0, next) : next);
        setCalendarOpen(false);
      }} onClose={() => setCalendarOpen(false)} />}
      {!title && <KuwaitAirways />}
      {filterOpen && <TeamFilterDialog onClose={() => setFilterOpen(false)} onPick={(team) => {
        setOffset(0); setStatus("upcoming");
        setTeamFilters([team]);
      }} onPickPair={(pair) => {
        setOffset(0); setStatus("upcoming");
        let skip = false;
        try { skip = localStorage.getItem(H2H_NOTICE_KEY) === "1"; } catch { /* ignore */ }
        if (skip) setTeamFilters(pair); else setPendingPair(pair);
      }} />}
      {pendingPair && createPortal(
        <div className="fixed inset-0 z-[130] grid place-items-center bg-background/70 p-6 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-xl">
            <h3 className="text-base font-bold">{tx("Head-to-head filter")}</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              {tx("This will show only matches between")} {tx(pendingPair[0].name)} {tx("and")} {tx(pendingPair[1].name)}.
            </p>
            <label className="mt-4 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={dontShowAgain} onChange={(e) => setDontShowAgain(e.target.checked)} className="size-4" />
              {tx("Don't show again")}
            </label>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => setPendingPair(null)}>{tx("Cancel")}</Button>
              <Button onClick={() => {
                if (dontShowAgain) { try { localStorage.setItem(H2H_NOTICE_KEY, "1"); } catch { /* ignore */ } }
                setTeamFilters(pendingPair); setPendingPair(null);
              }}>{tx("Continue")}</Button>
            </div>
          </div>
        </div>, document.body)}

      <div className="mt-4">
        {activeQ.isLoading ? (
          <LoadingSkeleton count={3} className="h-16" />
        ) : status === null && rows.length === 0 && (dayQ.data ?? []).length === 0 && (upcomingQ.data?.length ?? 0) > 0 ? (
          <div className="rounded-2xl border border-border bg-card py-6 text-center text-sm text-muted-foreground">
            {t("board.none")}
            <Button variant="outline" size="sm" aria-expanded={showUpcoming} onClick={() => setShowUpcoming((v) => !v)}
              className="mx-auto mt-3 block rounded-full border-primary/60 px-5 font-bold text-primary">
              {showUpcoming ? tx("Hide upcoming") : tx("Show upcoming")}
            </Button>
            {showUpcoming && (
              <div className="mt-5 text-start">
                <div className="mb-2 px-1 text-xs font-bold uppercase tracking-widest text-muted-foreground">{tx("Upcoming matches")}</div>
                <MatchGroups data={upcomingQ.data ?? []} />
              </div>
            )}
          </div>
        ) : rows.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card py-6 text-center text-sm text-muted-foreground">{t("board.none")}</div>
        ) : (
          <MatchGroups data={rows} />
        )}
      </div>
    </section>
  );
}

/** Full-screen match-board filter with Club and Head-to-head sections; teams appear as tappable boxes. */
function TeamFilterDialog({ onClose, onPick, onPickPair }: {
  onClose: () => void;
  onPick: (team: { id: string; name: string; logo_url: string | null }) => void;
  onPickPair: (pair: [{ id: string; name: string; logo_url: string | null }, { id: string; name: string; logo_url: string | null }]) => void;
}) {
  const tx = useTx();
  const [mode, setMode] = useState<"club" | "h2h">("club");
  useFullScreenOverlay(true);
  const [q, setQ] = useState("");
  type FilterTeam = { id: string; name: string; logo_url: string | null };
  const [slots, setSlots] = useState<[FilterTeam | null, FilterTeam | null]>([null, null]);
  const [activeSlot, setActiveSlot] = useState<0 | 1>(0);
  const teamsQ = useQuery({
    queryKey: ["filter-teams", "catalogue"],
    queryFn: async () => {
      const [catalogue, comps] = await Promise.all([
        supabase.from("teams").select("id,name,name_ar,short_name,logo_url,country,country_code,is_national,parent_team_id,age_group").order("name"),
        supabase.from("competitions").select("id,slug,name,season").in("slug", ["zain-premier-league", "zain-first-division", "kuwait-u19-league", "kuwait-u17-league"]),
      ]);
      if (catalogue.error) throw catalogue.error;
      if (comps.error) throw comps.error;
      const ids = (comps.data ?? []).map((row) => row.id);
      const { data, error } = await supabase.from("competition_teams").select("competition_id,team_id,season").in("competition_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
      if (error) throw error;
      return { catalogue: (catalogue.data ?? []) as Team[], competitions: (comps.data ?? []) as { id: string; slug: string; name: string; season: string | null }[], memberships: data ?? [] };
    },
  });
  const catalogue = teamsQ.data?.catalogue ?? [];
  const byId = new Map(catalogue.map((team) => [team.id, team]));
  const seasonTeams = (slug: string) => {
    const comp = (teamsQ.data?.competitions ?? []).find((row) => row.slug === slug);
    if (!comp) return [] as Team[];
    return (teamsQ.data?.memberships ?? [])
      .filter((row) => row.competition_id === comp.id && (!row.season || !comp.season || row.season === comp.season))
      .map((row) => byId.get(row.team_id))
      .filter((team): team is Team => Boolean(team));
  };
  const nationals = catalogue
    .filter((team) => team.is_national === true && team.country_code?.toUpperCase() === "KW")
    .sort((a, b) => Number(Boolean(a.age_group)) - Number(Boolean(b.age_group)));
  const sections: { label: string; teams: Team[] }[] = [
    { label: "Zain Premier League", teams: seasonTeams("zain-premier-league") },
    { label: "Kuwait national teams", teams: nationals },
    { label: "Zain First Division", teams: seasonTeams("zain-first-division") },
    { label: "Zain U19 League", teams: seasonTeams("kuwait-u19-league") },
    { label: "Kuwait U17 League", teams: seasonTeams("kuwait-u17-league") },
  ].filter((section) => section.teams.length > 0);
  const searching = q.trim().length > 0;
  const visible = searching ? visibleWelcomeTeams(catalogue, [], q, tx) : [];
  const pick = (team: FilterTeam) => {
    if (mode === "club") { onPick(team); onClose(); return; }
    const other = slots[1 - activeSlot];
    if (other && other.id === team.id) return;
    const chosen: FilterTeam = { id: team.id, name: team.name, logo_url: team.logo_url ?? null };
    const next: [FilterTeam | null, FilterTeam | null] = [...slots];
    next[activeSlot] = chosen;
    setSlots(next);
    if (other) { onPickPair([chosen, other]); onClose(); }
    else { setQ(""); setActiveSlot(activeSlot === 0 ? 1 : 0); }
  };
  const renderSlot = (i: 0 | 1) => {
    const team = slots[i];
    if (!team) return (
      <button key={i} type="button" onClick={() => setActiveSlot(i)}
        className={`flex h-16 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed text-xs font-semibold transition ${activeSlot === i ? "border-primary bg-primary/5 text-primary" : "border-border text-muted-foreground"}`}>
        <Plus className="size-4" />
        {tx("Add club")}
      </button>
    );
    return (
      <div key={i} className={`flex h-16 items-center gap-1 rounded-2xl px-2 transition ${activeSlot === i ? "bg-primary/12 ring-2 ring-primary" : "bg-background shadow-xs"}`}>
        <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-start" onClick={() => setActiveSlot(i)} aria-label={tx("Edit club")}>
          <TeamCrest name={team.name} logo={team.logo_url} className="h-8 w-8 shrink-0" rounded="rounded-lg" />
          <span className="min-w-0 flex-1 truncate text-xs font-semibold">{tx(team.name)}</span>
        </button>
        <button type="button" className="shrink-0 rounded-full p-1 text-muted-foreground hover:text-foreground" aria-label={tx("Remove club")}
          onClick={() => { setSlots((cur) => (i === 0 ? [null, cur[1]] : [cur[0], null])); setActiveSlot(i); setQ(""); }}>
          <X className="size-4" />
        </button>
      </div>
    );
  };
  const teamBox = (team: Team) => {
    const chosen = slots[0]?.id === team.id || slots[1]?.id === team.id;
    return (
      <button key={team.id} type="button" onClick={() => pick({ id: team.id, name: team.name, logo_url: team.logo_url ?? null })}
        className={`flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl px-1.5 py-3 text-center transition active:scale-[0.97] ${chosen ? "bg-primary/12 ring-2 ring-primary" : "bg-muted/55 hover:bg-muted"}`}>
        <TeamCrest name={team.name} logo={team.logo_url} className="h-10 w-10" rounded="rounded-xl" />
        <span className="line-clamp-2 w-full text-balance text-[0.7rem] font-semibold leading-tight">{tx(team.name)}</span>
      </button>
    );
  };
  const segment = (key: "club" | "h2h", label: string) => (
    <button type="button" aria-pressed={mode === key} onClick={() => { setMode(key); setQ(""); }}
      className={`h-10 rounded-[0.9rem] text-[0.82rem] font-bold transition ${mode === key ? "bg-background text-foreground shadow-sm ring-1 ring-border/60" : "text-muted-foreground"}`}>
      {tx(label)}
    </button>
  );
  return createPortal(
    <div data-no-gesture className="filter-sheet fixed inset-0 z-[120] overflow-y-auto bg-background text-foreground" role="dialog" aria-modal="true" aria-label={tx("Filter by team")}>
      <div className="sticky top-0 z-10 border-b border-border/50 bg-background/85 pt-[var(--sa-top)] backdrop-blur-xl">
        <div className="mx-auto max-w-xl px-5 pb-3 pt-4">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-xl font-black tracking-tight">{tx("Filter")}</h2>
              <p className="truncate text-xs text-muted-foreground">{tx(mode === "club" ? "Pick a club to see only its matches" : "Pick two clubs to see their meetings")}</p>
            </div>
            <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0 rounded-full bg-muted/70" onClick={onClose} aria-label={tx("Close")}>
              <X className="size-4.5" />
            </Button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-1 rounded-2xl bg-muted/70 p-1">
            {segment("club", "Club")}
            {segment("h2h", "Head to head")}
          </div>
          <label className="mt-3 flex h-11 items-center gap-2.5 rounded-2xl bg-muted/70 px-3.5 focus-within:ring-2 focus-within:ring-primary/40">
            <Search className="size-4.5 shrink-0 text-muted-foreground" />
            <input autoCorrect="off" autoCapitalize="none" spellCheck={false} autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx("Search teams")} aria-label={tx("Search teams")} className="min-w-0 flex-1 bg-transparent text-base outline-hidden placeholder:text-sm" />
            {q && <button type="button" onClick={() => setQ("")} aria-label={tx("Clear")} className="grid size-6 shrink-0 place-items-center rounded-full bg-foreground/10"><X className="size-3.5" /></button>}
          </label>
        </div>
      </div>
      <div className="mx-auto max-w-xl px-5 pb-[calc(1.5rem+var(--sa-bottom))] pt-4">
        {mode === "h2h" && (
          <div className="mb-5 rounded-3xl bg-muted/40 p-3">
            <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-2">
              {renderSlot(0)}
              <span className="grid size-8 place-items-center self-center rounded-full bg-background text-[10px] font-black uppercase text-muted-foreground shadow-xs">{tx("vs")}</span>
              {renderSlot(1)}
            </div>
            <p className="mt-2 text-center text-xs text-muted-foreground">
              {slots[0] && slots[1] ? tx("Showing matches between these clubs") : tx("Add two clubs to see only their matches")}
            </p>
          </div>
        )}
        {teamsQ.isLoading ? <LoadingSkeleton count={6} className="h-14" /> : searching && visible.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground">{tx("No teams found")}</div>
        ) : searching ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {visible.map((team) => teamBox(team))}
          </div>
        ) : (
          <div className="space-y-6">
            {sections.map((section) => (
              <section key={section.label}>
                <div className="mb-2 flex items-center gap-2 px-1">
                  <h3 className="text-[0.7rem] font-bold uppercase tracking-widest text-muted-foreground">{tx(section.label)}</h3>
                  <span className="h-px flex-1 bg-border/70" />
                  <span className="text-[0.7rem] tabular-nums text-muted-foreground">{section.teams.length}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {section.teams.map((team) => teamBox(team))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>, document.body
  );
}

function UpcomingCountries() {
  const tx = useTx();
  const [open, setOpen] = useState<string[]>([]);
  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);
  const todayKey = matchDateKey(today);
  const fixtures = useQuery({
    queryKey: ["board", "upcoming", todayKey],
    queryFn: async () => {
      const { data, error } = await supabase.from("matches")
        .select("*, home:home_team_id(id,name,logo_url,short_name), away:away_team_id(id,name,logo_url,short_name), competition:competition_id(slug,name,logo_url,country,country_code)")
        .eq("status", "scheduled")
        .or(`kickoff_at.gte.${upcomingStart(today)},and(kickoff_at.is.null,kickoff_date.gte.${todayKey})`).order("kickoff_at");
      if (error) throw error;
      return ((data ?? []) as unknown as MatchWithTeams[]).sort((a, b) => scheduleTime(a) - scheduleTime(b));
    },
  });
  const groups = groupUpcomingCountries(fixtures.data ?? []);
  return <section className="mt-6" aria-label={tx("Upcoming matches")}>
    <div className="mb-3 flex items-center gap-2"><Globe className="size-4 text-primary" /><h2 className="text-sm font-semibold">{tx("Upcoming matches")}</h2></div>
    {fixtures.isLoading ? <LoadingSkeleton count={3} className="h-14" /> : fixtures.isError ? <EmptyState title={tx("Could not load matches")} /> : !groups.length ? <EmptyState title={tx("No upcoming matches")} /> :
      <div className="divide-y divide-border border-y border-border">
        {groups.map((group) => {
          const expanded = open.includes(group.name);
          return <div key={group.name}>
            <Button variant="ghost" aria-expanded={expanded} aria-controls={`country-${group.name.replace(/\s/g, "-")}`} onClick={() => setOpen((current) => expanded ? current.filter((name) => name !== group.name) : [...current, group.name])} className="h-auto min-h-14 w-full justify-start gap-3 rounded-none px-2 py-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted/60">{group.name === "World" ? <Globe className="size-5 text-primary" /> : <FlagIcon value={group.code} size="md" />}</span>
              <span className="min-w-0 flex-1 whitespace-normal text-start text-sm font-semibold">{tx(group.name)}</span>
              <span className="text-xs tabular-nums text-muted-foreground">{group.matches.length}</span>
              <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`} />
            </Button>
            {expanded && <div id={`country-${group.name.replace(/\s/g, "-")}`} className="pb-4 pt-1"><MatchGroups data={group.matches.map((match) => ({ ...match, competition: match.competition ? { ...match.competition, name: /friendly|friendlies|ودية|وديه/i.test(match.competition.name) ? "Friendlies" : match.competition.name } : null }))} /></div>}
          </div>;
        })}
      </div>}
  </section>;
}

function FavoriteMatches() {
  const tx = useTx();
  const { favorites, ready } = useFavorites();
  const ids = favorites.match;
  const teamIds = favorites.team;
  const q = useQuery({
    enabled: ready && (ids.length > 0 || teamIds.length > 0),
    queryKey: ["fav-matches", ids.join(","), teamIds.join(",")],
    queryFn: async () => {
      const sel = "*, home:home_team_id(id,name,logo_url,short_name), away:away_team_id(id,name,logo_url,short_name), competition:competition_id(slug,name,logo_url,country,country_code)";
      const out: MatchWithTeams[] = [];
      if (ids.length) {
        const { data } = await supabase.from("matches").select(sel).in("id", ids).order("kickoff_at");
        out.push(...((data ?? []) as unknown as MatchWithTeams[]));
      }
      if (teamIds.length) {
        const { data } = await supabase.from("matches").select(sel)
          .or(`home_team_id.in.(${teamIds.join(",")}),away_team_id.in.(${teamIds.join(",")})`)
          .order("kickoff_at").limit(12);
        out.push(...((data ?? []) as unknown as MatchWithTeams[]));
      }
      return [...new Map(out.map((m) => [m.id, m])).values()];
    },
  });

  if (!ready) return null;
  return (
    <section className="mt-10 mb-8">
      <SectionHeader title={tx("Favorites")} action={
        <Link to="/favorites" className="text-[0.65rem] font-bold uppercase tracking-widest text-primary">{tx("See all")}</Link>
      } />
      {q.data?.length ? <MatchGroups data={q.data} /> : <EmptyState title={tx("No favorite matches yet")} />}
    </section>
  );
}

function LiveSection({ live }: { live: MatchWithTeams[] | undefined }) {
  const tx = useTx();
  if (!live || live.length === 0) return null;
  return (
    <section className="mt-10">
      <div className="mb-3 flex items-center gap-2 border-s-2 border-destructive ps-3"><h2 className="text-sm font-semibold">{tx("Live")}</h2><span className="text-xs tabular-nums text-muted-foreground">{live.length}</span></div>
      <MatchGroups data={live} />
    </section>
  );
}

/** Day picker as a centred glass sheet. Match dots are loaded for the visible month, including adjacent calendar days. */
function MonthCalendar({ day, range, onPick, onClose }: { day: Date; range: "any" | "future" | "past"; onPick: (d: Date) => void; onClose: () => void }) {
  const tx = useTx();
  const { lang } = useI18n();
  const [month, setMonth] = useState(() => new Date(day.getFullYear(), day.getMonth(), 1));
  const [closing, setClosing] = useState(false);
  useFullScreenOverlay(true);
  const today = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }, []);
  const fixtures = useQuery({
    queryKey: ["board", "calendar", month.getFullYear(), month.getMonth()],
    queryFn: async () => {
      const start = new Date(month.getFullYear(), month.getMonth(), -6);
      const end = new Date(month.getFullYear(), month.getMonth() + 1, 8);
      const { data, error } = await supabase.from("matches").select("kickoff_at,kickoff_date,status")
        .or(`and(kickoff_at.gte.${start.toISOString()},kickoff_at.lt.${end.toISOString()}),and(kickoff_at.is.null,kickoff_date.gte.${matchDateKey(start)},kickoff_date.lt.${matchDateKey(end)})`);
      if (error) throw error;
      return (data ?? []).filter((m) => m.kickoff_at || !["postponed", "cancelled"].includes(m.status));
    },
  });
  const marked = matchDates(fixtures.data ?? []);
  // Let the sheet animate out before it leaves the page.
  const leave = (after: () => void) => {
    if (closing) return;
    setClosing(true);
    window.setTimeout(after, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 170);
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") leave(onClose); };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = previous; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const disabled = range === "future" ? { before: today } : range === "past" ? { after: today } : undefined;
  return createPortal(
    <div data-no-gesture role="dialog" aria-modal="true" aria-label={tx("Choose a day")}
      className={`calendar-sheet-backdrop fixed inset-0 z-[130] flex items-start justify-center overflow-y-auto p-4 pt-[calc(var(--sa-top,0px)+14vh)] sm:items-center sm:pt-4 ${closing ? "is-closing" : ""}`}
      onClick={() => leave(onClose)}>
      <div className={`calendar-sheet glass-picker glass-picker-menu w-full max-w-sm rounded-3xl p-4 text-popover-foreground ${closing ? "is-closing" : ""}`} onClick={(event) => event.stopPropagation()}>
        <div className="mb-2 flex items-center justify-between gap-2 px-1">
          <div>
            <div className="text-[0.65rem] font-bold uppercase tracking-widest text-muted-foreground">{tx(range === "future" ? "Upcoming" : range === "past" ? "Results" : "Matches")}</div>
            <div className="text-base font-black">{day.toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { weekday: "long", day: "numeric", month: "long" })}</div>
          </div>
          <Button variant="ghost" size="icon" onClick={() => leave(onClose)} aria-label={tx("Close")} className="size-9 shrink-0 rounded-full bg-foreground/5"><X className="size-4" /></Button>
        </div>
        <Calendar mode="single" selected={day} onSelect={(date) => { if (date) leave(() => onPick(date)); }}
          month={month} onMonthChange={setMonth} fixedWeeks showOutsideDays locale={lang === "ar" ? ar : enGB} {...(disabled ? { disabled } : {})}
          className="pointer-events-auto mx-auto w-full bg-transparent p-0"
          classNames={{
            root: "w-full",
            month: "flex w-full flex-col gap-3",
            table: "block w-full [&_tbody]:block",
            weekdays: "grid grid-cols-7",
            week: "mt-1 grid h-11 grid-cols-7",
            day: "relative block h-11 w-full aspect-auto [&_button]:h-11 [&_button]:min-w-0 [&_button]:aspect-auto [&_button]:rounded-xl",
          }}
          modifiers={{ hasMatch: (date) => marked.has(matchDateKey(date)) }}
          modifiersClassNames={{ hasMatch: "after:pointer-events-none after:absolute after:bottom-1 after:left-1/2 after:size-1 after:-translate-x-1/2 after:rounded-full after:bg-primary [&:has([data-selected-single=true])]:after:bg-primary-foreground" }}
        />
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/60 pt-3">
          <span className="flex items-center gap-1.5 text-[0.7rem] text-muted-foreground"><span className="size-1.5 rounded-full bg-primary" />{tx("Match day")}</span>
          <Button size="sm" onClick={() => leave(() => onPick(new Date()))} className="h-9 rounded-full px-5 text-xs font-bold">{tx("Today")}</Button>
        </div>
      </div>
    </div>, document.body);
}

function CompLogo({ logo }: { logo: string | null }) {

  return (
     <div className="flex h-full w-full shrink-0 items-center justify-center overflow-hidden text-primary">
      {logo ? <img src={logo} alt="" className="h-full w-full object-contain" /> : <Trophy className="h-6 w-6" />}
    </div>
  );
}

export function MatchSection({ title, data, loading }: { title: string; data: MatchWithTeams[] | undefined; loading: boolean }) {
  const tx = useTx();
  return (
    <section className="mt-8">
      <SectionHeader title={title} />
      {loading ? (
        <LoadingSkeleton />
      ) : !data || data.length === 0 ? (
        <EmptyState title={tx("No matches yet")} />
      ) : (
        <MatchGroups data={data} />
      )}
    </section>
  );
}

export function MatchTile({ m }: { m: MatchWithTeams }) {
  const tx = useTx();
  const navigate = useNavigate();
  const num = useNum();
  const dates = useDates();
  const started = ["live", "ht", "ft", "aet", "pen", "awarded"].includes(m.status);
  const isLive = ["live", "ht"].includes(m.status);
  return (
    <Link to="/matches/$id" params={{ id: m.id }} className="group block rounded-2xl border border-border bg-card p-4 transition hover:border-primary/50 hover:shadow-lg">
      <div className="flex items-center justify-between gap-2 text-[0.65rem] font-medium uppercase tracking-widest text-muted-foreground">
        <span className="flex min-w-0 items-center gap-1.5">
          {m.competition?.logo_url && <img src={m.competition.logo_url} alt="" className="h-4 w-4 shrink-0 object-contain" />}
          <span
            role="link"
            tabIndex={0}
            onClick={(e) => { if (!m.competition) return; e.preventDefault(); e.stopPropagation(); navigate({ to: "/competitions/$slug", params: { slug: m.competition.slug } }); }}
            className="truncate hover:text-primary"
          >{tx(m.competition?.name)}</span>
          {m.round ? <span className="shrink-0">· {tx(m.round)}</span> : null}
        </span>
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${isLive ? "bg-primary/15 text-primary" : "bg-muted"}`}>
          {isLive && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />}
          {m.status === "live" ? liveMinuteLabel(m, matchClockSeconds(m)) : m.status.toUpperCase()}
        </span>
      </div>
      <div className="mt-3 grid items-center gap-2" style={{ gridTemplateColumns: "1fr auto 1fr" }}>
        <TeamRow name={tx(m.home?.name) ?? "TBD"} logo={m.home?.logo_url ?? null} align="right" />
        <div className="text-center">
          {started ? (
            <div className="text-2xl font-black tabular-nums">
              {m.home_score ?? 0}<span className="mx-1 text-muted-foreground">–</span>{m.away_score ?? 0}
              {m.status === "pen" && m.home_pen != null && m.away_pen != null && (
                <div className="text-xs font-medium text-muted-foreground">({m.home_pen}–{m.away_pen} pens)</div>
              )}
            </div>
          ) : (
            <div className="text-xs font-medium text-muted-foreground">{num(dates.kickoff(m.kickoff_at, m.kickoff_date))}</div>
          )}
        </div>
        <TeamRow name={tx(m.away?.name) ?? "TBD"} logo={m.away?.logo_url ?? null} align="left" />
      </div>
    </Link>
  );
}

function TeamRow({ name, logo, align }: { name: string; logo: string | null; align: "left" | "right" }) {
  return (
    <div className={`flex items-center gap-2 ${align === "right" ? "justify-end" : "justify-start"}`}>
      {align === "left" && <TeamCrest name={name} logo={logo} className="h-6 w-6 shrink-0" />}
      <span className="truncate text-sm font-semibold">{name}</span>
      {align === "right" && <TeamCrest name={name} logo={logo} className="h-6 w-6 shrink-0" />}
    </div>
  );
}