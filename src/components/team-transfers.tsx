import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, CalendarClock, ChevronRight } from "lucide-react";
import { supabase, type Transfer } from "@/lib/db";
import { useDates, useNum, useTx } from "@/lib/auto-translate";
import { useI18n } from "@/lib/i18n";
import { EmptyState, LoadingSkeleton } from "@/components/app-shell";
import { LineupPortraits, PlayerAvatar } from "@/components/player-avatar";
import { FlagIcon } from "@/components/flag";
import { TeamCrest } from "@/components/team-crest";
import { SeasonMenu } from "@/components/season-menu";
import { TemporaryPlayerDialog, type TemporaryPlayerInfo } from "@/components/temporary-player-dialog";
import {
  counterpartyClub,
  groupClubTransfers,
  isScheduledMove,
  transferSeasons,
  type ClubTransferDirection,
  type ClubTransferFilter,
} from "@/lib/club-transfers";

type PersonMeta = {
  id: string;
  name: string;
  photo_url: string | null;
  position?: string | null;
  nationality?: string | null;
  nationality_code?: string | null;
  is_temporary?: boolean | null;
};

type ClubMeta = { id: string; name: string; logo_url: string | null };

type EnrichedTransfer = Transfer & {
  person: PersonMeta | null;
};

const DEAL_TONE: Record<string, string> = {
  Transfer: "bg-primary/12 text-primary",
  Appointed: "bg-primary/12 text-primary",
  "Youth promotion": "bg-primary/12 text-primary",
  Loan: "bg-warning/15 text-warning-foreground dark:text-warning",
  "Loan return": "bg-warning/15 text-warning-foreground dark:text-warning",
  "Free agent": "bg-muted text-muted-foreground",
  Left: "bg-destructive/12 text-destructive",
  Retired: "bg-destructive/12 text-destructive",
};

