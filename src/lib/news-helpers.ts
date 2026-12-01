import type { NewsPost } from "@/lib/db";

/** Estimate reading time in minutes from article text (handles English & Arabic word lengths). */
export function estimateReadingMinutes(text: string | null | undefined): number {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return 1;
  const words = clean.split(" ").filter(Boolean).length;
  return Math.max(1, Math.round(words / 180));
}

/** Pick up to `limit` related stories, preferring matching team or competition before recency. */
export function rankRelatedNews<T extends Pick<NewsPost, "id" | "team_id" | "competition_id" | "player_id" | "published_at">>(
  current: Pick<NewsPost, "id" | "team_id" | "competition_id" | "player_id">,
  candidates: T[],
  limit = 3,
): T[] {
  return candidates
    .filter((item) => item.id !== current.id)
    .map((item) => {
      let score = 0;
      if (current.player_id && item.player_id === current.player_id) score += 3;
      if (current.team_id && item.team_id === current.team_id) score += 2;
      if (current.competition_id && item.competition_id === current.competition_id) score += 1;
      return { item, score };
    })
    .sort((a, b) => b.score - a.score || (b.item.published_at ?? "").localeCompare(a.item.published_at ?? ""))
    .slice(0, limit)
    .map((entry) => entry.item);
}