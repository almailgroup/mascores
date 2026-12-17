import { describe, expect, it } from "vitest";
import { chronologicalCompetitionBlocks } from "./competition-match-order";

const fixture = (id: string, round: string, date: string | null) => ({ id, round, kickoff_at: date });
const identity = (m: { round: string }) => ({ round: m.round, group: null });

describe("competition date order", () => {
  it("places rescheduled rounds 5 and 7 after December round 11", () => {
    const blocks = chronologicalCompetitionBlocks([
      fixture("r5old", "5", "2026-10-01T15:00:00Z"),
      fixture("r5later", "5", "2026-12-18T14:25:00Z"),
      fixture("r7", "7", "2026-12-18T16:40:00Z"),
      fixture("r11", "11", "2026-12-14T15:00:00Z"),
      fixture("r5today", "5", "2026-12-17T15:45:00Z"),
    ], identity);
    expect(blocks.map(b => b.round)).toEqual(["5", "11", "5", "7"]);
    expect(blocks.flatMap(b => b.matches.map(m => m.id))).toEqual(["r5old", "r11", "r5today", "r5later", "r7"]);
  });
  it("keeps undated fixtures visible after known dates", () => {
    const blocks = chronologicalCompetitionBlocks([fixture("unknown", "1", null), fixture("dated", "2", "2026-12-17")], identity);
    expect(blocks.flatMap(b => b.matches.map(m => m.id))).toEqual(["dated", "unknown"]);
  });
  it("keeps an undated postponed match with its round's original block, not the rescheduled one", () => {
    const blocks = chronologicalCompetitionBlocks([
      fixture("r5old", "5", "2026-10-18T15:00:00Z"),
      fixture("r6", "6", "2026-10-24T15:00:00Z"),
      fixture("r5replayed", "5", "2026-12-17T15:45:00Z"),
      fixture("r5postponed", "5", null),
    ], identity);
    expect(blocks.map(b => b.round)).toEqual(["5", "6", "5"]);
    expect(blocks[0]?.matches.map(m => m.id)).toEqual(["r5old", "r5postponed"]);
  });
  it("separates group labels without overriding dates", () => {
    const blocks = chronologicalCompetitionBlocks([fixture("b", "1", "2026-12-17"), fixture("a", "1", "2026-12-18")], m => ({ round: m.round, group: m.id }));
    expect(blocks.map(b => b.group)).toEqual(["b", "a"]);
  });
});