/** Structured, direction-aware club transfer ledger with season and IN/OUT filtering. */
export function TeamTransfers({ teamId, teamName }: { teamId: string; teamName: string }) {
  const tx = useTx();
  const num = useNum();
  const dates = useDates();
  const { t: tr } = useI18n();
  const [selectedSeason, setSelectedSeason] = useState<string | null>(null);
  const [filter, setFilter] = useState<ClubTransferFilter>("all");
  const [tempPlayer, setTempPlayer] = useState<TemporaryPlayerInfo | null>(null);

  const q = useQuery({
    queryKey: ["team-transfers-ledger", teamId, teamName],
    queryFn: async () => {
      const quoted = JSON.stringify(teamName);
      const { data } = await supabase
        .from("transfers")
        .select("*")
        .or(`from_club.eq.${quoted},to_club.eq.${quoted}`)
        .order("moved_on", { ascending: false, nullsFirst: false });
      const rows = (data ?? []) as Transfer[];
      if (rows.length === 0) return { rows: [] as EnrichedTransfer[], clubs: {} as Record<string, ClubMeta> };

      const playerIds = [...new Set(rows.filter((r) => r.person_type === "player").map((r) => r.person_id))];
      const coachIds = [...new Set(rows.filter((r) => r.person_type === "coach").map((r) => r.person_id))];
      const clubNames = [...new Set(rows.flatMap((r) => [r.from_club, r.to_club]).filter((v): v is string => Boolean(v && v !== teamName)))];

      const [playersRes, coachesRes, clubsRes] = await Promise.all([
        playerIds.length
          ? supabase.from("players").select("id,name,photo_url,position,nationality,nationality_code,is_temporary").in("id", playerIds)
          : Promise.resolve({ data: [] }),
        coachIds.length
          ? supabase.from("coaches").select("id,name,photo_url,nationality").in("id", coachIds)
          : Promise.resolve({ data: [] }),
        clubNames.length
          ? supabase.from("teams").select("id,name,logo_url").in("name", clubNames)
          : Promise.resolve({ data: [] }),
      ]);

      const people: Record<string, PersonMeta> = {};
      for (const p of (playersRes.data ?? []) as PersonMeta[]) people[p.id] = p;
      for (const c of (coachesRes.data ?? []) as PersonMeta[]) people[c.id] = c;
      const clubs: Record<string, ClubMeta> = {};
      for (const c of (clubsRes.data ?? []) as ClubMeta[]) clubs[c.name.toLowerCase()] = c;

      return {
        rows: rows.map((row) => ({ ...row, person: people[row.person_id] ?? null })),
        clubs,
      };
    },
  });

  const rows = q.data?.rows ?? [];
  const clubs = q.data?.clubs ?? {};
  const seasons = useMemo(() => transferSeasons(rows), [rows]);
  const seasonOptions = useMemo(() => (seasons.length > 1 ? ["all", ...seasons] : seasons), [seasons]);
  const activeSeason = selectedSeason && seasonOptions.includes(selectedSeason) ? selectedSeason : (seasons[0] ?? "all");

  const { arrivals, departures, total } = useMemo(
    () => groupClubTransfers(rows, teamName, activeSeason),
    [rows, teamName, activeSeason],
  );

  if (q.isLoading) return <LoadingSkeleton />;
  if (rows.length === 0) return <EmptyState title={tx("No transfers yet")} />;

  const inShare = total > 0 ? Math.round((arrivals.length / total) * 100) : 0;
  const showArrivals = filter === "all" ? arrivals.length > 0 : filter === "in";
  const showDepartures = filter === "all" ? departures.length > 0 : filter === "out";
  const splitLayout = filter === "all" && arrivals.length > 0 && departures.length > 0;
  const portraitSources = [...arrivals, ...departures].map((r) => r.person?.photo_url);

  const renderCard = (row: EnrichedTransfer, direction: ClubTransferDirection) => {
    const person = row.person;
    const isCoach = row.person_type === "coach";
    const isTemp = Boolean(!isCoach && person?.is_temporary);
    const other = counterpartyClub(row, direction);
    const matchedClub = other.name ? clubs[other.name.toLowerCase()] : undefined;
    const otherLogo = matchedClub?.logo_url ?? other.logoUrl;
    const otherLabel = other.name
      ? tx(other.name)
      : row.transfer_type === "Retired"
        ? tx("Retired")
        : tr("player.freeAgent");
    const deal = row.transfer_type ?? (direction === "in" ? "Transfer" : "Left");
    const scheduled = isScheduledMove(row.moved_on);
    const dateLabel = row.moved_on
      ? num(dates.date(row.moved_on, { day: "numeric", month: "short", year: "numeric" }))
      : row.season
        ? num(row.season)
        : "";
    const railTone = direction === "in" ? "bg-primary" : "bg-destructive/80";

    const inner = (
      <div className="relative flex items-center gap-3 py-3 pe-3 ps-4">
        <span aria-hidden="true" className={`pointer-events-none absolute inset-y-0 start-0 w-[3.5px] ${railTone}`} />
        <PlayerAvatar src={person?.photo_url} name={person?.name} temporary={isTemp} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-sm font-bold leading-snug text-foreground">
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
          <div className="mt-1.5 flex min-w-0 items-center gap-1.5 text-xs">
            <span className="shrink-0 text-[0.65rem] font-semibold uppercase tracking-wide text-muted-foreground">
              {tx(direction === "in" ? "From" : "To")}
            </span>
            {other.name ? (
              <TeamCrest name={other.name} logo={otherLogo} className="h-4 w-4 shrink-0" rounded="rounded" />
            ) : null}
            <span className={`truncate font-semibold ${other.name ? "text-foreground/90" : "text-muted-foreground"}`}>
              {otherLabel}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1 text-end">
          <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider ${DEAL_TONE[deal] ?? "bg-primary/12 text-primary"}`}>
            {tx(deal)}
          </span>
          {row.fee && <span className="text-xs font-bold tabular-nums text-foreground">{tx(row.fee)}</span>}
          {dateLabel && (
            <span className="inline-flex items-center gap-1 text-[0.68rem] tabular-nums text-muted-foreground">
              {scheduled && <CalendarClock className="h-3 w-3 shrink-0 text-warning-foreground dark:text-warning" />}
              <span>{scheduled ? `${tx("Scheduled")} · ${dateLabel}` : dateLabel}</span>
            </span>
          )}
        </div>
        {person && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/50 rtl:rotate-180" />}
      </div>
    );

    const cardCls = "block w-full text-start overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-primary/40 hover:bg-accent/40";
    if (isTemp && person) {
      return (
        <button key={row.id} type="button" onClick={() => setTempPlayer({ name: person.name, photo_url: person.photo_url, position: person.position ?? null })} className={cardCls}>
          {inner}
        </button>
      );
    }
    if (person && isCoach) {
      return <Link key={row.id} to="/coaches/$id" params={{ id: person.id }} className={cardCls}>{inner}</Link>;
    }
    if (person) {
      return <Link key={row.id} to="/players/$id" params={{ id: person.id }} className={cardCls}>{inner}</Link>;
    }
    return <div key={row.id} className={cardCls}>{inner}</div>;
  };

  const renderSection = (direction: ClubTransferDirection, list: EnrichedTransfer[]) => {
    const isIn = direction === "in";
    const Icon = isIn ? ArrowDownLeft : ArrowUpRight;
    return (
      <section className="min-w-0 space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <span className={`flex h-6 w-6 items-center justify-center rounded-lg ${isIn ? "bg-primary/12 text-primary" : "bg-destructive/12 text-destructive"}`}>
              <Icon className="h-3.5 w-3.5" />
            </span>
            <h2 className="text-sm font-bold tracking-tight text-foreground">{tx(isIn ? "Arrivals" : "Departures")}</h2>
          </div>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${isIn ? "bg-primary/12 text-primary" : "bg-destructive/12 text-destructive"}`}>
            {num(String(list.length))}
          </span>
        </div>
        {list.length > 0 ? (
          <div className={splitLayout ? "grid gap-2" : "grid gap-2 md:grid-cols-2"}>
            {list.map((row) => renderCard(row, direction))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-border bg-card/50 px-4 py-8 text-center text-xs text-muted-foreground">
            {tx(isIn ? "No arrivals in this season" : "No departures in this season")}
          </div>
        )}
      </section>
    );
  };

  return (
    <>
      <TemporaryPlayerDialog player={tempPlayer} onClose={() => setTempPlayer(null)} />
      <div className="space-y-4">
        <div data-no-gesture className="overflow-hidden rounded-2xl border border-border bg-card p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {seasonOptions.length > 0 ? (
              <SeasonMenu
                seasons={seasonOptions}
                value={activeSeason}
                onChange={setSelectedSeason}
                formatValue={(value) => (value === "all" ? (tx("All seasons") ?? "All seasons") : value)}
              />
            ) : (
              <span className="text-xs font-semibold text-muted-foreground">{tx("All seasons")}</span>
            )}
            <div className="flex items-center gap-2 text-xs font-bold tabular-nums">
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/12 px-2.5 py-1 text-primary">
                <ArrowDownLeft className="h-3.5 w-3.5" />
                {num(String(arrivals.length))} {tx("In")}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-destructive/12 px-2.5 py-1 text-destructive">
                <ArrowUpRight className="h-3.5 w-3.5" />
                {num(String(departures.length))} {tx("Out")}
              </span>
            </div>
          </div>

          {total > 0 && (
            <div className="mt-3 flex h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
              {arrivals.length > 0 && <div className="h-full bg-primary transition-all duration-300" style={{ width: `${inShare}%` }} />}
              {departures.length > 0 && <div className="h-full bg-destructive/80 transition-all duration-300" style={{ width: `${100 - inShare}%` }} />}
            </div>
          )}

          <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-muted/70 p-1 text-xs">
            {([
              ["all", "All", total],
              ["in", "Arrivals", arrivals.length],
              ["out", "Departures", departures.length],
            ] as const).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 font-semibold transition-colors ${filter === key ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}
              >
                <span className="truncate">{tx(label)}</span>
                <span className={`text-[0.65rem] tabular-nums ${filter === key ? "text-primary" : "opacity-70"}`}>{num(String(count))}</span>
              </button>
            ))}
          </div>
        </div>

        <LineupPortraits ready={!q.isPending} sources={portraitSources}>
          {total === 0 ? (
            <EmptyState title={tx("No transfers in this season")} />
          ) : (
            <div className={splitLayout ? "grid gap-5 lg:grid-cols-2 lg:items-start" : "space-y-5"}>
              {showArrivals && renderSection("in", arrivals)}
              {showDepartures && renderSection("out", departures)}
            </div>
          )}
        </LineupPortraits>
      </div>
    </>
  );
}