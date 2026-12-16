type FeaturedFixture = { status: string; kickoff_at: string | null; kickoff_date?: string | null; season?: string | null };

const PLAYED = ["ft", "aet", "pen", "awarded"];

function seasonStart(season: string | null | undefined): number {
  const year = season?.match(/(\d{4})/);
  return year ? Number(year[1]) : -1;
}

function when(fixture: FeaturedFixture): number {
  const raw = fixture.kickoff_at ?? (fixture.kickoff_date ? `${fixture.kickoff_date}T12:00:00` : null);
  const time = raw ? new Date(raw).getTime() : Number.NaN;
  return Number.isFinite(time) ? time : Number.NaN;
}

/**
 * The one match a club or competition page puts forward: a live game, else the next
 * scheduled one, else the most recent result of the newest season. Old seasons never
 * supply it, so a page never opens on a decades-old fixture.
 */
export function featuredMatch<T extends FeaturedFixture>(fixtures: T[], now = Date.now()): T | null {
  const live = fixtures.find((m) => m.status === "live" || m.status === "ht");
  if (live) return live;
  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);
  const upcoming = fixtures
    .filter((m) => m.status === "scheduled" && when(m) >= (m.kickoff_at ? now : dayStart.getTime()))
    .sort((a, b) => when(a) - when(b));
  if (upcoming[0]) return upcoming[0];
  const newest = Math.max(-1, ...fixtures.map((m) => seasonStart(m.season)));
  const latest = fixtures
    .filter((m) => PLAYED.includes(m.status) && seasonStart(m.season) === newest)
    .sort((a, b) => (Number.isFinite(when(b)) ? when(b) : -Infinity) - (Number.isFinite(when(a)) ? when(a) : -Infinity));
  return latest[0] ?? null;
}
