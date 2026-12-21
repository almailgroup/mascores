import { portraitSource } from "@/lib/portrait-source";
import { useState } from "react";
import { Play } from "lucide-react";
import { TeamCrest } from "@/components/team-crest";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useTx } from "@/lib/auto-translate";
import { useLogoAccent } from "@/lib/logo-accent";
import { highlightPlayerSource } from "@/lib/highlight-player";

type Side = { name?: string | null; logo?: string | null; photo?: string | null };

/** Team-colored highlight poster with playback contained inside MaScores. */
export function MatchHighlightCard({ href, home, away, score, leagueLogo }: { href: string; home: Side; away: Side; score: string; leagueLogo?: string | null }) {
  const tx = useTx();
  const [open, setOpen] = useState(false);
  const homeAccent = useLogoAccent(home.logo);
  const awayAccent = useLogoAccent(away.logo);
  const homeColor = homeAccent?.color ?? "var(--primary)";
  const awayColor = awayAccent?.color ?? "var(--primary)";
  const source = highlightPlayerSource(href);
  const [h, a] = score.includes("-") ? score.split("-").map((s) => s.trim()) : [score, ""];
  const portrait = (side: Side, accent: string) => (
    <div className="relative flex flex-col items-center">
      <div className="relative h-24 w-24 rounded-full p-[3px] shadow-2xl sm:h-32 sm:w-32" style={{ background: `linear-gradient(135deg, ${accent}, var(--sports-header-foreground))` }}>
        <div className="h-full w-full overflow-hidden rounded-full bg-[var(--sports-header-foreground)]">
          {side.photo
            ? <img src={portraitSource(side.photo)} alt={side.name ?? ""} draggable={false} className="h-full w-full object-cover object-top" />
            : <div className="grid h-full w-full place-items-center"><TeamCrest name={side.name} logo={side.logo} className="h-14 w-14" /></div>}
        </div>
        {side.photo && <span className="absolute -bottom-1 -right-1 grid h-9 w-9 place-items-center rounded-full bg-[var(--sports-header-foreground)] p-1 shadow-lg">
          <TeamCrest name={side.name} logo={side.logo} className="h-7 w-7" />
        </span>}
      </div>
      <span className="mt-2 max-w-[7.5rem] truncate text-center text-xs font-bold text-[var(--sports-header-foreground)]">{tx(side.name)}</span>
    </div>
  );

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} dir="ltr" aria-label={tx("Watch highlights") ?? "Watch highlights"}
        className="group relative block w-full overflow-hidden rounded-3xl transition-transform duration-150 ease-out active:scale-[0.97] active:brightness-95 bg-[var(--sports-header-surface)] px-4 pb-5 pt-4 text-start shadow-xl ring-1 ring-border">
        <div className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(circle at 15% 60%, color-mix(in oklab, ${homeColor} 58%, transparent), transparent 55%), radial-gradient(circle at 85% 60%, color-mix(in oklab, ${awayColor} 58%, transparent), transparent 55%)` }} />
        <div className="pointer-events-none absolute inset-0 opacity-[0.07] [background:repeating-linear-gradient(90deg,var(--sports-header-foreground)_0_1px,transparent_1px_28px)]" />
        <div className="relative flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[0.65rem] font-black uppercase tracking-[0.25em] text-[var(--sports-header-foreground)]">
            <Play className="h-3.5 w-3.5 fill-current" />{tx("Highlights")}
          </span>
          {leagueLogo && <img src={leagueLogo} alt="" className="h-7 w-7 rounded-full bg-[var(--sports-header-foreground)] object-contain p-0.5" />}
        </div>
        <div className="relative mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          {portrait(home, homeColor)}
          <div className="flex flex-col items-center gap-3">
            <div className="flex items-center gap-1.5 text-4xl font-black tabular-nums leading-none text-[var(--sports-header-foreground)]">
              <span>{h}</span>{a !== "" && <><span className="text-2xl opacity-50">-</span><span>{a}</span></>}
            </div>
            <span className="grid h-11 w-11 place-items-center rounded-full bg-[var(--sports-header-foreground)] text-[var(--sports-header-surface)] shadow-xl transition group-hover:scale-110 group-active:scale-90 motion-safe:animate-[pulse_2.4s_ease-in-out_infinite]">
              <Play className="ms-0.5 h-5 w-5 fill-current" />
            </span>
          </div>
          {portrait(away, awayColor)}
        </div>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="z-[160] flex flex-col h-[100dvh] w-screen max-w-none gap-0 overflow-hidden rounded-none border-0 bg-[var(--sports-header-surface)] p-0 text-[var(--sports-header-foreground)] sm:h-auto sm:max-h-[92dvh] sm:w-[min(94vw,72rem)] sm:max-w-6xl sm:rounded-3xl sm:border sm:border-border [&>button]:z-10 [&>button]:grid [&>button]:h-10 [&>button]:w-10 [&>button]:place-items-center [&>button]:rounded-full [&>button]:bg-[var(--sports-header-foreground)] [&>button]:text-[var(--sports-header-surface)] [&>button]:shadow-lg [&>button]:opacity-100 [&>button]:top-[calc(var(--sa-top)+0.6rem)] sm:[&>button]:top-3 pt-[var(--sa-top)] sm:pt-0">
          <DialogHeader className="flex-row items-center justify-between gap-4 border-b border-[var(--sports-header-chip)] px-4 py-3 pe-16 text-start sm:px-5 sm:pe-16">
            <div><DialogTitle className="text-base font-black">{tx("Highlights")}</DialogTitle><DialogDescription className="mt-0.5 text-xs text-[var(--sports-header-foreground)]/65">{tx(home.name)} {h}{a !== "" ? ` – ${a}` : ""} {tx(away.name)}</DialogDescription></div>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 items-center justify-center bg-[var(--sports-header-surface)]">
            {source?.kind === "video" ? (
              <video src={source.url} controls autoPlay playsInline className="aspect-video max-h-[calc(100dvh-8rem)] w-full bg-black object-contain sm:max-h-[calc(92dvh-5rem)]" />
            ) : source ? (
              <iframe key={source.url} src={source.url} title={tx("Match highlights") ?? "Match highlights"} className="aspect-video h-auto max-h-[calc(100dvh-8rem)] w-full border-0 bg-black sm:max-h-[calc(92dvh-5rem)]" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
            ) : <p className="p-8 text-center text-sm text-[var(--sports-header-foreground)]/70">{tx("This highlight video is unavailable.")}</p>}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
