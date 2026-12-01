import { ShareCardButton } from "@/components/share-image";
import { drawNewsCard } from "@/lib/share-cards";
import { TeamCrest } from "@/components/team-crest";
import { PlayerAvatar } from "@/components/player-avatar";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppShell, BackButton, EmptyState, LoadingSkeleton } from "@/components/app-shell";
import { supabase, type Match, type NewsPost, type Team } from "@/lib/db";
import { useAutoTranslate, useDates, useNum } from "@/lib/auto-translate";
import { useI18n } from "@/lib/i18n";
import { estimateReadingMinutes, rankRelatedNews } from "@/lib/news-helpers";
import { ChevronRight, Clock } from "lucide-react";

export const Route = createFileRoute("/news/$slug")({
  head: ({ params }) => ({
    meta: [
      { title: `${params.slug.replace(/-/g, " ")} — MaScores` },
      { name: "description", content: "Full article on MaScores." },
      { property: "og:title", content: "MaScores news" },
      { property: "og:description", content: "Full article on MaScores." },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ArticlePage,
});

type EnrichedArticle = NewsPost & {
  competition?: { id: string; slug: string; name: string; name_ar: string | null; logo_url: string | null } | null;
  team?: { id: string; name: string; logo_url: string | null } | null;
  player?: { id: string; name: string; photo_url: string | null } | null;
};

type RelatedMatch = Match & {
  home: Pick<Team, "id" | "name" | "logo_url"> | null;
  away: Pick<Team, "id" | "name" | "logo_url"> | null;
  competition: { id: string; slug: string; name: string; name_ar: string | null; logo_url: string | null } | null;
};

function ArticlePage() {
  const { slug } = Route.useParams();
  const q = useQuery({
    queryKey: ["news", slug],
    queryFn: async () => {
      const { data } = await supabase
        .from("news_posts")
        .select("*, competition:competition_id(id,slug,name,name_ar,logo_url), team:team_id(id,name,logo_url), player:player_id(id,name,photo_url)")
        .eq("slug", slug)
        .not("published_at", "is", null)
        .lte("published_at", new Date().toISOString())
        .maybeSingle();
      return data as unknown as EnrichedArticle | null;
    },
  });
  const n = q.data ?? null;

  const relatedMatch = useQuery({
    enabled: Boolean(n?.team_id || n?.competition_id),
    queryKey: ["news-related-match", n?.id, n?.team_id, n?.competition_id],
    queryFn: async () => {
      if (!n) return null;
      let query = supabase
        .from("matches")
        .select("*, home:home_team_id(id,name,logo_url), away:away_team_id(id,name,logo_url), competition:competition_id(id,slug,name,name_ar,logo_url)")
        .not("kickoff_at", "is", null);
      if (n.team_id) query = query.or(`home_team_id.eq.${n.team_id},away_team_id.eq.${n.team_id}`);
      else if (n.competition_id) query = query.eq("competition_id", n.competition_id);
      const { data } = await query.order("kickoff_at", { ascending: false }).limit(8);
      const list = (data ?? []) as unknown as RelatedMatch[];
      if (list.length === 0) return null;
      const anchor = new Date(n.published_at ?? n.created_at).getTime();
      return list.slice().sort((a, b) => {
        const aDiff = Math.abs(new Date(a.kickoff_at ?? 0).getTime() - anchor);
        const bDiff = Math.abs(new Date(b.kickoff_at ?? 0).getTime() - anchor);
        return aDiff - bDiff;
      })[0] ?? null;
    },
  });

  const relatedStories = useQuery({
    enabled: Boolean(n?.id),
    queryKey: ["news-related-stories", n?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("news_posts")
        .select("id,slug,title,title_ar,excerpt,excerpt_ar,cover_url,published_at,team_id,competition_id,player_id,author_display,body_markdown,body_markdown_ar")
        .not("published_at", "is", null)
        .lte("published_at", new Date().toISOString())
        .order("published_at", { ascending: false })
        .limit(24);
      return (data ?? []) as NewsPost[];
    },
  });

  const { lang } = useI18n();
  const num = useNum();
  const dates = useDates();
  const more = n ? rankRelatedNews(n, relatedStories.data ?? [], 3) : [];
  const rm = relatedMatch.data ?? null;
  const tx = useAutoTranslate([
    n?.title,
    n?.excerpt,
    n?.body_markdown,
    n?.competition?.name,
    n?.team?.name,
    n?.player?.name,
    rm?.home?.name,
    rm?.away?.name,
    rm?.competition?.name,
    ...more.flatMap((m) => [m.title, m.excerpt]),
  ]);
  if (q.isLoading) return <AppShell><LoadingSkeleton /></AppShell>;
  if (!n) return <AppShell><EmptyState title={tx("Article not found")} /></AppShell>;

  const headline = lang === "ar" && n.title_ar ? n.title_ar : tx(n.title);
  const summary = lang === "ar" && n.excerpt_ar ? n.excerpt_ar : tx(n.excerpt);
  const bodyText = lang === "ar" && n.body_markdown_ar ? n.body_markdown_ar : tx(n.body_markdown);
  const mins = estimateReadingMinutes(bodyText);
  const compTitle = n.competition ? (lang === "ar" && n.competition.name_ar ? n.competition.name_ar : tx(n.competition.name)) : null;

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl">
        <BackButton />
        <article className="overflow-hidden rounded-3xl border border-border bg-card">
          <div className="p-5 sm:p-8">
            {(n.competition || n.team || n.player) && (
              <div className="mb-3 flex flex-wrap items-center gap-1.5">
                {n.competition && (
                  <Link to="/competitions/$slug" params={{ slug: n.competition.slug }} className="inline-flex items-center gap-1.5 rounded-full bg-primary/12 px-3 py-1 text-xs font-semibold text-primary hover:bg-primary/20">
                    {n.competition.logo_url && <img src={n.competition.logo_url} alt="" className="h-3.5 w-3.5 object-contain" />}
                    <span>{compTitle}</span>
                  </Link>
                )}
                {n.team && (
                  <Link to="/teams/$id" params={{ id: n.team.id }} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1 text-xs font-semibold text-foreground hover:border-primary/50">
                    <TeamCrest name={n.team.name} logo={n.team.logo_url} className="h-3.5 w-3.5" rounded="rounded" />
                    <span>{tx(n.team.name)}</span>
                  </Link>
                )}
                {n.player && (
                  <Link to="/players/$id" params={{ id: n.player.id }} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-xs font-semibold text-foreground hover:border-primary/50">
                    <PlayerAvatar src={n.player.photo_url} name={n.player.name} className="h-4 w-4" />
                    <span>{tx(n.player.name)}</span>
                  </Link>
                )}
              </div>
            )}

            <h1 className="text-2xl font-black leading-tight tracking-tight text-foreground sm:text-4xl">{headline}</h1>

            {summary && (
              <p className="mt-3 text-base leading-relaxed text-muted-foreground sm:text-lg">{summary}</p>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-y border-border/70 py-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                {n.author_display && <span className="font-semibold text-foreground">{n.author_display}</span>}
                {n.published_at && <span>{n.author_display ? "· " : ""}{num(dates.date(n.published_at, { dateStyle: "long" }))}</span>}
                <span className="inline-flex items-center gap-1">
                  · <Clock className="h-3.5 w-3.5" /> {num(String(mins))} {tx("min read")}
                </span>
              </div>
              <ShareCardButton
                title={headline}
                label={lang === "ar" ? "مشاركة الخبر" : "Share news"}
                render={() => drawNewsCard({
                  title: headline,
                  summary: n.excerpt ? tx(n.excerpt) : null,
                  date: n.published_at ? num(dates.date(n.published_at, { dateStyle: "long" })) : null,
                  cover: n.cover_url,
                  rtl: lang === "ar",
                })}
              />
            </div>
          </div>

          {n.cover_url && (
            <div className="relative w-full bg-muted/30">
              <img src={n.cover_url} alt="" className="block h-auto w-full" />
            </div>
          )}

          <div className="p-5 sm:p-8">
            <div className="space-y-5 text-[1rem] leading-8 text-foreground/90">
              {bodyText.split(/\n{2,}/).map((para) => para.trim()).filter(Boolean).map((para, i) => (
                <p key={i} className="whitespace-pre-wrap">{para}</p>
              ))}
            </div>

            {rm && (
              <div className="mt-8 border-t border-border/70 pt-6">
                <div className="mb-2.5 text-[0.68rem] font-bold uppercase tracking-widest text-muted-foreground">
                  {tx("Related match")}
                </div>
                <Link
                  to="/matches/$id"
                  params={{ id: rm.id }}
                  className="flex items-center gap-3 rounded-2xl border border-border bg-background/70 p-3.5 transition-colors hover:border-primary/50 hover:bg-accent/35"
                >
                  <div className="min-w-0 flex-1">
                    {rm.competition && (
                      <div className="mb-2 flex items-center gap-1.5 text-[0.68rem] font-semibold text-muted-foreground">
                        {rm.competition.logo_url && <img src={rm.competition.logo_url} alt="" className="h-3.5 w-3.5 object-contain" />}
                        <span className="truncate">{lang === "ar" && rm.competition.name_ar ? rm.competition.name_ar : tx(rm.competition.name)}</span>
                      </div>
                    )}
                    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                      <div className="flex min-w-0 items-center justify-end gap-2 text-end">
                        <span className="truncate text-xs font-bold sm:text-sm">{tx(rm.home?.name) ?? "TBD"}</span>
                        <TeamCrest name={rm.home?.name} logo={rm.home?.logo_url} className="h-6 w-6 shrink-0" />
                      </div>
                      <div className="rounded-lg bg-muted px-2.5 py-1 text-center text-xs font-black tabular-nums">
                        {rm.home_score != null && rm.away_score != null
                          ? `${num(String(rm.home_score))} - ${num(String(rm.away_score))}`
                          : rm.kickoff_at
                            ? num(dates.time(rm.kickoff_at))
                            : "VS"}
                      </div>
                      <div className="flex min-w-0 items-center gap-2">
                        <TeamCrest name={rm.away?.name} logo={rm.away?.logo_url} className="h-6 w-6 shrink-0" />
                        <span className="truncate text-xs font-bold sm:text-sm">{tx(rm.away?.name) ?? "TBD"}</span>
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180" />
                </Link>
              </div>
            )}
          </div>
        </article>

        {more.length > 0 && (
          <section className="mt-8">
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-muted-foreground">{tx("Related stories")}</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              {more.map((item) => (
                <Link
                  key={item.id}
                  to="/news/$slug"
                  params={{ slug: item.slug }}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-primary/50"
                >
                  {item.cover_url && (
                    <div className="relative w-full bg-muted/30">
                      <img src={item.cover_url} alt="" className="block h-auto w-full" />
                    </div>
                  )}
                  <div className="flex flex-1 flex-col p-3.5">
                    <h3 className="line-clamp-2 text-sm font-bold leading-snug text-foreground group-hover:text-primary">
                      {lang === "ar" && item.title_ar ? item.title_ar : tx(item.title)}
                    </h3>
                    <div className="mt-auto pt-2 text-[0.68rem] text-muted-foreground">
                      {item.published_at ? num(dates.date(item.published_at)) : ""}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}