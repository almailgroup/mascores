import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AppShell, EmptyState, LoadingSkeleton, SectionHeader } from "@/components/app-shell";
import { TeamCrest } from "@/components/team-crest";
import { supabase, type NewsPost } from "@/lib/db";
import { useRealtime } from "@/lib/realtime";
import { useAutoTranslate, useDates, useNum } from "@/lib/auto-translate";
import { useI18n } from "@/lib/i18n";
import { estimateReadingMinutes } from "@/lib/news-helpers";
import { ArrowRight, Clock, PenLine } from "lucide-react";

export const Route = createFileRoute("/news/")({
  head: () => ({ meta: [{ title: "News — MaScores" }, { name: "description", content: "Latest football news from MaScores." }, { property: "og:title", content: "News — MaScores" }, { property: "og:description", content: "Latest football news from MaScores." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: NewsPage,
});

type EnrichedPost = NewsPost & {
  competition?: { id: string; slug: string; name: string; name_ar: string | null; logo_url: string | null } | null;
  team?: { id: string; name: string; logo_url: string | null } | null;
};

function NewsPage() {
  useRealtime(["news_posts"]);
  const [selectedComp, setSelectedComp] = useState<string>("all");
  const q = useQuery({ queryKey: ["news"], queryFn: async () => {
    const { data } = await supabase
      .from("news_posts")
      .select("*, competition:competition_id(id,slug,name,name_ar,logo_url), team:team_id(id,name,logo_url)")
      .not("published_at", "is", null)
      .lte("published_at", new Date().toISOString())
      .order("published_at", { ascending: false });
    return (data ?? []) as unknown as EnrichedPost[];
  }});
  const posts = q.data ?? [];
  const { lang, t } = useI18n();
  const num = useNum();
  const dates = useDates();
  const tx = useAutoTranslate(posts.flatMap((n) => [n.title, n.excerpt, n.competition?.name, n.team?.name]));

  const competitions = useMemo(() => {
    const map = new Map<string, NonNullable<EnrichedPost["competition"]>>();
    for (const post of posts) {
      if (post.competition) map.set(post.competition.id, post.competition);
    }
    return [...map.values()];
  }, [posts]);

  const filtered = useMemo(
    () => (selectedComp === "all" ? posts : posts.filter((p) => p.competition?.id === selectedComp)),
    [posts, selectedComp],
  );
  const [lead, ...rest] = filtered;

  const titleOf = (n: EnrichedPost) => (lang === "ar" && n.title_ar ? n.title_ar : tx(n.title));
  const excerptOf = (n: EnrichedPost) => (lang === "ar" && n.excerpt_ar ? n.excerpt_ar : tx(n.excerpt));
  const bodyOf = (n: EnrichedPost) => (lang === "ar" && n.body_markdown_ar ? n.body_markdown_ar : n.body_markdown);
  const compNameOf = (c: NonNullable<EnrichedPost["competition"]>) => (lang === "ar" && c.name_ar ? c.name_ar : tx(c.name));

  return (
    <AppShell>
      <SectionHeader
        title={t("nav.news")}
        action={
          <Link to="/contribute" className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold transition-colors hover:border-primary/50 hover:text-primary">
            <PenLine className="h-3.5 w-3.5" /> {tx("Publish news")}
          </Link>
        }
      />

      {competitions.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedComp("all")}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
              selectedComp === "all"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
            }`}
          >
            {tx("All")}
          </button>
          {competitions.map((comp) => {
            const active = selectedComp === comp.id;
            return (
              <button
                key={comp.id}
                type="button"
                onClick={() => setSelectedComp(comp.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
                }`}
              >
                {comp.logo_url && <img src={comp.logo_url} alt="" className="h-4 w-4 shrink-0 object-contain" />}
                <span className="truncate">{compNameOf(comp)}</span>
              </button>
            );
          })}
        </div>
      )}

      {q.isLoading ? <LoadingSkeleton /> : !lead ? (
        <EmptyState title={tx("No news yet")} />
      ) : (
        <div className="space-y-6">
          <Link
            to="/news/$slug"
            params={{ slug: lead.slug }}
            className="group grid overflow-hidden rounded-3xl border border-border bg-card transition-colors hover:border-primary/50 lg:grid-cols-[1.25fr_1fr] lg:items-center"
          >
            {lead.cover_url && (
              <div className="relative w-full bg-muted/30">
                <img src={lead.cover_url} alt="" className="block h-auto w-full" />
              </div>
            )}
            <div className="flex flex-col justify-between p-5 sm:p-7">
              <div>
                <div className="mb-3 flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-primary/12 px-2.5 py-0.5 text-[0.65rem] font-bold uppercase tracking-wider text-primary">
                    {tx("Top story")}
                  </span>
                  {lead.competition && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-0.5 text-[0.65rem] font-semibold text-foreground">
                      {lead.competition.logo_url && <img src={lead.competition.logo_url} alt="" className="h-3.5 w-3.5 object-contain" />}
                      {compNameOf(lead.competition)}
                    </span>
                  )}
                  {lead.team && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-0.5 text-[0.65rem] font-semibold text-foreground">
                      <TeamCrest name={lead.team.name} logo={lead.team.logo_url} className="h-3.5 w-3.5" rounded="rounded" />
                      {tx(lead.team.name)}
                    </span>
                  )}
                </div>
                <h2 className="text-xl font-black leading-snug tracking-tight text-foreground transition-colors group-hover:text-primary sm:text-2xl lg:text-3xl">
                  {titleOf(lead)}
                </h2>
                {(lead.excerpt || lead.excerpt_ar) && (
                  <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed text-muted-foreground sm:text-[0.95rem]">
                    {excerptOf(lead)}
                  </p>
                )}
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3.5 text-xs text-muted-foreground">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {lead.published_at && <span>{num(dates.date(lead.published_at))}</span>}
                  {lead.author_display && <span>· {lead.author_display}</span>}
                  <span className="inline-flex items-center gap-1">
                    · <Clock className="h-3 w-3" /> {num(String(estimateReadingMinutes(bodyOf(lead))))} {tx("min read")}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 font-bold text-primary">
                  {tx("Read more")}
                  <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                </span>
              </div>
            </div>
          </Link>

          {rest.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {rest.map((n) => (
                <Link
                  key={n.id}
                  to="/news/$slug"
                  params={{ slug: n.slug }}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-primary/50"
                >
                  {n.cover_url && (
                    <div className="relative w-full bg-muted/30">
                      <img src={n.cover_url} alt="" className="block h-auto w-full" />
                    </div>
                  )}
                  <div className="flex flex-1 flex-col p-4">
                    {(n.competition || n.team) && (
                      <div className="mb-2 flex flex-wrap items-center gap-1.5">
                        {n.competition && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[0.62rem] font-semibold text-primary">
                            {n.competition.logo_url && <img src={n.competition.logo_url} alt="" className="h-3 w-3 object-contain" />}
                            <span className="max-w-[9rem] truncate">{compNameOf(n.competition)}</span>
                          </span>
                        )}
                        {n.team && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[0.62rem] font-semibold text-muted-foreground">
                            <TeamCrest name={n.team.name} logo={n.team.logo_url} className="h-3 w-3" rounded="rounded" />
                            <span className="max-w-[8rem] truncate">{tx(n.team.name)}</span>
                          </span>
                        )}
                      </div>
                    )}
                    <h2 className="font-bold leading-snug text-foreground transition-colors group-hover:text-primary">
                      {titleOf(n)}
                    </h2>
                    {(n.excerpt || n.excerpt_ar) && (
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                        {excerptOf(n)}
                      </p>
                    )}
                    <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-3 text-[0.7rem] text-muted-foreground">
                      {n.published_at && <span>{num(dates.date(n.published_at))}</span>}
                      {n.author_display && <span>· {n.author_display}</span>}
                      <span className="inline-flex items-center gap-1">
                        · <Clock className="h-3 w-3" /> {num(String(estimateReadingMinutes(bodyOf(n))))} {tx("min read")}
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}