import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { MessageCircle } from "lucide-react";
import { AppShell, BackButton } from "@/components/app-shell";
import { MatchChat } from "@/components/match-chat";
import { TeamCrest } from "@/components/team-crest";
import { SportsHeaderBackground } from "@/components/sports-header-background";
import { supabase, STATUS_LABELS } from "@/lib/db";
import { useI18n } from "@/lib/i18n";
import { useNum, useTx } from "@/lib/auto-translate";

export const Route = createFileRoute("/matches_/$id/chat")({
  head: () => ({
    meta: [
      { title: "Match chat — MaScores" },
      { name: "description", content: "Join the live match chat with other supporters." },
      { property: "og:title", content: "Match chat — MaScores" },
      { property: "og:description", content: "Join the live match chat with other supporters." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MatchChatPage,
});

function MatchChatPage() {
  const { id } = Route.useParams();
  const tx = useTx();
  const num = useNum();
  const { lang } = useI18n();
  const ar = lang === "ar";
  const [count, setCount] = useState(0);
  const [vvBox, setVvBox] = useState<{ height: number; top: number; keyboardOpen: boolean } | null>(null);

  // Keep the mobile full-screen chat locked to the exact iOS visualViewport so the
  // header stays pinned and the composer sits flush above the iPhone keyboard.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 767px)");
    const html = document.documentElement;
    const body = document.body;
    let prevHtmlOverflow = "";
    let prevBodyOverflow = "";
    let locked = false;

    const sync = () => {
      if (!mq.matches) {
        setVvBox(null);
        if (locked) {
          html.style.overflow = prevHtmlOverflow;
          body.style.overflow = prevBodyOverflow;
          locked = false;
        }
        return;
      }
      if (!locked) {
        prevHtmlOverflow = html.style.overflow;
        prevBodyOverflow = body.style.overflow;
        html.style.overflow = "hidden";
        body.style.overflow = "hidden";
        locked = true;
      }
      const vv = window.visualViewport;
      if (vv) {
        const height = Math.round(vv.height);
        const top = Math.max(0, Math.round(vv.offsetTop));
        const keyboardOpen = window.innerHeight - vv.height > 120;
        setVvBox({ height, top, keyboardOpen });
      } else {
        setVvBox({ height: window.innerHeight, top: 0, keyboardOpen: false });
      }
    };

    sync();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", sync);
    vv?.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    mq.addEventListener("change", sync);

    return () => {
      vv?.removeEventListener("resize", sync);
      vv?.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
      mq.removeEventListener("change", sync);
      if (locked) {
        html.style.overflow = prevHtmlOverflow;
        body.style.overflow = prevBodyOverflow;
      }
    };
  }, []);

  const matchQ = useQuery({
    queryKey: ["match-chat-header", id],
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("matches")
        .select("id, status, home_score, away_score, home:home_team_id(id,name,name_ar,logo_url), away:away_team_id(id,name,name_ar,logo_url), competition:competition_id(name,name_ar)")
        .eq("id", id)
        .maybeSingle();
      return data as unknown as {
        id: string;
        status: string;
        home_score: number | null;
        away_score: number | null;
        home: { id: string; name: string; name_ar: string | null; logo_url: string | null } | null;
        away: { id: string; name: string; name_ar: string | null; logo_url: string | null } | null;
        competition: { name: string; name_ar: string | null } | null;
      } | null;
    },
  });

  const m = matchQ.data;
  const isLive = m?.status === "live" || m?.status === "ht" || m?.status === "et" || m?.status === "pen";
  const showScore = m && !["scheduled", "postponed", "cancelled"].includes(m.status);
  const homeName = m?.home ? (ar && m.home.name_ar ? m.home.name_ar : tx(m.home.name)) : "";
  const awayName = m?.away ? (ar && m.away.name_ar ? m.away.name_ar : tx(m.away.name)) : "";
  const statusText = m ? tx(STATUS_LABELS[m.status] ?? (showScore ? "" : "vs")) : "";
  const keyboardOpen = vvBox?.keyboardOpen === true;
  const mobileStyle = vvBox ? { top: `${vvBox.top}px`, height: `${vvBox.height}px` } : undefined;

  return (
    <AppShell fullScreen>
      <div
        data-no-pull-refresh
        style={mobileStyle}
        className="fixed inset-x-0 top-0 z-30 flex h-[100dvh] w-full flex-col overflow-hidden bg-background md:static md:mx-auto md:h-[calc(100dvh-9.5rem)] md:rounded-3xl md:border md:border-border/80 md:bg-card md:shadow-sm"
      >
        {/* Edge-to-Edge Live Match Context Header */}
        <div
          className="relative shrink-0 overflow-hidden bg-[var(--sports-header-surface)] px-3 pb-2.5 text-[var(--sports-header-foreground)] md:px-4 md:pt-3"
          style={{ paddingTop: "max(0.5rem, var(--sa-top))" }}
        >
          <SportsHeaderBackground start="var(--primary)" end="var(--sports-header-surface)" />
          <div className="relative z-10 space-y-1.5">
            {/* Row 1: Navigation bar (44px tap targets) */}
            <div className="grid min-h-11 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
              <BackButton
                iconOnly
                fallbackTo={`/matches/${id}`}
                className="h-10 w-10 shrink-0 rounded-full text-[var(--sports-header-foreground)] hover:bg-[var(--sports-header-chip)]"
              />
              {m ? (
                <Link
                  to="/matches/$id"
                  params={{ id }}
                  className="mx-auto flex min-w-0 max-w-full items-center justify-center gap-2.5 rounded-full bg-[var(--sports-header-chip)] px-3 py-1.5 backdrop-blur-sm transition active:scale-[0.98]"
                >
                  <TeamCrest name={m.home?.name} logo={m.home?.logo_url} className="h-6 w-6 shrink-0" />
                  <div className="flex shrink-0 items-center gap-1.5">
                    {isLive && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-match-live" />}
                    <span className={`font-mono text-xs font-black tabular-nums sm:text-sm ${isLive ? "text-match-live" : ""}`}>
                      {showScore ? `${num(m.home_score ?? 0)} - ${num(m.away_score ?? 0)}` : statusText || "vs"}
                    </span>
                  </div>
                  <TeamCrest name={m.away?.name} logo={m.away?.logo_url} className="h-6 w-6 shrink-0" />
                </Link>
              ) : (
                <h1 className="flex min-w-0 items-center justify-center gap-2 truncate text-sm font-extrabold sm:text-base">
                  <MessageCircle className="h-4 w-4 shrink-0 text-primary" /> {tx("Match chat")}
                </h1>
              )}
              <span className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-[var(--sports-header-chip)] px-2.5 text-xs font-bold tabular-nums backdrop-blur-sm">
                <MessageCircle className="h-3.5 w-3.5 text-primary" /> {num(count)}
              </span>
            </div>

            {/* Row 2: Readable full team names (auto-hides while iPhone keyboard is open) */}
            {m && !keyboardOpen && (
              <Link
                to="/matches/$id"
                params={{ id }}
                className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-1 text-[0.72rem] font-bold text-[var(--sports-header-foreground)]/90 sm:text-xs"
              >
                <span className="truncate text-end">{homeName}</span>
                <span className="shrink-0 text-[0.62rem] font-semibold uppercase tracking-wide text-[var(--sports-header-foreground)]/60">
                  {showScore && statusText ? statusText : "vs"}
                </span>
                <span className="truncate text-start">{awayName}</span>
              </Link>
            )}
          </div>
        </div>

        {/* Full-Height Live Chat Stream & Pinned Composer */}
        <MatchChat matchId={id} fullHeight keyboardOpen={keyboardOpen} onCountChange={setCount} />
      </div>
    </AppShell>
  );
}
