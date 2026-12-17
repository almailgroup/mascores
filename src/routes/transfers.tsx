import { createFileRoute, Link } from "@tanstack/react-router";
import { LineupPortraits, PlayerAvatar } from "@/components/player-avatar";
import { TeamCrest } from "@/components/team-crest";
import { FlagIcon } from "@/components/flag";
import { SeasonMenu } from "@/components/season-menu";
import { TemporaryPlayerDialog, type TemporaryPlayerInfo } from "@/components/temporary-player-dialog";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AppShell, EmptyState, LoadingSkeleton } from "@/components/app-shell";
import { supabase, currentSeason, type Transfer } from "@/lib/db";
import { useRealtime } from "@/lib/realtime";
import { ArrowRight, CalendarClock, ChevronRight, Repeat, X } from "lucide-react";
import { useDates, useNum, useTx } from "@/lib/auto-translate";
import { useI18n } from "@/lib/i18n";
import { isScheduledMove, transferSeasons } from "@/lib/club-transfers";
import {
  cleanClubName,
  filterGlobalTransfers,
  topActiveClubs,
  transferMarketPulse,
  type GlobalTransferRole,
} from "@/lib/global-transfers";

export const Route = createFileRoute("/transfers")({
  head: () => ({
    meta: [
      { title: "Transfers — MaScores" },
      { name: "description", content: "Every player and coach move tracked across the competitions you follow." },
      { property: "og:title", content: "Transfers — MaScores" },
      { property: "og:description", content: "Every player and coach move tracked across the competitions you follow." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TransfersPage,
});

type PersonMeta = {
  id: string;
  name: string;
  photo_url: string | null;
  position?: string | null;
  nationality?: string | null;
  nationality_code?: string | null;
  is_temporary?: boolean | null;
};

type ClubMeta = { id: string; name: string; logo_url: string | null; is_temporary?: boolean | null };
type Row = Transfer & { person: PersonMeta | null };

const KIND_TONE: Record<string, string> = {
  Transfer: "bg-primary/12 text-primary",
  Appointed: "bg-primary/12 text-primary",
  "Youth promotion": "bg-primary/12 text-primary",
  Loan: "bg-warning/15 text-warning-foreground dark:text-warning",
  "Loan return": "bg-warning/15 text-warning-foreground dark:text-warning",
  "Free agent": "bg-muted text-muted-foreground",
  Retired: "bg-destructive/12 text-destructive",
  Left: "bg-destructive/12 text-destructive",
};

function TransfersPage() {
  const tx = useTx();
  const num = useNum();
  const dates = useDates();
  const { t } = useI18n();
  useRealtime(["transfers"]);
  const defaultSeason = currentSeason();
  const [selectedSeason, setSelectedSeason] = useState<string | null>(null);
  const [selectedClub, setSelectedClub] = useState<string>("all");
  const [role, setRole] = useState<GlobalTransferRole>("all");
  const [tempPlayer, setTempPlayer] = useState<TemporaryPlayerInfo | null>(null);

  const q = useQuery({
    queryKey: ["transfers-hub"],
    queryFn: async () => {
      const { data } = await supabase
        .from("transfers")
        .select("*")
        .eq("hidden", false)
        .order("moved_on", { ascending: false, nullsFirst: false })
        .limit(600);
      const rows = (data ?? []) as Transfer[];
      const playerIds = [...new Set(rows.filter((r) => r.person_type === "player").map((r) => r.person_id))];
      const coachIds = [...new Set(rows.filter((r) => r.person_type === "coach").map((r) => r.person_id))];
      const clubNames = [...new Set(rows.flatMap((r) => [cleanClubName(r.from_club), cleanClubName(r.to_club)]).filter((v): v is string => Boolean(v)))];

      const [plRes, coRes, clRes] = await Promise.all([
        playerIds.length
          ? supabase.from("players").select("id,name,photo_url,position,nationality,nationality_code,is_temporary").in("id", playerIds)
          : Promise.resolve({ data: [] }),
        coachIds.length
          ? supabase.from("coaches").select("id,name,photo_url,nationality").in("id", coachIds)
          : Promise.resolve({ data: [] }),
        clubNames.length
          ? supabase.from("teams").select("id,name,logo_url,is_temporary").in("name", clubNames)
          : Promise.resolve({ data: [] }),
      ]);

      const people: Record<string, PersonMeta> = {};
      for (const p of (plRes.data ?? []) as PersonMeta[]) people[p.id] = p;
      for (const c of (coRes.data ?? []) as PersonMeta[]) people[c.id] = c;
      const clubs: Record<string, ClubMeta> = {};
      for (const c of (clRes.data ?? []) as ClubMeta[]) clubs[c.name.toLowerCase()] = c;

      return {
        rows: rows.map((r) => ({ ...r, person: people[r.person_id] ?? null })) as Row[],
        clubs,
      };
    },
  });

  const allRows = q.data?.rows ?? [];
  const clubs = q.data?.clubs ?? {};
  const clubLogos = useMemo(
    () => Object.fromEntries(Object.entries(clubs).map(([k, v]) => [k, v.logo_url])),
    [clubs],
  );

  const seasons = useMemo(() => transferSeasons(allRows), [allRows]);
  const seasonOptions = useMemo(() => (seasons.length > 1 ? ["all", ...seasons] : seasons), [seasons]);
  const activeSeason = selectedSeason && seasonOptions.includes(selectedSeason)
    ? selectedSeason
    : (seasons.includes(defaultSeason) ? defaultSeason : (seasons[0] ?? "all"));

  const seasonRows = useMemo(
    () => filterGlobalTransfers(allRows, { season: activeSeason, club: "all", role: "all" }),
    [allRows, activeSeason],
  );
  const activeClubs = useMemo(() => topActiveClubs(seasonRows, clubLogos), [seasonRows, clubLogos]);
  const clubOptions = useMemo(() => ["all", ...activeClubs.map((c) => c.name)], [activeClubs]);
  const effectiveClub = selectedClub !== "all" && clubOptions.includes(selectedClub) ? selectedClub : "all";

  const rows = useMemo(
    () => filterGlobalTransfers(allRows, { season: activeSeason, club: effectiveClub, role }),
    [allRows, activeSeason, effectiveClub, role],
  );
  const pulse = useMemo(() => transferMarketPulse(rows), [rows]);
  const topClubs = activeClubs.slice(0, 4);

  const grouped = useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const r of rows) {
      const key = r.moved_on ?? "undated";
      const list = map.get(key) ?? [];
      list.push(r);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [rows]);
  const portraitSources = useMemo(() => rows.slice(0, 60).map((r) => r.person?.photo_url), [rows]);

  return (
    <AppShell>
      <TemporaryPlayerDialog player={tempPlayer} onClose={() => setTempPlayer(null)} />

      <section className="mb-5 overflow-hidden rounded-3xl border border-border bg-card">
        <div className="border-b border-border bg-gradient-to-br from-primary/12 via-card to-card p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-primary">
                <Repeat className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-2xl font-black tracking-tight">{t("nav.transfers")}</h1>
                <p className="text-xs text-muted-foreground">
                  {activeSeason === "all" ? tx("All seasons") : `${tx("Season")} ${num(activeSeason)}`}
                  {" · "}
                  {num(String(rows.length))} {tx("moves")}
                </p>
              </div>
            </div>

            <div data-no-gesture className="flex flex-wrap items-center gap-2">
              {seasonOptions.length > 0 && (
                <SeasonMenu
                  seasons={seasonOptions}
                  value={activeSeason}
                  onChange={(next) => { setSelectedSeason(next); setSelectedClub("all"); }}
                  formatValue={(v) => (v === "all" ? (tx("All seasons") ?? "All seasons") : v)}
                />
              )}
              {activeClubs.length > 0 && (
                <SeasonMenu
                  label={tx("Club") ?? "Club"}
                  seasons={clubOptions}
                  value={effectiveClub}
                  onChange={setSelectedClub}
                  formatValue={(v) => (v === "all" ? (tx("All clubs") ?? "All clubs") : (tx(v) ?? v))}
                  renderIcon={(v) => {
                    if (v === "all") return null;
                    const logo = clubLogos[v.toLowerCase()];
                    return <TeamCrest name={v} logo={logo} className="h-4 w-4 shrink-0" rounded="rounded" />;
                  }}
                />
              )}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
            <div className="rounded-2xl border border-border/80 bg-background/70 px-3 py-2.5">
              <div className="text-[0.65rem] font-semibold uppercase tracking-wide text-muted-foreground">{tx("Confirmed")}</div>
              <div className="mt-0.5 text-lg font-black tabular-nums text-foreground">{num(String(pulse.confirmed))}</div>
            </div>
            <div className="rounded-2xl border border-border/80 bg-background/70 px-3 py-2.5">
              <div className="text-[0.65rem] font-semibold uppercase tracking-wide text-muted-foreground">{tx("Loans")}</div>
              <div className="mt-0.5 text-lg font-black tabular-nums text-foreground">{num(String(pulse.loans))}</div>
            </div>
            <div className="rounded-2xl border border-border/80 bg-background/70 px-3 py-2.5">
              <div className="text-[0.65rem] font-semibold uppercase tracking-wide text-muted-foreground">
                {pulse.feeMoves > 0 ? tx("Fee deals") : tx("Active clubs")}
              </div>
              <div className="mt-0.5 text-lg font-black tabular-nums text-primary">
                {num(String(pulse.feeMoves > 0 ? pulse.feeMoves : activeClubs.length))}
              </div>
            </div>
          </div>

          {topClubs.length > 0 && (
            <div className="mt-3.5">
              <div className="mb-1.5 text-[0.65rem] font-bold uppercase tracking-wider text-muted-foreground">
                {tx("Most active clubs")}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {topClubs.map((club) => {
                  const active = effectiveClub.toLowerCase() === club.name.toLowerCase();
                  return (
                    <button
                      key={club.name}
                      type="button"
                      onClick={() => setSelectedClub(active ? "all" : club.name)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background/80 text-foreground hover:border-primary/50"
                      }`}
                    >
                      <TeamCrest name={club.name} logo={club.logoUrl} className="h-4 w-4 shrink-0" rounded="rounded" />
                      <span className="max-w-[9rem] truncate">{tx(club.name)}</span>
                      <span className={`tabular-nums text-[0.65rem] font-bold ${active ? "text-primary-foreground/85" : "text-primary"}`}>
                        {num(String(club.total))}
                      </span>
                    </button>
                  );
                })}
                {effectiveClub !== "all" && (
                  <button
                    type="button"
                    onClick={() => setSelectedClub("all")}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3 w-3" />
                    {tx("Clear")}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
          <div className="inline-flex gap-1 rounded-xl bg-muted/70 p-1 text-xs">
            {(["all", "player", "coach"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setRole(k)}
                className={`rounded-lg px-3.5 py-1.5 font-semibold transition-colors ${
                  role === k ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tx(k === "all" ? "All" : k === "player" ? "Players" : "Coaches")}
              </button>
            ))}
          </div>
          {pulse.topFeeMove?.fee && (
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">{tx(pulse.topFeeMove.person?.name)}</span>
              <span className="rounded-full bg-primary/12 px-2 py-0.5 font-bold tabular-nums text-primary">{tx(pulse.topFeeMove.fee)}</span>
            </div>
          )}
        </div>
      </section>

      {q.isLoading ? <LoadingSkeleton /> : grouped.length === 0 ? (
        <EmptyState title={activeSeason === "all" ? tx("No transfers yet") : `${tx("No transfers yet")} — ${num(activeSeason)}`} />
      ) : (
        <LineupPortraits ready={!q.isPending} sources={portraitSources}>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
            {grouped.map(([day, list]) => (
              <section key={day}>
                <div className="mb-2 flex items-center gap-3">
                  <span className="text-[0.68rem] font-bold uppercase tracking-widest text-muted-foreground">
                    {day === "undated" ? tx("Date to be confirmed") : num(dates.date(day, { day: "numeric", month: "long", year: "numeric" }))}
                  </span>
                  <span className="h-px flex-1 bg-border" />
                  <span className="text-[0.65rem] font-semibold tabular-nums text-muted-foreground">{num(String(list.length))}</span>
                </div>
                <div className="grid gap-2 md:grid-cols-2">
                  {list.map((r) => {
                    const person = r.person;
                    const isCoach = r.person_type === "coach";
                    const isTemp = Boolean(!isCoach && person?.is_temporary);
                    const fromName = cleanClubName(r.from_club);
                    const toName = cleanClubName(r.to_club);
                    const fromClub = fromName ? clubs[fromName.toLowerCase()] : undefined;
                    const toClub = toName ? clubs[toName.toLowerCase()] : undefined;
                    const deal = r.transfer_type ?? "Transfer";
                    const scheduled = isScheduledMove(r.moved_on);

                    const cardContent = (
                      <div className="space-y-2.5 p-3.5">
                        <div className="flex items-center gap-3">
                          <PlayerAvatar src={person?.photo_url} name={person?.name} temporary={isTemp} size="sm" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-sm font-bold text-foreground">
                                {tx(person?.name) ?? tx("Unknown")}
                              </span>
                              {isCoach && (
                                <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[0.6rem] font-semibold uppercase tracking-wide text-muted-foreground">
                                  {tx("Coach")}
                                </span>
                              )}
                            </div>
                            {(person?.nationality || person?.position) && (
                              <div className="mt-0.5 flex items-center gap-1.5 text-[0.7rem] text-muted-foreground">
                                {person?.nationality && <FlagIcon value={person.nationality_code ?? person.nationality} size="sm" />}
                                {person?.position && <span className="truncate">{tx(person.position)}</span>}
                              </div>
                            )}
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1 text-end">
                            <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider ${KIND_TONE[deal] ?? "bg-primary/12 text-primary"}`}>
                              {tx(deal)}
                            </span>
                            {r.fee && <span className="text-xs font-bold tabular-nums text-foreground">{tx(r.fee)}</span>}
                            {scheduled && (
                              <span className="inline-flex items-center gap-1 text-[0.65rem] font-semibold text-warning-foreground dark:text-warning">
                                <CalendarClock className="h-3 w-3 shrink-0" />
                                {tx("Scheduled")}
                              </span>
                            )}
                          </div>
                          {person && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/50 rtl:rotate-180" />}
                        </div>
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5 border-t border-border/60 pt-2 text-xs">
                          <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-lg bg-muted/60 px-2 py-1 text-muted-foreground">
                            {fromName && <TeamCrest name={fromName} logo={fromClub?.logo_url ?? r.from_club_logo_url} className="h-4 w-4 shrink-0" rounded="rounded" />}
                            <span className="truncate">{fromName ? tx(fromName) : t("player.freeAgent")}</span>
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-primary rtl:rotate-180" />
                          <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-lg bg-primary/8 px-2 py-1 font-semibold text-foreground">
                            {toName && <TeamCrest name={toName} logo={toClub?.logo_url ?? r.to_club_logo_url} className="h-4 w-4 shrink-0" rounded="rounded" />}
                            <span className="truncate">{toName ? tx(toName) : (deal === "Retired" ? tx("Retired") : t("player.freeAgent"))}</span>
                          </span>
                        </div>
                      </div>
                    );

                    const cls = "block w-full text-start overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-primary/40 hover:bg-accent/35";
                    if (isTemp && person) {
                      return (
                        <button key={r.id} type="button" onClick={() => setTempPlayer({ name: person.name, photo_url: person.photo_url, position: person.position ?? null })} className={cls}>
                          {cardContent}
                        </button>
                      );
                    }
                    if (person && isCoach) {
                      return <Link key={r.id} to="/coaches/$id" params={{ id: person.id }} className={cls}>{cardContent}</Link>;
                    }
                    if (person) {
                      return <Link key={r.id} to="/players/$id" params={{ id: person.id }} className={cls}>{cardContent}</Link>;
                    }
                    return <div key={r.id} className={cls}>{cardContent}</div>;
                  })}
                </div>
              </section>
            ))}
          </div>
        </LineupPortraits>
      )}
    </AppShell>
  );
}