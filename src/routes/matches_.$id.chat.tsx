import { useState } from "react";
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

  return (
    <AppShell>
      <div className="mx-auto flex h-[calc(100dvh-1rem-var(--sa-top))] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-border/80 bg-card shadow-sm sm:h-[calc(100dvh-4.5rem)]">
        {/* Live Match Context Header */}
        <div className="relative shrink-0 overflow-hidden bg-[var(--sports-header-surface)] px-3 py-3 text-[var(--sports-header-foreground)] sm:px-4">
          <SportsHeaderBackground start="var(--primary)" end="var(--sports-header-surface)" />
          <div className="relative z-10 flex items-center gap-2">
            <BackButton iconOnly fallbackTo={`/matches/${id}`} className="h-9 w-9 shrink-0 text-[var(--sports-header-foreground)] hover:bg-[var(--sports-header-chip)]" />
            {m ? (
              <Link to="/matches/$id" params={{ id }} className="flex min-w-0 flex-1 items-center justify-center gap-2">
                <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
                  <span className="truncate text-xs font-extrabold sm:text-sm">{homeName}</span>
                  <TeamCrest name={m.home?.name} logo={m.home?.logo_url} className="h-6 w-6 shrink-0" />
                </div>
                <div className="shrink-0 rounded-full bg-[var(--sports-header-chip)] px-2.5 py-1 text-center backdrop-blur-sm">
                  <div className={`font-mono text-xs font-black tabular-nums ${isLive ? "text-match-live" : ""}`}>
                    {showScore ? `${num(m.home_score ?? 0)} - ${num(m.away_score ?? 0)}` : tx(STATUS_LABELS[m.status] ?? "vs")}
                  </div>
                </div>
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <TeamCrest name={m.away?.name} logo={m.away?.logo_url} className="h-6 w-6 shrink-0" />
                  <span className="truncate text-xs font-extrabold sm:text-sm">{awayName}</span>
                </div>
              </Link>
            ) : (
              <h1 className="flex flex-1 items-center gap-2 text-base font-extrabold">
                <MessageCircle className="h-4 w-4 text-primary" /> {tx("Match chat")}
              </h1>
            )}
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--sports-header-chip)] px-2.5 py-1 text-[0.68rem] font-bold tabular-nums backdrop-blur-sm">
              <MessageCircle className="h-3 w-3 text-primary" /> {num(count)}
            </span>
          </div>
        </div>

        {/* Full-Height Live Chat Stream & Pinned Composer */}
        <MatchChat matchId={id} fullHeight onCountChange={setCount} />
      </div>
    </AppShell>
  );
}
