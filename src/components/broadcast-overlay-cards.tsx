import { TeamCrest } from "@/components/team-crest";
import { PlayerAvatar } from "@/components/player-avatar";
import { displayShortName } from "@/lib/short-name";
import {
  formatEventMinute,
  overlayEventCopy,
  type BroadcastEventPopup,
  type BroadcastFormat,
  type BroadcastLang,
  type BroadcastLineupSide,
} from "@/lib/broadcast-overlay";
import type { Lineup, Player, Team } from "@/lib/db";

export type OverlayLineupRow = Lineup & {
  player: Pick<Player, "id" | "name" | "name_ar" | "short_name" | "short_name_ar" | "shirt_number" | "position" | "photo_url" | "is_temporary"> | null;
};

export type OverlayStatRow = {
  id: string;
  label: string;
  home_value: string;
  away_value: string;
};

export type OverlayTeam = Pick<Team, "id" | "name" | "name_ar" | "short_name" | "logo_url">;

function parseNumericStat(raw: string): number {
  const num = parseFloat(raw.replace(/[^\d.]/g, ""));
  return Number.isFinite(num) ? num : 0;
}

function lineupPlayerLabel(row: OverlayLineupRow, lang: BroadcastLang): string {
  if (!row.player) return "—";
  if (lang === "ar") return row.player.short_name_ar || row.player.name_ar || row.player.short_name || row.player.name;
  return displayShortName(row.player.short_name, row.player.name);
}

