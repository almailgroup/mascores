import { useAdminAbility } from "@/lib/admin-ability";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BellRing, CalendarDays, ChevronRight, FileText, Home, Loader2, Newspaper, Repeat2, Send, Shield, Star, Ticket, Trophy, X, type LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { TeamSelect } from "@/components/team-select";
import { TeamCrest } from "@/components/team-crest";
import { Field, Modal, inputCls } from "./ui";
import { sendPush } from "@/lib/push-send";
import { Empty, PanelHead, Pill, SearchField, Segmented, Spinner, actionPrimary, card, useConfirm, when } from "./kit";

type Recent = { id: string; kind: string; title_en: string; body_en: string; audience_type: string; created_at: string; sent_at: string | null; result: { sent?: number; failed?: number; devices?: number; recipients?: number; error?: string; errors?: string[] } | null };
type Target = { path: string; label: string };

const PAGES: { path: string; label: string; icon: LucideIcon }[] = [
  { path: "/", label: "Home page", icon: Home },
  { path: "/news", label: "News", icon: Newspaper },
  { path: "/transfers", label: "Transfers", icon: Repeat2 },
  { path: "/tickets", label: "Tickets", icon: Ticket },
  { path: "/favorites", label: "Favourites", icon: Star },
];

/** Pick the page a notification opens by tapping it, instead of typing its address. */
function PagePicker({ onPick, onClose }: { onPick: (target: Target) => void; onClose: () => void }) {
  const [view, setView] = useState<"pages" | "match" | "news" | "club" | "competition">("pages");
  const [search, setSearch] = useState("");
  const term = search.trim();
  const list = useQuery({
    enabled: view !== "pages",
    queryKey: ["admin", "push-targets", view, term],
    queryFn: async (): Promise<(Target & { sub?: string; logo?: string | null })[]> => {
      const like = `%${term}%`;
      if (view === "news") {
        let q = supabase.from("news_posts").select("slug,title,published_at").not("published_at", "is", null).order("published_at", { ascending: false }).limit(30);
        if (term) q = q.ilike("title", like);
        return ((await q).data ?? []).map((n) => ({ path: `/news/${n.slug}`, label: n.title, sub: n.published_at ? new Date(n.published_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "" }));
      }
      if (view === "club") {
        let q = supabase.from("teams").select("id,name,logo_url,country").eq("is_temporary", false).order("name").limit(40);
        if (term) q = q.ilike("name", like);
        return ((await q).data ?? []).map((t) => ({ path: `/teams/${t.id}`, label: t.name, sub: t.country ?? "", logo: t.logo_url }));
      }
      if (view === "competition") {
        let q = supabase.from("competitions").select("slug,name,logo_url,country").order("sort_order").order("name").limit(40);
        if (term) q = q.ilike("name", like);
        return ((await q).data ?? []).map((c) => ({ path: `/competitions/${c.slug}`, label: c.name, sub: c.country ?? "", logo: c.logo_url }));
      }
      // Matches: the ones around today first, since those are what alerts are about.
      const from = new Date(Date.now() - 3 * 86400000).toISOString();
      const to = new Date(Date.now() + 10 * 86400000).toISOString();
      const { data } = await supabase.from("matches").select("id,kickoff_at,home:home_team_id(name),away:away_team_id(name),competition:competition_id(name)")
        .eq("is_test", false).gte("kickoff_at", from).lte("kickoff_at", to).order("kickoff_at").limit(200);
      const rows = ((data ?? []) as unknown as { id: string; kickoff_at: string | null; home: { name: string } | null; away: { name: string } | null; competition: { name: string } | null }[])
        .map((m) => ({ path: `/matches/${m.id}`, label: `${m.home?.name ?? "TBD"} vs ${m.away?.name ?? "TBD"}`, sub: [m.competition?.name, m.kickoff_at ? new Date(m.kickoff_at).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : null].filter(Boolean).join(" · ") }));
      const needle = term.toLowerCase();
      return needle ? rows.filter((r) => `${r.label} ${r.sub}`.toLowerCase().includes(needle)) : rows;
    },
  });
  return (
    <Modal open fullPage title="Opens which page?" onClose={onClose}>
      <div className="mx-auto max-w-2xl">
        <div className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
          {([["pages", "Main pages", Home], ["match", "A match", CalendarDays], ["news", "A news post", FileText], ["club", "A club", Shield], ["competition", "A competition", Trophy]] as const).map(([key, label, Icon]) => (
            <button key={key} type="button" onClick={() => { setView(key); setSearch(""); }} className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-bold ${view === key ? "bg-primary text-primary-foreground" : "border border-border bg-card text-muted-foreground"}`}><Icon className="h-3.5 w-3.5" /> {label}</button>
          ))}
        </div>
        {view === "pages" ? (
          <div className="space-y-2">
            {PAGES.map(({ path, label, icon: Icon }) => (
              <button key={path} type="button" onClick={() => onPick({ path, label })} className={`${card} flex w-full items-center gap-3 text-start`}>
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="h-5 w-5" /></span>
                <span className="flex-1 text-sm font-bold">{label}</span><ChevronRight className="h-4 w-4 text-muted-foreground rtl:rotate-180" />
              </button>
            ))}
          </div>
        ) : (
          <>
            <SearchField value={search} onChange={setSearch} placeholder={view === "match" ? "Search by club or competition" : "Search by name"} />
            {list.isLoading && <Spinner />}
            <div className="space-y-2">
              {(list.data ?? []).map((item) => (
                <button key={item.path} type="button" onClick={() => onPick({ path: item.path, label: item.label })} className={`${card} flex w-full items-center gap-3 !p-3 text-start`}>
                  {(view === "club" || view === "competition") && <TeamCrest name={item.label} logo={item.logo ?? null} className="h-9 w-9 shrink-0" />}
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{item.label}</span>{item.sub && <span className="block truncate text-xs text-muted-foreground">{item.sub}</span>}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180" />
                </button>
              ))}
            </div>
            {!list.isLoading && (list.data ?? []).length === 0 && <Empty icon={FileText} title="Nothing found" hint={view === "match" ? "Matches from the last 3 days to the next 10 days are listed." : "Try another name."} />}
          </>
        )}
      </div>
    </Modal>
  );
}

/** Owner-only custom phone notification sender. */
export function NotificationsPanel() {
  const { isOwner } = useAdminAbility();
  const qc = useQueryClient();
  const [language, setLanguage] = useState<"en" | "ar">("en");
  const [titleEn, setTitleEn] = useState("");
  const [bodyEn, setBodyEn] = useState("");
  const [titleAr, setTitleAr] = useState("");
  const [bodyAr, setBodyAr] = useState("");
  const [target, setTarget] = useState<Target | null>(null);
  const [picking, setPicking] = useState(false);
  const [audience, setAudience] = useState<"all" | "team">("all");
  const [teamId, setTeamId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, confirmDialog] = useConfirm();

  const teams = useQuery({
    enabled: isOwner,
    queryKey: ["admin", "push-teams"],
    queryFn: async () => (await supabase.from("teams").select("id,name,logo_url,country").eq("is_temporary", false).order("name")).data ?? [],
  });
  const recent = useQuery({
    enabled: isOwner,
    queryKey: ["admin", "push-recent"],
    queryFn: async () => ((await supabase.rpc("admin_recent_pushes", { _limit: 20 })).data ?? []) as Recent[],
    refetchInterval: 10_000,
  });

  const send = async () => {
    if (!titleEn.trim() && !titleAr.trim()) { toast.error("Add a title first"); return; }
    if (audience === "team" && !teamId) { toast.error("Pick a club"); return; }
    const who = audience === "all" ? "everyone with the app" : `followers of ${teams.data?.find((t) => t.id === teamId)?.name ?? "this club"}`;
    if (!(await ask({ title: "Send this notification?", body: `It goes to ${who} and opens ${target?.label ?? "the home page"}.`, action: "Send now" }))) return;
    setBusy(true);
    try {
      await sendPush({ kind: "custom", titleEn, bodyEn, titleAr, bodyAr, path: target?.path ?? null, audience: audience === "team" && teamId ? { type: "team", teamId } : { type: "all" } });
      toast.success("Notification sent");
      setTitleEn(""); setBodyEn(""); setTitleAr(""); setBodyAr(""); setTarget(null);
      setTimeout(() => qc.invalidateQueries({ queryKey: ["admin", "push-recent"] }), 1500);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send");
    } finally { setBusy(false); }
  };

  if (!isOwner) return null;
  const arabic = language === "ar";
  const title = arabic ? titleAr : titleEn;
  const body = arabic ? bodyAr : bodyEn;

  return (
    <div className="mx-auto max-w-2xl">
      <PanelHead icon={BellRing} title="Send a notification" subtitle="Goes to phones with the MaScores app. Write English, Arabic or both — Arabic phones get the Arabic text." />

      <div className={`${card} space-y-4`}>
        <div>
          <Segmented className="!mb-3" value={language} onChange={setLanguage} options={[{ key: "en", label: `English${titleEn.trim() ? " ✓" : ""}` }, { key: "ar", label: `العربية${titleAr.trim() ? " ✓" : ""}` }]} />
          <div className="space-y-3" dir={arabic ? "rtl" : "ltr"}>
            <Field label={arabic ? "العنوان" : "Title"}><input className={inputCls} maxLength={120} value={title} onChange={(e) => (arabic ? setTitleAr : setTitleEn)(e.target.value)} /></Field>
            <Field label={arabic ? "الرسالة" : "Message"}><textarea rows={3} className={inputCls} maxLength={400} value={body} onChange={(e) => (arabic ? setBodyAr : setBodyEn)(e.target.value)} /></Field>
          </div>
        </div>

        {/* How it will look on the phone. */}
        <div className="rounded-2xl bg-muted/60 p-3" dir={arabic ? "rtl" : "ltr"}>
          <div className="flex items-start gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground"><BellRing className="h-4 w-4" /></span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 text-[0.65rem] text-muted-foreground"><span className="font-bold">MaScores</span><span>now</span></div>
              <div className="truncate text-sm font-bold">{title || (arabic ? "العنوان" : "Your title")}</div>
              <div className="line-clamp-2 text-xs text-muted-foreground">{body || (arabic ? "الرسالة" : "Your message")}</div>
            </div>
          </div>
        </div>

        <div>
          <div className="mb-1.5 text-[0.65rem] font-semibold uppercase tracking-widest text-muted-foreground">When tapped, it opens</div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setPicking(true)} className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-xl border border-border bg-background px-3 text-start">
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{target?.label ?? "Home page"}</span>
              <span className="shrink-0 text-xs font-bold text-primary">Choose</span><ChevronRight className="h-4 w-4 shrink-0 text-primary rtl:rotate-180" />
            </button>
            {target && <button type="button" aria-label="Back to home page" onClick={() => setTarget(null)} className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-border text-muted-foreground"><X className="h-4 w-4" /></button>}
          </div>
        </div>

        <div>
          <div className="mb-1.5 text-[0.65rem] font-semibold uppercase tracking-widest text-muted-foreground">Send to</div>
          <Segmented className="!mb-2" value={audience} onChange={setAudience} options={[{ key: "all", label: "Everyone" }, { key: "team", label: "Followers of a club" }]} />
          {audience === "team" && <TeamSelect teams={teams.data ?? []} value={teamId} onChange={(id) => setTeamId(id)} allowFreeAgent={false} />}
        </div>

        <button className={`${actionPrimary} h-12 w-full text-sm`} disabled={busy} onClick={() => void send()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send notification</button>
      </div>

      <h3 className="mb-2 mt-6 px-1 text-[0.7rem] font-black uppercase tracking-widest text-muted-foreground">Sent by you</h3>
      <div className="space-y-2">
        {(recent.data ?? []).map((r) => (
          <div key={r.id} className={`${card} !p-3`}>
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 break-words text-sm font-bold">{r.title_en}</span>
              {r.result?.error ? <Pill tone="danger">Failed</Pill> : r.result ? <Pill tone="success">{r.result.sent ?? 0} delivered</Pill> : <Pill tone="warning">Sending…</Pill>}
            </div>
            {r.body_en && <div className="mt-0.5 break-words text-xs text-muted-foreground">{r.body_en}</div>}
            <div className="mt-1.5 text-[0.68rem] text-muted-foreground">{when(r.created_at)} · {r.audience_type === "all" ? "Everyone" : "Club followers"}{r.result?.failed ? ` · ${r.result.failed} failed` : ""}{r.result?.error ? ` · ${r.result.error}` : ""}</div>
          </div>
        ))}
      </div>
      {recent.data && recent.data.length === 0 && <Empty icon={BellRing} title="Nothing sent yet" hint="Notifications you write and send appear here." />}

      {picking && <PagePicker onClose={() => setPicking(false)} onPick={(picked) => { setTarget(picked.path === "/" ? null : picked); setPicking(false); }} />}
      {confirmDialog}
    </div>
  );
}
