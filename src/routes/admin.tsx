import { useQuery } from "@tanstack/react-query";
import { LanguageToggle } from "@/components/language-toggle";
import { ScannersPanel } from "@/components/admin/scanners-panel";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AppShell } from "@/components/app-shell";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { useTx } from "@/lib/auto-translate";
import { unlockAdmin } from "@/lib/admin.functions";
import { Loader2, ShieldCheck, ArrowLeft, ChevronRight, CalendarDays, Newspaper, Radio, Repeat2, Trophy, Landmark, Shield, Users, LogOut, Flag, ScanLine, Globe, Ticket, UserCog, Mic, Megaphone, KeyRound, CheckCheck, LifeBuoy, ClipboardList, Trash2, Tv } from "lucide-react";
import type { Competition } from "@/lib/db";
import { CompetitionsPanel } from "@/components/admin/competitions-panel";
import { TeamsPanel } from "@/components/admin/teams-panel";
import { FifaRankingsPanel } from "@/components/admin/fifa-rankings-panel";
import { PlayersPanel } from "@/components/admin/players-panel";
import { MatchesPanel } from "@/components/admin/matches-panel";
import { AllMatchesPanel } from "@/components/admin/all-matches-panel";
import { StandingsPanel } from "@/components/admin/standings-panel";
import { KnockoutPanel } from "@/components/admin/knockout-panel";
import { NewsPanel } from "@/components/admin/news-panel";
import { ChannelsPanel, VenuesPanel } from "@/components/admin/content-panels";
import { TransfersAdminPanel } from "@/components/admin/transfers-admin-panel";
import { ReportsPanel } from "@/components/admin/reports-panel";
import { Segmented } from "@/components/admin/kit";
import { CompetitionAwardsManager, MediaManager } from "@/components/admin/media-manager";
import { TicketingHub } from "@/components/admin/ticketing/hub";
import { UsersPanel } from "@/components/admin/users-panel";
import { VoicePanel } from "@/components/admin/voice-panel";
import { VoicePeople } from "@/components/voice-people";
import { ManagePanel } from "@/components/admin/manage-panel";
import { myAccess, isOwnerEmail } from "@/lib/owner.functions";
import { UltrasPanel } from "@/components/admin/ultras-panel";
import { ApprovalsPanel } from "@/components/admin/approvals-panel";
import { AppealsPanel, FeedbackPanel } from "@/components/admin/appeals-panel";
import { MyRequestsPanel } from "@/components/admin/my-requests-panel";
import { ConfirmDelete } from "@/components/confirm-delete";
import { AdminAbilityProvider } from "@/lib/admin-ability";
import { SeasonMenu } from "@/components/season-menu";
import { RecycleBinPanel } from "@/components/admin/recycle-bin-panel";
import { MergePanel } from "@/components/admin/merge-panel";
import { GitMerge, BellRing, BadgeCheck, Inbox, StickyNote, FlaskConical, Activity, type LucideIcon } from "lucide-react";
import { LastActivePanel } from "@/components/admin/last-active-panel";
import { NotesPanel } from "@/components/admin/notes-panel";
import { AdminMessagesPanel } from "@/components/admin/admin-messages-panel";
import { TestZonePanel } from "@/components/admin/test-zone-panel";
import { Modal } from "@/components/admin/ui";
import { NotificationsPanel } from "@/components/admin/notifications-panel";
import { VerifyPanel } from "@/components/admin/verify-panel";
import { AdminArabic } from "@/components/admin/admin-arabic";

