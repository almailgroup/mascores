import { Play } from "lucide-react";
import { mediaThumb } from "@/components/media-gallery";
import { TeamCrest } from "@/components/team-crest";

type Crest = { name?: string | null; logo?: string | null };

/**
 * One media design for every page (match, competition): the video's own preview when it has one,
 * otherwise a clean branded panel with the two crests or the competition logo.
 */
export function MediaCard({ url, title, source, home, away, logo, score }: {
  url: string;
  title: string;
  source?: string | null;
  home?: Crest;
  away?: Crest;
  logo?: string | null;
  score?: string | null;
}) {
  const thumb = mediaThumb(url);
  return (
    <a href={url} target="_blank" rel="noreferrer" className="group block overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-primary/50">
      <div className="relative aspect-video w-full overflow-hidden bg-linear-to-br from-primary/15 via-card to-primary/5">
        {thumb ? (
          <img src={thumb} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : home && away ? (
          <div className="grid h-full grid-cols-[1fr_auto_1fr] items-center gap-3 px-6">
            <TeamCrest name={home.name ?? ""} logo={home.logo} className="mx-auto h-16 w-16 sm:h-20 sm:w-20" />
            <span className="rounded-full border border-border bg-background/80 px-3 py-1 text-sm font-black tabular-nums" dir="ltr">{score ?? "VS"}</span>
            <TeamCrest name={away.name ?? ""} logo={away.logo} className="mx-auto h-16 w-16 sm:h-20 sm:w-20" />
          </div>
        ) : logo ? (
          <div className="grid h-full place-items-center"><img src={logo} alt="" className="h-20 w-20 object-contain" /></div>
        ) : null}
        <span className="absolute bottom-3 end-3 grid h-11 w-11 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform group-hover:scale-105">
          <Play className="h-5 w-5 translate-x-px fill-current" />
        </span>
      </div>
      <div className="p-3.5">
        {source && <div className="text-[0.65rem] font-bold uppercase tracking-wider text-primary">{source}</div>}
        <div className="mt-0.5 text-sm font-semibold leading-snug">{title}</div>
      </div>
    </a>
  );
}
