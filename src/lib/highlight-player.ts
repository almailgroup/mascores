export type HighlightPlayerSource = {
  kind: "iframe" | "video";
  url: string;
  provider: "youtube" | "instagram" | "video" | "web";
};

/** Converts public share links into players that stay inside the match page. */
export function highlightPlayerSource(raw: string): HighlightPlayerSource | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, "");

    if (host === "youtu.be" || host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      const id = host === "youtu.be"
        ? url.pathname.split("/").filter(Boolean)[0]
        : url.pathname.startsWith("/shorts/") || url.pathname.startsWith("/embed/") || url.pathname.startsWith("/live/")
          ? url.pathname.split("/").filter(Boolean)[1]
          : url.searchParams.get("v");
      if (id && /^[\w-]{6,20}$/.test(id)) {
        const start = url.searchParams.get("t") ?? url.searchParams.get("start");
        const seconds = start ? parseYoutubeStart(start) : 0;
        return {
          kind: "iframe",
          provider: "youtube",
          url: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0${seconds ? `&start=${seconds}` : ""}`,
        };
      }
    }

    if (host === "instagram.com" || host === "m.instagram.com") {
      const parts = url.pathname.split("/").filter(Boolean);
      const typeIndex = parts.findIndex((part) => ["p", "reel", "reels", "tv"].includes(part));
      const shortcode = typeIndex >= 0 ? parts[typeIndex + 1] : undefined;
      const type = parts[typeIndex] === "reels" ? "reel" : parts[typeIndex];
      if (shortcode && /^[\w-]+$/.test(shortcode) && type) {
        return { kind: "iframe", provider: "instagram", url: `https://www.instagram.com/${type}/${shortcode}/embed` };
      }
    }

    if (/\.(mp4|webm|ogv|ogg)(?:$|\?)/i.test(url.pathname + url.search)) {
      return { kind: "video", provider: "video", url: url.toString() };
    }
    return { kind: "iframe", provider: "web", url: url.toString() };
  } catch {
    return null;
  }
}

function parseYoutubeStart(value: string): number {
  if (/^\d+$/.test(value)) return Number(value);
  const match = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!match) return 0;
  return Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
}