const SECTION_KEYS = ["matches", "competitions", "teams", "players", "news", "venues", "channels", "transfers", "reports", "tickets", "users", "voice", "rabta", "approvals", "appeals", "feedback", "manage", "requests", "bin", "merge", "notifications", "verify", "notes", "test zone", "activity", "scanners", "admin messages"] as const;
type SectionKey = (typeof SECTION_KEYS)[number];
const SECTIONS: Record<SectionKey, { label: string; hint: string; icon: LucideIcon }> = {
  matches: { label: "Matches", hint: "Every match, day by day — scores, lineups and events", icon: CalendarDays },
  competitions: { label: "Competitions", hint: "Leagues, cups and seasons", icon: Trophy },
  teams: { label: "Teams", hint: "Clubs and countries", icon: Shield },
  players: { label: "Players", hint: "Find and edit anyone", icon: Users },
  news: { label: "News", hint: "Posts, reporters, articles", icon: Newspaper },
  venues: { label: "Stadiums", hint: "Saved venues", icon: Landmark },
  channels: { label: "Channels", hint: "TV and streaming", icon: Radio },
  transfers: { label: "Transfers", hint: "Show or hide moves", icon: Repeat2 },
  reports: { label: "Reports", hint: "Who reported who", icon: Flag },
  tickets: { label: "Ticketing", hint: "Tickets, stadiums, staff", icon: Ticket },
  scanners: { label: "Gate scanners", hint: "Who scans at the stadium", icon: ScanLine },
  users: { label: "Users", hint: "Ban or suspend", icon: UserCog },
  voice: { label: "Voice rooms", hint: "Rooms and replays", icon: Mic },
  rabta: { label: "Rabta", hint: "Approve and post", icon: Megaphone },
  approvals: { label: "Admin work", hint: "Approve your admins' changes", icon: CheckCheck },
  appeals: { label: "Appeals", hint: "Banned users asking back", icon: LifeBuoy },
  feedback: { label: "Feedback", hint: "Messages from users", icon: Inbox },
  manage: { label: "Manage access", hint: "Who can do what", icon: KeyRound },
  requests: { label: "My requests", hint: "Waiting for the owner", icon: ClipboardList },
  bin: { label: "Recycle bin", hint: "Restore or erase", icon: Trash2 },
  merge: { label: "Merge", hint: "Combine duplicates", icon: GitMerge },
  notifications: { label: "Notifications", hint: "Send to phones", icon: BellRing },
  verify: { label: "Verify", hint: "Requests and badges", icon: BadgeCheck },
  notes: { label: "Notes", hint: "Your private to-dos", icon: StickyNote },
  "admin messages": { label: "Admin messages", hint: "Notes sent to you by admins", icon: Inbox },
  "test zone": { label: "Test zone", hint: "Try a match safely", icon: FlaskConical },
  activity: { label: "Last active", hint: "Who was on, and when", icon: Activity },
};

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "Admin — Mansour Almail Scores" }, { name: "robots", content: "noindex" }, { name: "description", content: "Manage football content and access in MaScores." }, { property: "og:title", content: "Admin — Mansour Almail Scores" }, { property: "og:description", content: "Manage football content and access in MaScores." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: () => <AdminConsole />,
});

