import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Megaphone, Pencil, Plus, Trash2, LogIn, Lock, MapPin } from "lucide-react";
import { toast } from "sonner";
import { AppShell, BackButton, LoadingSkeleton } from "@/components/app-shell";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { RabtaPostEditor, type RabtaPost } from "@/components/admin/ultras-panel";
import { useConfirm } from "@/components/admin/kit";
import { LanguageToggle } from "@/components/language-toggle";
import { TeamCrest } from "@/components/team-crest";
import { useTx } from "@/lib/auto-translate";
import { rabtaClubIds } from "@/lib/rabta-access";

const FILTERS = [{ key: "all", label: "All" }, { key: "approved", label: "Live" }, { key: "pending", label: "Waiting" }, { key: "rejected", label: "Rejected" }] as const;
const STATES: Record<string, { label: string; cls: string }> = {
  approved: { label: "Live on the club page", cls: "bg-success/15 text-success" },
  pending: { label: "Waiting for approval", cls: "bg-warning/15 text-warning" },
  rejected: { label: "Rejected", cls: "bg-destructive/10 text-destructive" },
};

export const Route = createFileRoute("/adminrabta")({
  head: () => ({
    meta: [
      { title: "Rabta posts — MaScores" },
      { name: "robots", content: "noindex" },
      { name: "description", content: "Write Rabta posts for your club on MaScores." },
      { property: "og:title", content: "Rabta posts — MaScores" },
      { property: "og:description", content: "Write Rabta posts for your club on MaScores." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminRabta,
});

/** The Rabta desk: people the main admin gave access by email write posts for their clubs here. */
function AdminRabta() {
  const { user, loading } = useAuth();
  const tx = useTx();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Partial<RabtaPost> | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("all");
  const [ask, confirmDialog] = useConfirm();

  const access = useQuery({
    enabled: !!user,
    queryKey: ["rabta-desk", "access", user?.id],
    queryFn: async () => {
      const [grants, owner] = await Promise.all([
        supabase.from("admin_grants").select("scope,team_id,requires_approval"),
        supabase.rpc("is_main_admin", { _uid: user?.id ?? "" }),
      ]);
      if (grants.error) throw grants.error;
      const scope = rabtaClubIds(grants.data ?? [], owner.data === true);
      if (!scope.allowed) return { ...scope, teams: [] as { id: string; name: string; logo_url: string | null }[] };
      let teams = supabase.from("teams").select("id,name,logo_url").order("name");
      if (!scope.every) teams = teams.in("id", scope.teamIds);
      return { ...scope, teams: ((await teams).data ?? []) as { id: string; name: string; logo_url: string | null }[] };
    },
  });
  const posts = useQuery({
    enabled: !!user && access.data?.allowed === true,
    queryKey: ["rabta-desk", "posts", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("ultras_posts")
        .select("id,team_id,title,body,photo_url,meeting_place,status,review_note,created_at")
        .eq("author_id", user?.id ?? "").order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return (data ?? []) as RabtaPost[];
    },
  });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["rabta-desk", "posts"] }); void qc.invalidateQueries({ queryKey: ["team-ultras"] }); };
  const remove = async (post: RabtaPost) => {
    if (!(await ask({ title: tx("Delete this post?"), body: `“${post.title}” ${tx("is removed from the club page.")}`, action: tx("Delete"), danger: true }))) return;
    const { error, data } = await supabase.from("ultras_posts").delete().eq("id", post.id).select("id");
    if (error || !data?.length) toast.error(error?.message ?? tx("Could not delete this post.")); else toast.success(tx("Post deleted"));
    refresh();
  };
  const all = posts.data ?? [];
  const shown = filter === "all" ? all : all.filter((post) => post.status === filter);
  const teamName = new Map((access.data?.teams ?? []).map((t) => [t.id, t.name]));

  const notice = (icon: React.ReactNode, title: string, text: string, action?: React.ReactNode) => (
    <div className="mx-auto mt-10 max-w-sm rounded-3xl border border-border bg-card p-6 text-center">
      <span className="mx-auto grid size-14 place-items-center rounded-full bg-primary/10 text-primary">{icon}</span>
      <h1 className="mt-4 text-lg font-black">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{text}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );

  return (
    <AppShell>
      <div className="mx-auto mb-3 flex max-w-2xl items-center justify-between gap-2">
        <BackButton />
        <LanguageToggle />
      </div>
      {loading || (user && access.isLoading) ? <LoadingSkeleton /> : !user ? notice(
        <LogIn className="size-6" />, tx("Rabta posts"), tx("Sign in with the email that was given Rabta access."),
        <Button asChild className="rounded-full px-6"><Link to="/auth" search={{ redirect: "/adminrabta" }}>{tx("Sign in")}</Link></Button>,
      ) : !access.data?.allowed ? notice(
        <Lock className="size-6" />, tx("No Rabta access"), `${user.email ?? tx("This account")} ${tx("has not been given Rabta access yet. Ask the MaScores admin to add this email.")}`,
      ) : (
        <div className="mx-auto max-w-2xl">
          <div className="overflow-hidden rounded-3xl border border-border bg-card">
            <div className="admin-hero p-5">
              <span className="grid size-12 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-sm"><Megaphone className="size-6" /></span>
              <h1 className="mt-3 text-2xl font-black tracking-tight">{tx("Rabta posts")}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{tx(access.data.needsApproval ? "Your posts show on the club page after MaScores approves them." : "Your posts show on the club page straight away.")}</p>
              <div className="mt-4 rounded-2xl bg-background/80 p-3">
                <div className="text-[0.65rem] font-black uppercase tracking-widest text-muted-foreground">{tx(access.data.every || access.data.teams.length > 1 ? "You post for these clubs" : "You post for")}</div>
                {access.data.every ? <div className="mt-1 text-sm font-bold">{tx("Every club")}</div> : (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {access.data.teams.map((t) => (
                      <span key={t.id} className="inline-flex max-w-full items-center gap-2 rounded-full border border-border bg-card py-1 pe-3 ps-1 text-sm font-bold">
                        <TeamCrest logo={t.logo_url} name={t.name} className="size-7 shrink-0" rounded="rounded-full" /><span className="min-w-0 truncate">{tx(t.name)}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="border-t border-border p-4">
              <button type="button" onClick={() => setEditing({})} className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-sm transition active:scale-[0.98]">
                <Plus className="size-4" /> {tx("Write a new post")}
              </button>
            </div>
          </div>

          <div role="tablist" className="mt-5 grid grid-cols-4 gap-1 rounded-2xl bg-muted p-1">
            {FILTERS.map(({ key, label }) => {
              const count = key === "all" ? all.length : all.filter((post) => post.status === key).length;
              return (
                <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => setFilter(key)}
                  className={`flex h-10 min-w-0 items-center justify-center gap-1 rounded-xl px-1 text-xs font-bold transition ${filter === key ? "bg-card shadow-sm" : "text-muted-foreground"}`}>
                  <span className="truncate">{tx(label)}</span><span className="shrink-0 tabular-nums opacity-70">{count}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-3 space-y-3">
            {posts.isLoading && <LoadingSkeleton count={3} className="h-24" />}
            {shown.map((post) => {
              const state = STATES[post.status] ?? { label: post.status, cls: "bg-muted text-muted-foreground" };
              return (
                <article key={post.id} className="overflow-hidden rounded-3xl border border-border bg-card">
                  {post.photo_url && <img src={post.photo_url} alt="" loading="lazy" className="aspect-[16/9] w-full object-cover" />}
                  <div className="p-4">
                    <div className="flex flex-wrap items-center gap-1.5 text-[0.68rem]">
                      <span className={`rounded-full px-2.5 py-0.5 font-bold ${state.cls}`}>{tx(state.label)}</span>
                      <span className="font-bold uppercase tracking-wide text-muted-foreground">{tx(teamName.get(post.team_id) ?? "Club")}</span>
                      <span className="text-muted-foreground">· {new Date(post.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                    </div>
                    <h2 className="mt-2 break-words text-base font-bold leading-snug">{post.title}</h2>
                    {post.meeting_place && <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><MapPin className="size-3.5 shrink-0" /><span className="min-w-0 break-words">{post.meeting_place}</span></div>}
                    {post.body && <p className="mt-2 line-clamp-4 whitespace-pre-line break-words text-sm text-muted-foreground">{post.body}</p>}
                    {post.status === "rejected" && post.review_note && <p className="mt-3 rounded-2xl bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">{tx("Why it was rejected:")} {post.review_note}</p>}
                    <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                      <button type="button" onClick={() => setEditing(post)} className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-border bg-background text-sm font-semibold transition active:scale-[0.98]"><Pencil className="size-4" /> {tx("Edit")}</button>
                      <button type="button" aria-label={tx("Delete post")} onClick={() => void remove(post)} className="grid h-11 w-11 place-items-center rounded-xl bg-destructive/10 text-destructive transition active:scale-95"><Trash2 className="size-4" /></button>
                    </div>
                  </div>
                </article>
              );
            })}
            {!posts.isLoading && shown.length === 0 && (
              <div className="rounded-3xl border border-dashed border-border p-8 text-center">
                <span className="mx-auto grid size-12 place-items-center rounded-full bg-muted text-muted-foreground"><Megaphone className="size-5" /></span>
                <p className="mt-2 text-sm font-bold">{tx(all.length === 0 ? "No posts yet" : "Nothing here")}</p>
                <p className="text-xs text-muted-foreground">{tx(all.length === 0 ? "Tap “Write a new post” to share your first one." : "Pick another tab to see your other posts.")}</p>
              </div>
            )}
          </div>
          {editing && (
            <RabtaPostEditor post={editing} teams={access.data.teams} folder={user.id}
              onClose={() => setEditing(null)} onSaved={() => { setEditing(null); toast.success(tx(access.data?.needsApproval ? "Sent for approval" : "Post published")); refresh(); }} />
          )}
          {confirmDialog}
        </div>
      )}
    </AppShell>
  );
}
