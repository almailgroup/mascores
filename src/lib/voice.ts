import { supabase } from "@/integrations/supabase/client";

/** Shared helpers for voice rooms: generated covers, invite links and labels. */

export type VoiceRoom = {
  id: string;
  host_id: string;
  title: string;
  description: string | null;
  photo_url: string | null;
  visibility: "public" | "private";
  invite_code?: string;
  status: "live" | "ended";
  started_at: string;
  ended_at: string | null;
  match_id?: string | null;
  room_kind?: "room" | "private_call";
  direct_peer_id?: string | null;
};

export type VoiceHost = { id: string; display_name: string | null; avatar_url: string | null; followers: number };

const PALETTES = [
  ["#0f172a", "#2563eb"],
  ["#0c1935", "#3b82f6"],
  ["#111827", "#1d4ed8"],
  ["#082032", "#0891b2"],
  ["#17172b", "#4f46e5"],
  ["#0f172a", "#0284c7"],
];

function hash(text: string) {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Deterministic cover art for rooms with no uploaded photo — no AI credits needed. */
export function generatedCover(title: string) {
  const seed = hash(title || "voice room");
  const [from, to] = PALETTES[seed % PALETTES.length]!;
  const initials = (title || "V")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join("");
  const angle = seed % 90;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600"><defs><linearGradient id="g" gradientTransform="rotate(${angle} 0.5 0.5)"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="600" height="600" fill="url(#g)"/><circle cx="${120 + (seed % 300)}" cy="${90 + (seed % 200)}" r="180" fill="#ffffff" opacity="0.08"/><circle cx="${420 - (seed % 250)}" cy="${520 - (seed % 180)}" r="140" fill="#ffffff" opacity="0.06"/><text x="50%" y="52%" text-anchor="middle" dominant-baseline="middle" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="220" font-weight="800" fill="#ffffff" opacity="0.9">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function roomCover(room: { title: string; photo_url: string | null }) {
  return room.photo_url && room.photo_url.trim() ? room.photo_url : generatedCover(room.title);
}

export function inviteLink(code: string) {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return `${origin}/voice?code=${encodeURIComponent(extractInviteCode(code))}`;
}

/** Accepts either a raw 6+ character invite code or a full MaScores invite link. */
export function extractInviteCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const urlMatch = trimmed.match(/[?&]code=([a-zA-Z0-9-]+)/i);
  const candidate = urlMatch?.[1] ?? trimmed;
  return candidate.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isValidInviteCode(raw: string): boolean {
  return extractInviteCode(raw).length >= 6;
}

export function liveFor(startedAt: string, lang: "en" | "ar") {
  const mins = Math.max(0, Math.round((Date.now() - new Date(startedAt).getTime()) / 60000));
  if (mins < 60) return lang === "ar" ? `${mins} د` : `${mins} min`;
  const hours = Math.floor(mins / 60);
  return lang === "ar" ? `${hours} س ${mins % 60} د` : `${hours}h ${mins % 60}m`;
}

/** Public profile names only: never expose email prefixes or opaque IDs. */
type VoiceProfile = { id: string; display_name: string | null; avatar_url: string | null };
const profileCache = new Map<string, { at: number; value: VoiceProfile }>();
const PROFILE_TTL = 60000;

export async function voiceProfiles(ids: string[]) {
  const unique = [...new Set(ids.filter(Boolean))];
  const now = Date.now();
  await Promise.all(unique.filter((id) => {
    const hit = profileCache.get(id);
    return !hit || now - hit.at > PROFILE_TTL;
  }).map(async (id) => {
    const { data } = await supabase.rpc("public_profile", { _id: id });
    const profile = data?.[0];
    profileCache.set(id, { at: Date.now(), value: { id, display_name: profile?.display_name?.trim() || (profile?.username ? `@${profile.username}` : null), avatar_url: profile?.avatar_url ?? null } });
  }));
  return unique.map((id) => profileCache.get(id)?.value).filter((profile): profile is VoiceProfile => !!profile);
}