/** Shared control centre. The owner area passes owner so the Manage section appears. */
export function AdminConsole({ owner = false }: { owner?: boolean }) {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const { t, lang } = useI18n();
  const tx = useTx();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<SectionKey | null>(null);
  const [teamsView, setTeamsView] = useState<"clubs" | "countries">("clubs");
  const [verifyView, setVerifyView] = useState<"requests" | "give">("give");
  useEffect(() => {
    const sync = () => {
      const requested = new URLSearchParams(window.location.search).get("tab");
      // Older links to sections that were merged still land in the right place.
      if (requested === "countries") { setTeamsView("countries"); setTab("teams"); return; }
      if (requested === "voice users") { setVerifyView("give"); setTab("verify"); return; }
      setTab(SECTION_KEYS.find((section) => section === requested) ?? null);
    };
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  const closeSection = () => {
    setTab(null);
    setOpenComp(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("tab");
    window.history.replaceState(window.history.state, "", url);
  };
  const [openComp, setOpenComp] = useState<Competition | null>(null);
  const [adminSeason, setAdminSeason] = useState<string | null>(null);
  const [compTab, setCompTab] = useState<"overview" | "teams" | "matches" | "standings" | "knockout" | "awards" | "media">("overview");
  const unlock = useServerFn(unlockAdmin);
  const accessFn = useServerFn(myAccess);
  const access = useQuery({ enabled: !!user, queryKey: ["my-access", user?.id], queryFn: () => accessFn({}) });
  const isOwner = isOwnerEmail(user?.email);
  /** How many things are waiting in each section, shown as a red number on its tile. */
  const counts = useQuery({
    enabled: !!user && isOwner,
    queryKey: ["admin", "pending-counts"],
    refetchInterval: 60_000,
    queryFn: async (): Promise<Partial<Record<SectionKey, number>>> => {
      const head = { count: "exact" as const, head: true };
      const [verify, appeals, feedback, social, chat, articles, reporters, changes, offers, rabta, adminMessages] = await Promise.all([
        supabase.from("verification_requests").select("id", head).eq("status", "pending"),
        supabase.from("app_feedback").select("id", head).like("message", "APPEAL:%").is("replied_at", null),
        supabase.from("app_feedback").select("id", head).not("message", "like", "APPEAL:%").is("replied_at", null),
        supabase.from("social_reports").select("id", head).eq("status", "open"),
        supabase.from("match_chat_reports").select("id", head).eq("status", "open"),
        supabase.from("news_submissions").select("id", head).eq("status", "pending"),
        supabase.from("news_reporters").select("id", head).eq("status", "pending"),
        supabase.from("admin_change_requests").select("id", head).eq("status", "pending"),
        supabase.from("ticket_offers").select("id", head).eq("approval_status", "pending"),
        supabase.from("ultras_posts").select("id", head).eq("status", "pending"),
        supabase.from("admin_messages").select("id", head).eq("recipient_id", user!.id).is("read_at", null),
      ]);
      return {
        verify: verify.count ?? 0, appeals: appeals.count ?? 0, feedback: feedback.count ?? 0,
        reports: (social.count ?? 0) + (chat.count ?? 0), news: (articles.count ?? 0) + (reporters.count ?? 0),
        approvals: (changes.count ?? 0) + (offers.count ?? 0), rabta: rabta.count ?? 0,
        "admin messages": adminMessages.count ?? 0,
      };
    },
  });
  const scopes = new Set((access.data?.grants ?? []).map((g) => g.scope));
  /** Rabta stays with the owner unless he hands that one section out on purpose. */
  const canRabta = isOwner || scopes.has("rabta");
  const everything = isOwner || scopes.has("all");
  /** Anyone who is not the owner has their additions and removals reviewed, unless the owner
   *  explicitly gave them free access (a grant with approval turned off). */
  const grantList = access.data?.grants ?? [];
  const ticketsNeedApproval = !isOwner && (grantList.length === 0 || grantList.some((g) => g.requiresApproval));

  /** Which sections this account may open, based on what the owner handed out. */
  const ticketingPerms = access.data?.ticketing ?? [];
  const allowed = (key: string) => {
    if (key === "tickets" && ticketingPerms.length > 0) return true;
    // The owner keeps people, approvals, Manage and the reporter desk to himself,
    // even for someone given "everything".
    if (key === "requests") return !isOwner;
    if (key === "admin messages") return true;
    if (key === "bin" || key === "merge" || key === "notifications" || key === "verify" || key === "test zone" || key === "activity" || key === "scanners") return isOwner;
    if (key === "users" || key === "approvals" || key === "appeals" || key === "feedback" || key === "manage" || key === "rabta") return isOwner || (key === "rabta" && scopes.has("rabta"));
    if (key === "notes") return isOwner || everything || scopes.has("notes");
    if (everything) return true;
    switch (key) {
      case "matches": return scopes.has("competitions") || scopes.has("matches");
      case "competitions": return scopes.has("competitions") || scopes.has("matches") || scopes.has("standings");
      case "teams": return scopes.has("teams");
      case "players": return scopes.has("players");
      case "news": return scopes.has("news") || scopes.has("club_news");
      case "venues": return scopes.has("venues");
      case "channels": return scopes.has("channels");
      case "transfers": return scopes.has("transfers");
      case "tickets": return scopes.has("tickets");
      case "reports": return scopes.has("chat");
      case "voice": return scopes.has("voice");
      case "rabta": return scopes.has("rabta");
      case "users": case "approvals": case "manage": return false;
      default: return false;
    }
  };


  useEffect(() => {
    if (loading) return;
    if (!user) { navigate({ to: "/auth" }); return; }
    (async () => {
      const { data } = await supabase.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
      setIsAdmin(!!data);
    })();
  }, [user, loading, navigate]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const res = await unlock({ data: { password } });
      if (res.ok) setIsAdmin(true);
       else setError(res.rateLimited ? "Too many attempts. Try again in 15 minutes." : t("admin.unlock.wrong"));
    } finally { setBusy(false); }
  };

  if (owner && !loading && user && !isOwner) {
    return (
      <AppShell>
        <div className="mx-auto max-w-md rounded-3xl border border-border bg-card p-6 text-center">
          <div className="text-lg font-semibold">Owner area</div>
          <p className="mt-1 text-sm text-muted-foreground">This control centre belongs to the site owner account only.</p>
        </div>
      </AppShell>
    );
  }

  if (loading || isAdmin === null) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  if (!isAdmin) {
    return (
      <AppShell>
        <div className="mx-auto max-w-md rounded-3xl border border-border bg-card p-6">
          <div className="flex items-center gap-2 text-lg font-semibold"><ShieldCheck className="h-5 w-5 text-primary" /> {t("admin.unlock.title")}</div>
          <p className="mt-1 text-sm text-muted-foreground">{t("admin.unlock.desc")}</p>
          <form onSubmit={submit} className="mt-4 space-y-3">
            <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)}
              placeholder={t("admin.unlock.password")}
              className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm outline-none focus:border-primary" />
            {error && <div className="text-sm text-destructive">{error}</div>}
            <button disabled={busy} className="inline-flex h-10 items-center rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-60">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : t("admin.unlock.submit")}
            </button>
          </form>
        </div>
      </AppShell>
    );
  }

  const pending = counts.data ?? {};
  const groups: { title: string; items: SectionKey[] }[] = [
    { title: "Football", items: ["matches", "competitions", "teams", "players", "venues", "channels", "transfers"] },
    { title: "Content", items: ["news", "rabta", "notifications", "tickets", "scanners"] },
    { title: "Community", items: ["activity", "users", "reports", "voice", "verify", "appeals", "feedback"] },
    { title: "Tools", items: ["admin messages", "approvals", "requests", "manage", "merge", "bin", "notes", "test zone"] },
  ];
  const noMatchIds = isOwner ? [] : (access.data?.noMatchCompetitionIds ?? []);
  const canBroadcast = isOwner || everything || scopes.has("channels") || scopes.has("matches");

  return (
    <AdminAbilityProvider value={{ isOwner, needsApproval: ticketsNeedApproval, competitionIds: isOwner ? [] : (access.data?.competitionIds ?? []), noMatchCompetitionIds: noMatchIds }}>
    <AppShell>
        <AdminArabic />
        <div className="min-w-0">
          <div className="admin-hero relative overflow-hidden rounded-3xl border border-primary/20 p-4 sm:p-6">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-[0.65rem] font-black uppercase tracking-widest text-primary"><ShieldCheck className="h-3.5 w-3.5" /> {tx(owner || isOwner ? "Owner" : "Admin")}</div>
                <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">{tx(owner ? "Owner control centre" : "Admin control centre")}</h1>
                <p className="mt-1 truncate text-xs text-muted-foreground sm:text-sm">{new Date().toLocaleDateString(lang === "ar" ? "ar" : "en-GB", { weekday: "long", day: "numeric", month: "long" })} · {user?.email}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <LanguageToggle />
                <button aria-label="Sign out" title="Sign out"
                  onClick={async () => { await supabase.auth.signOut(); navigate({ to: "/" }); }}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-border bg-card/80 text-muted-foreground hover:bg-accent">
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </div>
            <Link to="/" className="mt-4 inline-flex h-11 items-center gap-2 rounded-full bg-foreground px-5 text-sm font-bold text-background transition active:scale-[0.97]">
              <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> {tx("Back to the app")}
            </Link>
          </div>

          {groups.map((group) => {
            const items = group.items.filter((key) => allowed(key) && (key !== "rabta" || canRabta));
            const showBroadcast = group.title === "Football" && canBroadcast;
            if (items.length === 0 && !showBroadcast) return null;
            return (
              <section key={group.title} className="mt-6">
                <h2 className="mb-2 px-1 text-[0.7rem] font-black uppercase tracking-widest text-muted-foreground">{tx(group.title)}</h2>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                  {items.map((key) => {
                    const meta = SECTIONS[key];
                    const Icon = meta.icon;
                    const count = pending[key] ?? 0;
                    if (key === "matches") {
                      return (
                        <button key={key} onClick={() => setTab(key)} className="admin-tile-main col-span-full flex items-center gap-4 rounded-3xl p-4 text-start text-primary-foreground shadow-lg transition active:scale-[0.985]">
                          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-primary-foreground/15"><Icon className="h-7 w-7" /></span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-lg font-black leading-tight">{tx(meta.label)}</span>
                            <span className="block text-xs opacity-85">{tx(meta.hint)}</span>
                          </span>
                          <ChevronRight className="h-5 w-5 shrink-0 opacity-80 rtl:rotate-180" />
                        </button>
                      );
                    }
                    return (
                      <button key={key} onClick={() => setTab(key)} className="group relative flex min-h-[6.25rem] flex-col justify-between rounded-2xl border border-border bg-card p-3.5 text-start shadow-xs transition hover:border-primary/40 hover:shadow-md active:scale-[0.97]">
                        <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-primary-foreground"><Icon className="h-5 w-5" /></span>
                        {count > 0 && <span className="absolute end-3 top-3 grid h-6 min-w-6 place-items-center rounded-full bg-destructive px-1.5 text-[0.7rem] font-black text-destructive-foreground">{count}</span>}
                        <span className="mt-3 min-w-0">
                          <span className="block truncate text-sm font-bold">{tx(meta.label)}</span>
                          <span className="block truncate text-[0.68rem] text-muted-foreground">{tx(meta.hint)}</span>
                        </span>
                      </button>
                    );
                  })}
                  {showBroadcast && (
                    <Link to="/admin/broadcast" className="group relative flex min-h-[6.25rem] flex-col justify-between rounded-2xl border border-border bg-card p-3.5 text-start shadow-xs transition hover:border-primary/40 hover:shadow-md active:scale-[0.97]">
                      <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-primary-foreground"><Tv className="h-5 w-5" /></span>
                      <span className="mt-3 min-w-0">
                        <span className="block truncate text-sm font-bold">{tx("Broadcast Studio")}</span>
                        <span className="block truncate text-[0.68rem] text-muted-foreground">{tx("Live streams for matches")}</span>
                      </span>
                    </Link>
                  )}
                </div>
              </section>
            );
          })}
          {!everything && !canRabta && !access.isLoading && (access.data?.grants ?? []).length === 0 && (
            <p className="mt-6 rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">{tx("You do not have access to any sections yet. The site owner decides what you can manage.")}</p>
          )}
          <Modal open={!!tab && allowed(tab)} fullPage title={tab ? tx(SECTIONS[tab].label) : ""} onClose={closeSection}>
            {tab === "matches" && allowed("matches") && <AllMatchesPanel />}
            {tab === "competitions" && allowed("competitions") && <CompetitionsPanel onOpen={setOpenComp} />}

            {tab === "teams" && allowed("teams") && (
              <div>
                <Segmented value={teamsView} onChange={setTeamsView} options={[{ key: "clubs", label: "Clubs", icon: Shield }, { key: "countries", label: "Countries", icon: Globe }]} />
                {teamsView === "clubs" ? (
                  <div>
                    <p className="mb-4 text-xs text-muted-foreground">Every saved club in one place — create and edit clubs, squads and coaches without opening a competition.</p>
                    <TeamsPanel key="clubs" competitionId={null} lockKind="clubs" />
                  </div>
                ) : (
                  <div className="space-y-10">
                    <div>
                      <p className="mb-4 text-xs text-muted-foreground">National teams live here, separate from clubs — squads are call-ups, so players keep their club.</p>
                      <TeamsPanel key="national" competitionId={null} lockKind="national" />
                    </div>
                    <FifaRankingsPanel />
                  </div>
                )}
              </div>
            )}
            {tab === "players" && allowed("players") && <PlayersPanel />}
            {tab === "news" && allowed("news") && <NewsPanel />}
            {tab === "venues" && allowed("venues") && <VenuesPanel />}
            {tab === "channels" && allowed("channels") && <ChannelsPanel />}
            {tab === "transfers" && allowed("transfers") && <TransfersAdminPanel />}
            {tab === "tickets" && allowed("tickets") && <TicketingHub needsApproval={ticketsNeedApproval} isOwner={isOwner} canTickets={everything || scopes.has("tickets")} permissions={ticketingPerms} />}
            {tab === "reports" && allowed("reports") && <ReportsPanel isOwner={isOwner} />}
            {tab === "users" && isOwner && <UsersPanel />}
            {tab === "voice" && allowed("voice") && <VoicePanel />}
            {tab === "approvals" && isOwner && <ApprovalsPanel />}
            {tab === "appeals" && isOwner && <AppealsPanel />}
            {tab === "feedback" && isOwner && <FeedbackPanel />}
            {tab === "requests" && !isOwner && <MyRequestsPanel />}
            {tab === "rabta" && canRabta && <UltrasPanel isOwner={isOwner} />}
            {tab === "manage" && isOwner && <ManagePanel />}
            {tab === "bin" && isOwner && <RecycleBinPanel />}
            {tab === "merge" && isOwner && <MergePanel />}
            {tab === "notifications" && isOwner && <NotificationsPanel />}
            {tab === "verify" && isOwner && (
              <div>
                <Segmented value={verifyView} onChange={setVerifyView} options={[{ key: "give", label: "Edit badges", icon: ShieldCheck }, { key: "requests", label: "Requests", icon: BadgeCheck, count: pending["verify"] }]} />
                {verifyView === "requests" ? <VerifyPanel /> : (
                  <div>
                    <p className="mb-3 text-xs text-muted-foreground">Search any account and choose its badge directly, without a request.</p>
                    <VoicePeople admin />
                  </div>
                )}
              </div>
            )}
            {isOwner && tab === "scanners" && <ScannersPanel />}
            {tab === "notes" && allowed("notes") && <NotesPanel canForward={!isOwner} />}
            {tab === "admin messages" && allowed("admin messages") && <AdminMessagesPanel isOwner={isOwner} />}
            {isOwner && tab === "test zone" && <TestZonePanel />}
            {isOwner && tab === "activity" && <LastActivePanel />}
          </Modal>
        </div>
      {openComp && (
        <Modal open fullPage title={openComp.name} onClose={() => setOpenComp(null)}>
        <div>
          {/* Back arrow and title keep their own row so the season button can
              never sit on top of them on narrow screens. */}
          <div className="mb-4 flex items-center gap-3 rounded-2xl border border-border bg-muted/40 p-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-card p-1">
              {openComp.logo_url ? <img src={openComp.logo_url} alt="" className="h-full w-full object-contain" /> : <Trophy className="h-5 w-5 text-muted-foreground" />}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold">{openComp.name}</div>
              <div className="mt-1"><SeasonPicker competition={openComp} onChange={setOpenComp} season={adminSeason} onSeason={setAdminSeason} /></div>
            </div>
          </div>

          <div className="-mx-1 flex max-w-full gap-1.5 overflow-x-auto px-1 pb-1 text-xs [scrollbar-width:none]">
            {(openComp.format === "friendly"
              ? (["overview", "teams", "matches", "media"] as const)
              : ([...(["overview", "teams", "matches", "standings"] as const), ...(openComp.has_knockout ? (["knockout"] as const) : []), ...(["awards", "media"] as const)] as const)
            ).filter((k) => k !== "matches" || !noMatchIds.includes(openComp.id)).map((k) => (
              <button key={k} onClick={() => setCompTab(k)} className={`h-9 shrink-0 rounded-full px-4 font-bold capitalize ${compTab === k ? "bg-primary text-primary-foreground" : "border border-border bg-card text-muted-foreground"}`}>{k}</button>
            ))}
          </div>
          <div className="mt-5">
            {compTab === "overview" && <CompetitionSetup competition={openComp} season={adminSeason ?? openComp.season ?? null} onGo={(t) => setCompTab(t === "matches" && noMatchIds.includes(openComp.id) ? "overview" : t)} />}
            {compTab === "teams" && <TeamsPanel competitionId={openComp.id} season={adminSeason ?? openComp.season ?? null} competition={openComp} />}
            {compTab === "matches" && !noMatchIds.includes(openComp.id) && <MatchesPanel competitionId={openComp.id} season={adminSeason ?? openComp.season ?? null} friendly={openComp.format === "friendly"} />}
            {compTab === "standings" && openComp.format !== "friendly" && <StandingsPanel competitionId={openComp.id} season={adminSeason ?? openComp.season ?? null} />}
            {compTab === "knockout" && <KnockoutPanel competitionId={openComp.id} season={adminSeason ?? openComp.season ?? null} />}
            {compTab === "awards" && openComp.format !== "friendly" && <CompetitionAwardsManager competitionId={openComp.id} />}
            {compTab === "media" && <MediaManager ownerType="competition" ownerId={openComp.id} />}
          </div>
        </div>
        </Modal>
      )}
    </AppShell>
    </AdminAbilityProvider>
  );
}