export function BroadcastEventBanner({
  popup,
  format,
  lang,
}: {
  popup: BroadcastEventPopup;
  format: BroadcastFormat;
  lang: BroadcastLang;
}) {
  const { title, tone } = overlayEventCopy(popup.type, lang);
  const minute = formatEventMinute(popup.minute, popup.extra);
  const accentBg =
    tone === "red"
      ? "var(--broadcast-card-red)"
      : tone === "amber"
        ? "var(--broadcast-card-yellow)"
        : "var(--broadcast-accent)";
  const accentInk = tone === "amber" ? "var(--broadcast-surface-strong)" : "var(--broadcast-ink)";
  const compact = format === "9x16";

  return (
    <div
      dir={lang === "ar" ? "rtl" : "ltr"}
      className={`broadcast-animate-in pointer-events-none flex items-stretch overflow-hidden rounded-xl border [border-color:var(--broadcast-border)] [background:var(--broadcast-surface-strong)] [box-shadow:var(--broadcast-shadow)] ${compact ? "w-full max-w-xs" : "w-96 max-w-lg"}`}
    >
      <div className="w-1.5 shrink-0" style={{ background: accentBg }} />
      <div className={`flex min-w-0 flex-1 items-center gap-3 ${compact ? "px-3 py-2.5" : "px-4 py-3"}`}>
        <div className="relative shrink-0">
          <PlayerAvatar src={popup.playerPhoto} name={popup.playerName} size={compact ? "sm" : "md"} />
          {popup.teamLogo && (
            <span className="absolute -bottom-1 -end-1 flex h-5 w-5 items-center justify-center rounded-full border [border-color:var(--broadcast-border)] [background:var(--broadcast-surface-strong)] p-0.5">
              <TeamCrest name={popup.teamName} logo={popup.teamLogo} className="h-3.5 w-3.5" />
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className="rounded px-1.5 py-0.5 text-[10px] font-black tracking-wider uppercase"
              style={{ background: accentBg, color: accentInk }}
            >
              {title}
            </span>
            {minute && (
              <span className="text-xs font-extrabold tabular-nums [color:var(--broadcast-accent-bright)]">
                {minute}
              </span>
            )}
            {popup.isTest && (
              <span className="rounded border [border-color:var(--broadcast-border)] px-1.5 py-0.5 text-[9px] font-bold uppercase [color:var(--broadcast-ink-muted)]">
                {lang === "ar" ? "تجربة" : "TEST"}
              </span>
            )}
          </div>
          <div className={`mt-1 truncate font-black leading-tight ${compact ? "text-sm" : "text-lg"}`}>
            {popup.playerName}
          </div>
          <div className="truncate text-xs [color:var(--broadcast-ink-muted)]">
            {popup.secondaryName ? `${popup.teamName} · ${popup.secondaryName}` : popup.teamName}
          </div>
        </div>
      </div>
    </div>
  );
}

export function BroadcastLineupCard({
  home,
  away,
  homeFormation,
  awayFormation,
  homeCoach,
  awayCoach,
  lineups,
  side,
  format,
  lang,
}: {
  home: OverlayTeam | null;
  away: OverlayTeam | null;
  homeFormation: string | null;
  awayFormation: string | null;
  homeCoach: string | null;
  awayCoach: string | null;
  lineups: OverlayLineupRow[];
  side: BroadcastLineupSide;
  format: BroadcastFormat;
  lang: BroadcastLang;
}) {
  const ar = lang === "ar";
  const starters = (teamId: string | undefined) =>
    lineups
      .filter((r) => r.team_id === teamId && r.is_starting)
      .sort((a, b) => (a.shirt_number ?? a.player?.shirt_number ?? 99) - (b.shirt_number ?? b.player?.shirt_number ?? 99))
      .slice(0, 11);

  const showHome = side === "both" || side === "home";
  const showAway = side === "both" || side === "away";
  const cols = showHome && showAway && format === "16x9" ? "grid-cols-2" : "grid-cols-1";

  const renderSide = (team: OverlayTeam | null, formation: string | null, coach: string | null, rows: OverlayLineupRow[]) => (
    <div className="min-w-0 rounded-xl border [border-color:var(--broadcast-border)] [background:var(--broadcast-surface)] p-3.5">
      <div className="mb-2.5 flex items-center justify-between gap-2 border-b [border-color:var(--broadcast-border)] pb-2">
        <div className="flex min-w-0 items-center gap-2">
          <TeamCrest name={team?.name} logo={team?.logo_url} className="h-6 w-6 shrink-0" />
          <span className="truncate text-sm font-black">{ar && team?.name_ar ? team.name_ar : team?.name ?? "TBD"}</span>
        </div>
        {formation && (
          <span className="shrink-0 rounded px-2 py-0.5 text-[11px] font-black tabular-nums [background:var(--broadcast-accent)]">
            {formation}
          </span>
        )}
      </div>
      {rows.length === 0 ? (
        <div className="py-5 text-center text-xs [color:var(--broadcast-ink-muted)]">
          {ar ? "لم تُنشر التشكيلة بعد" : "Starting XI not published yet"}
        </div>
      ) : (
        <div className={`grid gap-x-3 gap-y-1 ${format === "9x16" ? "grid-cols-1" : "grid-cols-2"}`}>
          {rows.map((r) => (
            <div key={r.id} className="flex items-center gap-2 py-0.5 text-xs">
              <span className="w-5 shrink-0 text-end font-black tabular-nums [color:var(--broadcast-accent-bright)]">
                {r.shirt_number ?? r.player?.shirt_number ?? "—"}
              </span>
              <span className="truncate font-semibold">{lineupPlayerLabel(r, lang)}</span>
            </div>
          ))}
        </div>
      )}
      {coach && (
        <div className="mt-2.5 border-t [border-color:var(--broadcast-border)] pt-1.5 text-[11px] [color:var(--broadcast-ink-muted)]">
          {ar ? "المدرب" : "Manager"}: <span className="font-bold [color:var(--broadcast-ink)]">{coach}</span>
        </div>
      )}
    </div>
  );

  return (
    <div
      dir={ar ? "rtl" : "ltr"}
      className={`broadcast-animate-in w-full overflow-hidden rounded-2xl border [border-color:var(--broadcast-border)] [background:var(--broadcast-surface-strong)] p-4 [box-shadow:var(--broadcast-shadow)] ${format === "9x16" ? "max-w-xs" : showHome && showAway ? "max-w-3xl" : "max-w-md"}`}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="rounded px-2 py-0.5 text-[10px] font-black tracking-widest uppercase [background:var(--broadcast-accent)]">
          {ar ? "التشكيلة الأساسية" : "STARTING XI"}
        </span>
        <span className="text-[11px] font-semibold tracking-wider uppercase [color:var(--broadcast-ink-muted)]">
          MASCORES LIVE
        </span>
      </div>
      <div className={`grid gap-3 ${cols}`}>
        {showHome && renderSide(home, homeFormation, homeCoach, starters(home?.id))}
        {showAway && renderSide(away, awayFormation, awayCoach, starters(away?.id))}
      </div>
    </div>
  );
}

export function BroadcastStatsBoard({
  home,
  away,
  homeScore,
  awayScore,
  statusLabel,
  stats,
  format,
  lang,
}: {
  home: OverlayTeam | null;
  away: OverlayTeam | null;
  homeScore: number;
  awayScore: number;
  statusLabel: string;
  stats: OverlayStatRow[];
  format: BroadcastFormat;
  lang: BroadcastLang;
}) {
  const ar = lang === "ar";
  const rows = stats.slice(0, format === "9x16" ? 6 : 8);
  return (
    <div
      dir={ar ? "rtl" : "ltr"}
      className={`broadcast-animate-in w-full overflow-hidden rounded-2xl border [border-color:var(--broadcast-border)] [background:var(--broadcast-surface-strong)] p-4 [box-shadow:var(--broadcast-shadow)] ${format === "9x16" ? "max-w-xs" : "max-w-xl"}`}
    >
      <div className="mb-3 flex items-center justify-between gap-3 border-b [border-color:var(--broadcast-border)] pb-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <TeamCrest name={home?.name} logo={home?.logo_url} className="h-7 w-7 shrink-0" />
          <span className="truncate text-sm font-black">{ar && home?.name_ar ? home.name_ar : home?.name ?? "TBD"}</span>
        </div>
        <div className="shrink-0 text-center">
          <div className="text-xl font-black leading-none tabular-nums">
            {homeScore} – {awayScore}
          </div>
          <div className="mt-0.5 text-[10px] font-bold uppercase tracking-wider [color:var(--broadcast-accent-bright)]">
            {statusLabel}
          </div>
        </div>
        <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
          <span className="truncate text-end text-sm font-black">{ar && away?.name_ar ? away.name_ar : away?.name ?? "TBD"}</span>
          <TeamCrest name={away?.name} logo={away?.logo_url} className="h-7 w-7 shrink-0" />
        </div>
      </div>
      {rows.length === 0 ? (
        <div className="py-6 text-center text-xs [color:var(--broadcast-ink-muted)]">
          {ar ? "لا توجد إحصائيات مسجلة بعد" : "No match statistics recorded yet"}
        </div>
      ) : (
        <div className="space-y-2.5">
          {rows.map((s) => {
            const hv = parseNumericStat(s.home_value);
            const av = parseNumericStat(s.away_value);
            const total = hv + av || 1;
            const hp = Math.round((hv / total) * 100);
            return (
              <div key={s.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="w-14 font-black tabular-nums">{s.home_value}</span>
                  <span className="truncate px-2 text-[11px] font-semibold uppercase tracking-wide [color:var(--broadcast-ink-muted)]">
                    {s.label}
                  </span>
                  <span className="w-14 text-end font-black tabular-nums">{s.away_value}</span>
                </div>
                <div className="flex h-1.5 overflow-hidden rounded-full [background:var(--broadcast-surface-soft)]">
                  <div className="h-full [background:var(--broadcast-accent)]" style={{ width: `${hp}%` }} />
                  <div className="h-full flex-1 [background:var(--broadcast-accent-bright)] opacity-55" />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}