import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Megaphone, Pencil, Plus, Trash2, LogIn, Lock } from "lucide-react";
import { toast } from "sonner";
import { AppShell, LoadingSkeleton } from "@/components/app-shell";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { RabtaPostCard, RabtaPostEditor, type RabtaPost } from "@/components/admin/ultras-panel";
import { rabtaClubIds } from "@/lib/rabta-access";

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
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Partial<RabtaPost> | null>(null);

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
      if (!scope.allowed) return { ...scope, teams: [] as { id: string; name: string }[] };
      let teams = supabase.from("teams").select("id,name").order("name");
      if (!scope.every) teams = teams.in("id", scope.teamIds);
      return { ...scope, teams: ((await teams).data ?? []) as { id: string; name: string }[] };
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
    if (!confirm("Delete this post?")) return;
    const { error, data } = await supabase.from("ultras_posts").delete().eq("id", post.id).select("id");
    if (error || !data?.length) toast.error(error?.message ?? "Could not delete this post."); else toast.success("Post deleted");
    refresh();
  };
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
      {loading || (user && access.isLoading) ? <LoadingSkeleton /> : !user ? notice(
        <LogIn className="size-6" />, "Rabta posts", "Sign in with the email that was given Rabta access.",
        <Button asChild className="rounded-full px-6"><Link to="/auth" search={{ redirect: "/adminrabta" }}>Sign in</Link></Button>,
      ) : !access.data?.allowed ? notice(
        <Lock className="size-6" />, "No Rabta access", `${user.email ?? "This account"} has not been given Rabta access yet. Ask the MaScores admin to add this email.`,
      ) : (
        <div className="mx-auto max-w-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"><Megaphone className="size-5" /></span>
              <div className="min-w-0">
                <h1 className="text-xl font-black tracking-tight">Rabta posts</h1>
                <p className="truncate text-xs text-muted-foreground">{access.data.every ? "Every club" : access.data.teams.map((t) => t.name).join(", ")}</p>
              </div>
            </div>
            <Button className="rounded-full" onClick={() => setEditing({})}><Plus className="size-4" /> New post</Button>
          </div>
          <p className="mt-3 rounded-2xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
            {access.data.needsApproval ? "Your posts appear on the club page after the MaScores admin approves them." : "Your posts appear on the club page straight away."}
          </p>
          <div className="mt-4 space-y-2">
            {posts.isLoading && <LoadingSkeleton count={3} className="h-20" />}
            {(posts.data ?? []).map((post) => (
              <RabtaPostCard key={post.id} post={post} club={teamName.get(post.team_id) ?? "Club"}>
                <Button variant="outline" size="sm" className="rounded-full" onClick={() => setEditing(post)}><Pencil className="size-3.5" /> Edit</Button>
                <Button variant="outline" size="sm" className="rounded-full text-destructive" aria-label="Delete post" onClick={() => void remove(post)}><Trash2 className="size-3.5" /></Button>
              </RabtaPostCard>
            ))}
            {!posts.isLoading && (posts.data ?? []).length === 0 && <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">You have not written a post yet.</p>}
          </div>
          {editing && (
            <RabtaPostEditor post={editing} teams={access.data.teams} folder={user.id}
              onClose={() => setEditing(null)} onSaved={() => { setEditing(null); toast.success(access.data?.needsApproval ? "Sent for approval" : "Post published"); refresh(); }} />
          )}
        </div>
      )}
    </AppShell>
  );
}