/** Season switcher with inline creation of a new or past season. */
function SeasonPicker({ competition, onChange, season, onSeason }: { competition: Competition; onChange: (c: Competition) => void; season: string | null; onSeason: (s: string) => void }) {
  const [creating, setCreating] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleteSeason, setDeleteSeason] = useState<string | null>(null);
  const seasons = competition.seasons?.length ? competition.seasons : (competition.season ? [competition.season] : []);
  const current = season ?? competition.season ?? seasons[0] ?? "";

  const create = async (makeCurrent: boolean) => {
    const next = value.trim();
    if (!next || busy) return;
    setBusy(true);
    const list = seasons.includes(next) ? seasons : [...seasons, next];
    const payload = makeCurrent ? { seasons: list, season: next } : { seasons: list };
    await supabase.from("competitions").update(payload).eq("id", competition.id);
    onChange({ ...competition, ...payload } as Competition);
    onSeason(next);
    setBusy(false);
    setValue("");
    setCreating(false);
  };

  const removeSeason = async (target: string) => {
    const list = seasons.filter((item) => item !== target);
    await supabase.from("matches").delete().eq("competition_id", competition.id).eq("season", target);
    await supabase.from("standings_rows").delete().eq("competition_id", competition.id).eq("season", target);
    await supabase.from("competition_teams").delete().eq("competition_id", competition.id).eq("season", target);
    const payload = { seasons: list, season: competition.season === target ? (list[0] ?? null) : competition.season };
    await supabase.from("competitions").update(payload as never).eq("id", competition.id);
    onChange({ ...competition, ...payload } as Competition);
    onSeason(list[0] ?? "");
    setDeleteSeason(null);
  };

  return (
    <div className="relative shrink-0">
      <SeasonMenu seasons={seasons} value={current} onChange={onSeason} footer={<>
        <button type="button" className="block w-full rounded-lg px-3 py-2 text-start text-xs font-semibold hover:bg-accent" onClick={() => setCreating(true)}>Create season…</button>
        {current && <button type="button" className="block w-full rounded-lg px-3 py-2 text-start text-xs font-semibold text-destructive hover:bg-accent" onClick={() => setDeleteSeason(current)}>Delete {current}…</button>}
      </>} />
      <ConfirmDelete
        open={!!deleteSeason}
        title={`Delete season ${deleteSeason ?? ""}`}
        description={`This permanently deletes every match, standings row and team link saved to ${deleteSeason} in ${competition.name}. Other seasons are not affected. This cannot be undone.`}
        confirmWord={deleteSeason ?? "DELETE"}
        actionLabel="Delete season"
        onCancel={() => setDeleteSeason(null)}
        onConfirm={() => deleteSeason ? removeSeason(deleteSeason) : undefined}
      />
      {creating && (
        <div className="absolute end-0 z-40 mt-2 w-64 rounded-2xl border border-border bg-card p-3 shadow-xl">
          <div className="text-xs font-semibold">New or past season</div>
          <input autoFocus className="mt-2 w-full rounded-lg border border-border bg-background px-3 py-2 text-base sm:text-sm" placeholder="26/27" value={value} onChange={(e) => setValue(e.target.value)} />
          <p className="mt-1 text-[0.65rem] text-muted-foreground">Teams, matches and standings you add while this season is selected are saved to it.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button disabled={busy} className="rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-60" onClick={() => create(true)}>Create current</button>
            <button disabled={busy} className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold" onClick={() => create(false)}>Add past season</button>
            <button className="rounded-full px-2 py-1.5 text-xs text-muted-foreground" onClick={() => { setCreating(false); setValue(""); }}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

const FORMAT_NAMES: Record<string, string> = { league: "League", knockout: "Knockout", "group+knockout": "Groups, then knockout", cup: "Cup", friendly: "Friendly matches" };
const prettyDate = (value: string | null | undefined) => value ? new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "Not set";

/** The competition at a glance: live numbers for the chosen season, shortcuts to each part, then its settings in plain words. */
function CompetitionSetup({ competition, season, onGo }: { competition: Competition; season: string | null; onGo: (tab: "teams" | "matches" | "standings") => void }) {
  const friendly = competition.format === "friendly";
  const numbers = useQuery({
    queryKey: ["admin", "competition-numbers", competition.id, season],
    queryFn: async () => {
      const head = { count: "exact" as const, head: true };
      const matches = () => { const q = supabase.from("matches").select("id", head).eq("competition_id", competition.id); return season ? q.eq("season", season) : q; };
      const teams = () => { const q = supabase.from("competition_teams").select("team_id", head).eq("competition_id", competition.id); return season ? q.eq("season", season) : q; };
      const [clubs, all, played, live] = await Promise.all([teams(), matches(), matches().in("status", ["ft", "aet", "pen", "awarded"]), matches().in("status", ["live", "ht"])]);
      return { clubs: clubs.count ?? 0, all: all.count ?? 0, played: played.count ?? 0, live: live.count ?? 0 };
    },
  });
  const n = numbers.data;
  const stats: { label: string; value: number | undefined; tab: "teams" | "matches" }[] = [
    { label: "Teams", value: n?.clubs, tab: "teams" },
    { label: "Matches", value: n?.all, tab: "matches" },
    { label: "Played", value: n?.played, tab: "matches" },
    { label: "To play", value: n ? Math.max(0, n.all - n.played) : undefined, tab: "matches" },
  ];
  const shortcuts: { tab: "teams" | "matches" | "standings"; title: string; hint: string; icon: LucideIcon }[] = [
    { tab: "teams", title: "Teams", hint: "Add or remove clubs", icon: Shield },
    { tab: "matches", title: "Matches", hint: "Fixtures, scores, lineups", icon: CalendarDays },
    ...(friendly ? [] : [{ tab: "standings" as const, title: "Standings", hint: "Table, groups, labels", icon: Trophy }]),
  ];
  const details: [string, string][] = [
    ["Type", FORMAT_NAMES[competition.format ?? ""] ?? "Not set"],
    ["Season", season ?? competition.season ?? "Not set"],
    ["Starts", prettyDate(competition.starts_on)],
    ["Ends", prettyDate(competition.ends_on)],
    ["Half length", `${competition.half_minutes ?? 45} minutes`],
    ["Knockout rounds", competition.has_knockout ? "Yes" : "No"],
  ];
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="grid grid-cols-4 gap-2">
        {stats.map((stat) => (
          <button key={stat.label} type="button" onClick={() => onGo(stat.tab)} className="rounded-2xl border border-border bg-card p-3 text-center shadow-xs transition active:scale-[0.97]">
            <div className="text-2xl font-black tabular-nums leading-none">{stat.value ?? "–"}</div>
            <div className="mt-1.5 text-[0.68rem] font-semibold text-muted-foreground">{stat.label}</div>
          </button>
        ))}
      </div>
      {!!n?.live && <div className="flex items-center gap-2 rounded-2xl bg-destructive/10 px-4 py-3 text-sm font-bold text-destructive"><span className="h-2 w-2 animate-pulse rounded-full bg-destructive" /> {n.live} match{n.live === 1 ? "" : "es"} live now</div>}
      <div className="grid gap-2 sm:grid-cols-3">
        {shortcuts.map(({ tab, title, hint, icon: Icon }) => (
          <button key={tab} type="button" onClick={() => onGo(tab)} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-border bg-card p-3.5 text-start shadow-xs transition hover:border-primary/40 active:scale-[0.98]">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-primary/10 text-primary"><Icon className="h-5 w-5" /></span>
            <span className="min-w-0"><span className="block text-sm font-bold">{title}</span><span className="block truncate text-xs text-muted-foreground">{hint}</span></span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180" />
          </button>
        ))}
      </div>
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
        <div className="border-b border-border px-4 py-3 text-sm font-bold">Details</div>
        <dl className="divide-y divide-border">
          {details.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="text-sm font-bold">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">To change these, go back and tap the pencil next to the competition.</p>
      </div>
    </div>
  );
}
