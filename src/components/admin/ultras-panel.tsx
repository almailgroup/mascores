import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Check, X, Trash2, Plus, Pencil, UserPlus, MapPin } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { listRabtaPosters, removeRabtaPoster, saveRabtaPoster, type RabtaPoster } from "@/lib/owner.functions";
import { Field, inputCls, btnPrimary, btnGhost, btnDanger, Modal, ImageInput } from "./ui";
import { uploadMedia } from "./upload";

export type RabtaPost = {
  id: string; team_id: string; title: string; body: string; photo_url: string | null;
  meeting_place: string | null; status: string; review_note: string | null; created_at: string;
};
type TeamOption = { id: string; name: string };

const POST_COLUMNS = "id,team_id,title,body,photo_url,meeting_place,status,review_note,created_at";
export const RABTA_STATUS: Record<string, { label: string; cls: string }> = {
  approved: { label: "Published", cls: "bg-success/15 text-success" },
  pending: { label: "Waiting for approval", cls: "bg-warning/20 text-warning-foreground dark:text-warning" },
  rejected: { label: "Rejected", cls: "bg-destructive/12 text-destructive" },
};

/** Rabta / Ultras posts. The main admin also approves waiting posts and decides who may post and for which clubs. */
export function UltrasPanel({ isOwner = false }: { isOwner?: boolean }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Partial<RabtaPost> | null>(null);
  const [view, setView] = useState<"approve" | "posts" | "access">(isOwner ? "approve" : "posts");
  const [rejecting, setRejecting] = useState<RabtaPost | null>(null);
  const [note, setNote] = useState("");

  const teams = useQuery({
    queryKey: ["ultras-teams"],
    queryFn: async () => ((await supabase.from("teams").select("id,name").order("name")).data ?? []) as TeamOption[],
  });
  const posts = useQuery({
    queryKey: ["ultras-posts"],
    queryFn: async () => ((await supabase.from("ultras_posts").select(POST_COLUMNS).order("created_at", { ascending: false })).data ?? []) as RabtaPost[],
  });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["ultras-posts"] }); void qc.invalidateQueries({ queryKey: ["team-ultras"] }); };
  const teamName = new Map((teams.data ?? []).map((t) => [t.id, t.name]));

  const setStatus = async (id: string, status: string, reviewNote: string | null = null) => {
    const { error } = await supabase.from("ultras_posts").update({ status, review_note: reviewNote }).eq("id", id);
    if (error) toast.error(error.message); else toast.success(status === "approved" ? "Post published" : "Post rejected");
    refresh();
  };
  const remove = async (post: RabtaPost) => {
    if (!confirm("Delete this Rabta post?")) return;
    const { error, data } = await supabase.from("ultras_posts").delete().eq("id", post.id).select("id");
    if (error || !data?.length) toast.error(error?.message ?? "You can’t delete this post.");
    refresh();
  };

  const waiting = (posts.data ?? []).filter((p) => p.status === "pending");
  const shown = view === "approve" ? waiting : posts.data ?? [];
  const tabs = isOwner ? ([["approve", `Approve${waiting.length ? ` (${waiting.length})` : ""}`], ["posts", "All posts"], ["access", "Access"]] as const) : [];

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-bold">Rabta</h2>
          <p className="mt-1 text-sm text-muted-foreground">Where each club's ultras will meet. Only approved posts show on the club page.</p>
        </div>
        {view !== "access" && <button className={btnPrimary} onClick={() => setEditing({ status: isOwner ? "approved" : "pending" })}><Plus className="h-3.5 w-3.5" /> New post</button>}
      </div>
      {tabs.length > 0 && (
        <div className="mb-4 grid grid-cols-3 gap-1 rounded-2xl bg-muted/70 p-1">
          {tabs.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}
              className={`h-10 rounded-[0.9rem] text-xs font-bold ${view === key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"}`}>{label}</button>
          ))}
        </div>
      )}

      {view === "access" && isOwner ? <RabtaAccess teams={teams.data ?? []} /> : (
        <>
          {posts.isLoading && <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
          <div className="space-y-2">
            {shown.map((p) => (
              <RabtaPostCard key={p.id} post={p} club={teamName.get(p.team_id) ?? "Club"}>
                {isOwner && p.status !== "approved" && <button className={btnPrimary} onClick={() => void setStatus(p.id, "approved")}><Check className="h-3.5 w-3.5" /> Approve</button>}
                {isOwner && p.status !== "rejected" && <button className={btnGhost} onClick={() => { setNote(""); setRejecting(p); }}><X className="h-3.5 w-3.5" /> Reject</button>}
                <button className={btnGhost} onClick={() => setEditing(p)}><Pencil className="h-3.5 w-3.5" /> Edit</button>
                <button className={btnDanger} aria-label="Delete post" onClick={() => void remove(p)}><Trash2 className="h-3.5 w-3.5" /></button>
              </RabtaPostCard>
            ))}
            {!posts.isLoading && shown.length === 0 && <p className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">{view === "approve" ? "Nothing is waiting for approval." : "No Rabta posts yet."}</p>}
          </div>
        </>
      )}

      {editing && (
        <RabtaPostEditor post={editing} teams={teams.data ?? []} canPublish={isOwner}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />
      )}
      {rejecting && (
        <Modal open onClose={() => setRejecting(null)} title="Reject this post?">
          <div className="space-y-3">
            <Field label="Reason shown to the poster (optional)"><textarea rows={3} className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            <div className="flex gap-2">
              <button className={btnDanger} onClick={() => { void setStatus(rejecting.id, "rejected", note.trim() || null); setRejecting(null); }}>Reject</button>
              <button className={btnGhost} onClick={() => setRejecting(null)}>Cancel</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** One Rabta post with its club, place, status and the actions passed in. */
export function RabtaPostCard({ post, club, children }: { post: RabtaPost; club: string; children?: React.ReactNode }) {
  const status = RABTA_STATUS[post.status] ?? { label: post.status, cls: "bg-muted text-muted-foreground" };
  return (
    <div className="rounded-2xl border border-border bg-card p-3">
      <div className="flex items-start gap-3">
        {post.photo_url && <img src={post.photo_url} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[0.65rem] font-bold uppercase tracking-wide text-muted-foreground">{club}</span>
            <span className={`rounded-full px-2 py-0.5 text-[0.6rem] font-bold ${status.cls}`}>{status.label}</span>
          </div>
          <div className="mt-0.5 text-sm font-bold leading-snug">{post.title}</div>
          {post.meeting_place && <div className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3 shrink-0" /><span className="truncate">{post.meeting_place}</span></div>}
          {post.body && <p className="mt-1 line-clamp-3 whitespace-pre-line text-xs text-muted-foreground">{post.body}</p>}
          {post.status === "rejected" && post.review_note && <p className="mt-1.5 rounded-lg bg-destructive/10 px-2 py-1 text-xs text-destructive">{post.review_note}</p>}
        </div>
      </div>
      {children && <div className="mt-3 flex flex-wrap justify-end gap-2">{children}</div>}
    </div>
  );
}

/**
 * Writes or edits a Rabta post. `canPublish` shows the status choice (main admin);
 * everyone else saves and the database decides whether it waits for approval.
 * `folder` is the poster's own upload folder.
 */
export function RabtaPostEditor({ post, teams, canPublish = false, folder, onClose, onSaved }: {
  post: Partial<RabtaPost>;
  teams: TeamOption[];
  canPublish?: boolean;
  folder?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<Partial<RabtaPost>>({ ...post, team_id: post.team_id ?? (teams.length === 1 ? teams[0]?.id : undefined) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<RabtaPost>) => setForm((f) => ({ ...f, ...patch }));

  const save = async () => {
    if (!form.team_id || !form.title?.trim()) { setError("Pick a club and add a title."); return; }
    setBusy(true); setError(null);
    const { data: session } = await supabase.auth.getUser();
    const payload = {
      team_id: form.team_id,
      title: form.title.trim(),
      body: form.body ?? "",
      photo_url: form.photo_url ?? null,
      meeting_place: form.meeting_place?.trim() || null,
      status: canPublish ? form.status ?? "approved" : form.status ?? "pending",
    };
    const res = form.id
      ? await supabase.from("ultras_posts").update(payload).eq("id", form.id)
      : await supabase.from("ultras_posts").insert({ ...payload, author_id: session.user?.id ?? null } as never);
    setBusy(false);
    if (res.error) { setError(res.error.message); return; }
    onSaved();
  };

  return (
    <Modal open onClose={onClose} title={form.id ? "Edit Rabta post" : "New Rabta post"}>
      <div className="space-y-3">
        <Field label="Club">
          <select className={inputCls} value={form.team_id ?? ""} onChange={(e) => set({ team_id: e.target.value })}>
            <option value="">Pick a club…</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </Field>
        <Field label="Title"><input className={inputCls} value={form.title ?? ""} onChange={(e) => set({ title: e.target.value })} /></Field>
        <Field label="Where will they meet?"><input className={inputCls} value={form.meeting_place ?? ""} onChange={(e) => set({ meeting_place: e.target.value })} placeholder="North stand, gate 4" /></Field>
        <Field label="Details"><textarea rows={5} className={inputCls} value={form.body ?? ""} onChange={(e) => set({ body: e.target.value })} /></Field>
        <Field label="Photo">
          <ImageInput
            value={form.photo_url ?? null}
            onChange={(v) => set({ photo_url: v })}
            onFile={async (f) => {
              try { const url = await uploadMedia("news-covers", f, folder); if (url) set({ photo_url: url }); }
              catch (e) { setError(e instanceof Error ? e.message : "Could not upload the photo."); }
            }}
          />
        </Field>
        {canPublish && (
          <Field label="Status">
            <select className={inputCls} value={form.status ?? "approved"} onChange={(e) => set({ status: e.target.value })}>
              <option value="approved">Published (visible)</option>
              <option value="pending">Waiting for approval</option>
              <option value="rejected">Rejected</option>
            </select>
          </Field>
        )}
        {error && <p className="text-xs text-destructive">{error}</p>}
        <div className="flex gap-2">
          <button className={btnPrimary} disabled={busy} onClick={() => void save()}>{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save</button>
          <button className={btnGhost} onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}

/** Who may post from /adminrabta: their email, the clubs they post for and whether posts wait for approval. */
function RabtaAccess({ teams }: { teams: TeamOption[] }) {
  const qc = useQueryClient();
  const list = useServerFn(listRabtaPosters);
  const save = useServerFn(saveRabtaPoster);
  const remove = useServerFn(removeRabtaPoster);
  const people = useQuery({ queryKey: ["rabta-posters"], queryFn: () => list({}) });
  const [editing, setEditing] = useState<RabtaPoster | "new" | null>(null);
  const [secret, setSecret] = useState<{ email: string; password: string; emailed: boolean } | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["rabta-posters"] });

  return (
    <div>
      <div className="mb-3 rounded-2xl border border-border bg-card p-3 text-sm">
        <p className="font-semibold">Rabta posters sign in and open <span className="text-primary" dir="ltr">mascores.live/adminrabta</span></p>
        <p className="mt-1 text-xs text-muted-foreground">They can only write Rabta posts for the clubs you pick here. Nothing else in the admin is open to them.</p>
      </div>
      {secret && (
        <div className="mb-3 rounded-2xl border border-primary/40 bg-primary/5 p-3 text-sm">
          <p className="font-semibold">New account for {secret.email}</p>
          <p className="mt-1 text-xs text-muted-foreground">Password: <span className="select-text font-mono font-bold text-foreground">{secret.password}</span>{secret.emailed ? " · a sign-in email was sent too." : ""}</p>
          <button className="mt-2 text-xs font-bold text-primary" onClick={() => setSecret(null)}>Done</button>
        </div>
      )}
      <button className={`${btnPrimary} mb-3`} onClick={() => setEditing("new")}><UserPlus className="h-3.5 w-3.5" /> Give access to an email</button>
      {people.isLoading && <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
      {people.isError && <p className="text-sm text-destructive">Could not load the list.</p>}
      <div className="space-y-2">
        {(people.data ?? []).map((person) => (
          <div key={person.userId} className="rounded-2xl border border-border bg-card p-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1 basis-[55%]">
                <div className="truncate text-sm font-bold" dir="ltr">{person.email ?? person.displayName ?? "Account"}</div>
                <div className="mt-0.5 text-xs text-muted-foreground">{person.allClubs ? "Every club" : person.teams.map((t) => t.name).join(", ") || "No club"}</div>
                <div className="mt-0.5 text-[0.65rem] font-semibold text-muted-foreground">{person.requiresApproval ? "Posts wait for your approval" : "Posts are published straight away"}</div>
              </div>
              <button className={btnGhost} onClick={() => setEditing(person)}><Pencil className="h-3.5 w-3.5" /> Edit</button>
              <button className={btnDanger} aria-label="Remove access" onClick={async () => {
                if (!confirm(`Remove Rabta access for ${person.email ?? "this person"}?`)) return;
                try { await remove({ data: { userId: person.userId } }); toast.success("Access removed"); } catch (e) { toast.error(e instanceof Error ? e.message : "Could not remove access"); }
                void refresh();
              }}><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          </div>
        ))}
        {!people.isLoading && (people.data ?? []).length === 0 && <p className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">Nobody has Rabta access yet.</p>}
      </div>
      {editing && (
        <RabtaAccessModal person={editing === "new" ? null : editing} teams={teams} onClose={() => setEditing(null)}
          onSave={async (input) => {
            const res = await save({ data: input });
            if (res.password && input.email) setSecret({ email: input.email, password: res.password, emailed: res.emailed });
            toast.success("Access saved");
            setEditing(null);
            void refresh();
          }} />
      )}
    </div>
  );
}

function RabtaAccessModal({ person, teams, onClose, onSave }: {
  person: RabtaPoster | null;
  teams: TeamOption[];
  onClose: () => void;
  onSave: (input: { email?: string; userId?: string; teamIds: string[]; requiresApproval: boolean }) => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [teamIds, setTeamIds] = useState<string[]>(person?.teams.map((t) => t.id) ?? []);
  const [every, setEvery] = useState(person?.allClubs ?? false);
  const [requiresApproval, setRequiresApproval] = useState(person?.requiresApproval ?? true);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = teams.filter((t) => t.name.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (id: string) => setTeamIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  const valid = (person || /\S+@\S+\.\S+/.test(email)) && (every || teamIds.length > 0);
  const submit = async () => {
    setBusy(true); setError(null);
    try {
      await onSave({ ...(person ? { userId: person.userId } : { email: email.trim().toLowerCase() }), teamIds: every ? [] : teamIds, requiresApproval });
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save that."); }
    finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={person ? `Rabta access · ${person.email ?? ""}` : "Give Rabta access"}>
      <div className="space-y-3">
        {!person && <Field label="Their email"><input className={inputCls} inputMode="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" /></Field>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={every} onChange={(e) => setEvery(e.target.checked)} /> Can post for every club</label>
        {!every && (
          <Field label={`Clubs they can post for (${teamIds.length} picked)`}>
            <input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search clubs" />
            <div className="mt-2 max-h-56 space-y-0.5 overflow-y-auto rounded-xl border border-border p-1">
              {shown.map((t) => {
                const on = teamIds.includes(t.id);
                return (
                  <button key={t.id} type="button" onClick={() => toggle(t.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-start text-xs font-semibold ${on ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-accent"}`}>
                    <span className="min-w-0 truncate">{t.name}</span>{on && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })}
              {shown.length === 0 && <p className="p-3 text-xs text-muted-foreground">No matching club.</p>}
            </div>
          </Field>
        )}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={requiresApproval} onChange={(e) => setRequiresApproval(e.target.checked)} /> Their posts wait for my approval</label>
        {error && <p className="text-xs text-destructive">{error}</p>}
        <div className="flex gap-2">
          <button className={btnPrimary} disabled={busy || !valid} onClick={() => void submit()}>{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save access</button>
          <button className={btnGhost} onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}
