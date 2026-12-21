import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, KeyRound, Loader2, Mail, Pencil, Trash2, Trophy, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  addManagedUser, listManagedUsers, removeManagedUser, resetManagedPassword, resendAccessEmail,
  setManagedScopes, type GrantScope, type ManagedUser,
} from "@/lib/owner.functions";
import { Field, inputCls, Modal } from "./ui";
import { Empty, Face, PanelHead, Pill, SearchField, Segmented, Spinner, actionBtn, actionDanger, actionPrimary, card, useConfirm } from "./kit";

const SCOPE_LABEL: Record<GrantScope, string> = {
  all: "Everything", news: "News", club_news: "News for one club", rabta: "Rabta posts", tickets: "Tickets",
  matches: "Matches & live", voice: "Voice rooms", teams: "Clubs & squads", players: "Players", standings: "Standings",
  transfers: "Transfers", venues: "Stadiums", competitions: "Competitions", channels: "TV channels", ai: "AI tools",
  chat: "Reports & chat", scanner: "Ticket scanning", notes: "Notes",
};

/** The sections a helper can be given, grouped the way the control centre groups them. */
const GROUPS: { title: string; scopes: { scope: GrantScope; hint: string }[] }[] = [
  { title: "Football", scopes: [
    { scope: "matches", hint: "Scores, events, lineups and live matches" },
    { scope: "competitions", hint: "Leagues, cups and seasons" },
    { scope: "standings", hint: "Tables and groups" },
    { scope: "teams", hint: "Clubs, squads and coaches" },
    { scope: "players", hint: "Player profiles" },
    { scope: "transfers", hint: "Player and coach moves" },
    { scope: "venues", hint: "Stadiums" },
    { scope: "channels", hint: "TV channels" },
  ] },
  { title: "Content", scopes: [
    { scope: "news", hint: "News for every club" },
    { scope: "club_news", hint: "News for one club only" },
    { scope: "tickets", hint: "Create and manage tickets" },
    { scope: "scanner", hint: "Only scan tickets at the gate" },
  ] },
  { title: "Community", scopes: [
    { scope: "voice", hint: "Voice rooms and replays" },
    { scope: "chat", hint: "Reports and match chat" },
  ] },
  { title: "Tools", scopes: [
    { scope: "notes", hint: "Their own private notes, which they can forward to you" },
  ] },
];

type Secret = { email: string; password: string; emailed: boolean };

/** Owner-only: who helps run the app, what each person can open, and whether their work waits for approval. */
export function ManagePanel() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<ManagedUser | "new" | null>(null);
  const [secret, setSecret] = useState<Secret | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [ask, confirmDialog] = useConfirm();
  const load = useServerFn(listManagedUsers);
  const removeUser = useServerFn(removeManagedUser);
  const resetPassword = useServerFn(resetManagedPassword);
  const resendEmail = useServerFn(resendAccessEmail);

  const users = useQuery({ queryKey: ["owner-managed"], queryFn: () => load() });
  const refresh = () => qc.invalidateQueries({ queryKey: ["owner-managed"] });
  const term = search.trim().toLowerCase();
  // Rabta-only posters are managed from the Rabta section.
  const people = (users.data ?? [])
    .filter((u) => u.grants.some((g) => g.scope !== "rabta"))
    .filter((u) => !term || `${u.displayName ?? ""} ${u.email ?? ""}`.toLowerCase().includes(term));

  const showPassword = async (user: ManagedUser) => {
    setBusy(user.id);
    try { const res = await resetPassword({ data: { userId: user.id } }); setSecret({ email: user.email ?? "", password: res.password, emailed: false }); }
    catch { toast.error("Could not load the password"); }
    finally { setBusy(null); }
  };
  const emailAgain = async (user: ManagedUser) => {
    setBusy(user.id);
    try { const res = await resendEmail({ data: { userId: user.id } }); if (res.emailed) toast.success(`Sign-in email sent to ${user.email}`); else toast.error(`Could not email ${user.email} right now`); }
    catch { toast.error("Could not send the email"); }
    finally { setBusy(null); }
  };
  const remove = async (user: ManagedUser) => {
    if (!(await ask({ title: `Remove ${user.displayName ?? user.email}'s access?`, body: "They can no longer open the control centre. Their account itself stays.", action: "Remove access", danger: true }))) return;
    setBusy(user.id);
    try { await removeUser({ data: { userId: user.id } }); toast.success("Access removed"); void refresh(); }
    catch { toast.error("Could not remove access"); }
    finally { setBusy(null); }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PanelHead icon={KeyRound} title="Manage access" subtitle="The people who help you run MaScores, and what each one can open."
        action={<button className={actionPrimary} onClick={() => setEditing("new")}><UserPlus className="h-4 w-4" /> Add person</button>} />
      {(users.data ?? []).length > 4 && <SearchField value={search} onChange={setSearch} placeholder="Search a name or email" />}
      {users.isLoading && <Spinner />}
      {users.isError && <p className="text-sm text-destructive">Only the owner account can open this section.</p>}

      <div className="space-y-2.5">
        {people.map((user) => {
          const scopes = user.grants.filter((g) => g.scope !== "rabta");
          const everything = scopes.some((g) => g.scope === "all");
          const review = scopes.some((g) => g.requiresApproval);
          return (
            <div key={user.id} className={card}>
              <div className="flex items-center gap-3">
                <Face name={user.displayName} className="h-11 w-11" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold">{user.displayName ?? user.email}</div>
                  <div className="truncate text-xs text-muted-foreground">{user.email}</div>
                </div>
                <Pill tone={review ? "warning" : "success"}>{review ? "You approve" : "Free"}</Pill>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {everything ? <Pill tone="primary">Everything</Pill> : scopes.map((g) => <Pill key={g.id} tone="primary">{SCOPE_LABEL[g.scope]}{g.teamName ? ` · ${g.teamName}` : ""}</Pill>)}
                {user.competitionIds.length > 0 && <Pill>{user.competitionIds.length} competition{user.competitionIds.length === 1 ? "" : "s"} only</Pill>}
                {user.noMatchCompetitionIds.length > 0 && <Pill>No matches in {user.noMatchCompetitionIds.length}</Pill>}
              </div>
              <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_auto_auto] gap-2">
                <button className={actionPrimary} onClick={() => setEditing(user)}><Pencil className="h-4 w-4" /> Edit access</button>
                <button className={actionBtn} disabled={busy === user.id} aria-label="Show password" title="Show password" onClick={() => void showPassword(user)}><KeyRound className="h-4 w-4" /></button>
                <button className={actionBtn} disabled={busy === user.id} aria-label="Send sign-in email again" title="Send sign-in email again" onClick={() => void emailAgain(user)}><Mail className="h-4 w-4" /></button>
                <button className={actionDanger} disabled={busy === user.id} aria-label="Remove access" title="Remove access" onClick={() => void remove(user)}><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          );
        })}
      </div>
      {!users.isLoading && !users.isError && people.length === 0 && <Empty icon={UserPlus} title="Nobody has access yet" hint="Tap Add person to give someone a part of the control centre." />}

      {editing && <AccessEditor user={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={(created) => { setEditing(null); if (created) setSecret(created); void refresh(); }} />}
      {secret && (
        <Modal open onClose={() => setSecret(null)} title="Sign-in details">
          <p className="text-sm text-muted-foreground">They sign in to the app with these, then open the control centre. The password stays the same, so you can look it up here any time.</p>
          <div className="mt-3 space-y-2 rounded-2xl bg-muted/60 p-4 text-sm">
            <div className="text-[0.6rem] font-black uppercase tracking-widest text-muted-foreground">Email</div>
            <div className="break-all font-bold">{secret.email}</div>
            <div className="pt-1 text-[0.6rem] font-black uppercase tracking-widest text-muted-foreground">Password</div>
            <div className="font-mono text-lg font-bold tracking-wide">{secret.password}</div>
          </div>
          {secret.emailed && <p className="mt-2 text-xs text-muted-foreground">A sign-in email was sent to them as well.</p>}
          <button className={`${actionPrimary} mt-4 h-12 w-full text-sm`} onClick={() => { void navigator.clipboard?.writeText(`${secret.email}\n${secret.password}`); toast.success("Copied"); }}>
            <Copy className="h-4 w-4" /> Copy both
          </button>
        </Modal>
      )}
      {confirmDialog}
    </div>
  );
}

function Switch({ on, onChange, label, hint }: { on: boolean; onChange: (on: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex w-full items-center gap-3 px-3.5 py-3 text-start">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{label}</span>
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? "bg-primary" : "bg-muted-foreground/30"}`}>
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-background shadow transition-all ${on ? "start-[1.375rem]" : "start-0.5"}`} />
      </span>
    </button>
  );
}

/** Searchable tick list of competitions, used for both competition limits. */
function CompetitionPicker({ all, ids, setIds, title }: { all: { id: string; name: string; country: string | null; logo_url: string | null }[]; ids: string[]; setIds: (next: (ids: string[]) => string[]) => void; title: string }) {
  const [search, setSearch] = useState("");
  const needle = search.trim().toLowerCase();
  const compList = all.filter((c) => !needle || `${c.name} ${c.country ?? ""}`.toLowerCase().includes(needle)).slice(0, 100);
  return (
      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between gap-2 px-1">
          <span className="text-sm font-bold">{title}</span>
          {ids.length > 0 && <button type="button" onClick={() => setIds(() => [])} className="shrink-0 text-xs font-bold text-primary">Clear</button>}
        </div>
        <SearchField value={search} onChange={setSearch} placeholder="Search competitions" />
        <div className="grid gap-2 sm:grid-cols-2">
          {compList.map((c) => {
            const on = ids.includes(c.id);
            return (
              <button key={c.id} type="button" role="checkbox" aria-checked={on} onClick={() => setIds((ids) => (on ? ids.filter((id) => id !== c.id) : [...ids, c.id]))}
                className={`grid min-h-16 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border-2 p-3 text-start transition active:scale-[0.98] ${on ? "border-primary bg-primary/10" : "border-border bg-card"}`}>
                <span className="grid h-11 w-11 place-items-center overflow-hidden rounded-xl bg-muted p-1">
                  {c.logo_url ? <img src={c.logo_url} alt="" loading="lazy" className="h-full w-full object-contain" /> : <Trophy className="h-5 w-5 text-muted-foreground" />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold">{c.name}</span>
                  {c.country && <span className="block truncate text-xs text-muted-foreground">{c.country}</span>}
                </span>
                <span className={`grid h-7 w-7 place-items-center rounded-full transition ${on ? "bg-primary text-primary-foreground" : "border-2 border-border"}`}>{on && <Check className="h-4 w-4" />}</span>
              </button>
            );
          })}
        </div>
        {compList.length === 0 && <p className="p-3 text-center text-xs text-muted-foreground">No matching competition.</p>}
      </div>
  );
}

/** One screen for adding a person or changing what they can open: three plain questions. */
function AccessEditor({ user, onClose, onSaved }: { user: ManagedUser | null; onClose: () => void; onSaved: (created: Secret | null) => void }) {
  const held = (user?.grants ?? []).filter((g) => g.scope !== "rabta" && g.scope !== "ai");
  const [email, setEmail] = useState("");
  const [level, setLevel] = useState<"all" | "some">(held.some((g) => g.scope === "all") || !user ? (user ? "all" : "some") : "some");
  const [scopes, setScopes] = useState<GrantScope[]>(held.filter((g) => g.scope !== "all").map((g) => g.scope));
  const [teamId, setTeamId] = useState(held.find((g) => g.scope === "club_news")?.teamId ?? "");
  const [limitCompetitions, setLimitCompetitions] = useState((user?.competitionIds ?? []).length > 0);
  const [competitionIds, setCompetitionIds] = useState<string[]>(user?.competitionIds ?? []);
  const [blockMatches, setBlockMatches] = useState((user?.noMatchCompetitionIds ?? []).length > 0);
  const [noMatchIds, setNoMatchIds] = useState<string[]>(user?.noMatchCompetitionIds ?? []);
  const [requiresApproval, setRequiresApproval] = useState(user ? held.some((g) => g.requiresApproval) : true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const add = useServerFn(addManagedUser);
  const save = useServerFn(setManagedScopes);

  const teams = useQuery({ queryKey: ["owner-teams"], queryFn: async () => (await supabase.from("teams").select("id,name").order("name")).data ?? [] });
  const comps = useQuery({ queryKey: ["owner-competitions"], queryFn: async () => (await supabase.from("competitions").select("id,name,country,logo_url").order("name")).data ?? [] });

  const chosen: GrantScope[] = level === "all" ? ["all"] : scopes;
  const needsTeam = chosen.includes("club_news");
  const toggle = (scope: GrantScope, on: boolean) => setScopes((list) => (on ? [...new Set([...list, scope])] : list.filter((item) => item !== scope)));
  const ready = chosen.length > 0 && (!needsTeam || !!teamId) && (!!user || /\S+@\S+\.\S+/.test(email.trim()));

  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true); setError(null);
    const payload = { scopes: chosen, teamId: needsTeam ? (teamId || null) : null, competitionIds: limitCompetitions ? competitionIds : [], noMatchCompetitionIds: blockMatches ? noMatchIds : [], requiresApproval };
    try {
      if (user) { await save({ data: { userId: user.id, ...payload } }); toast.success("Access saved"); onSaved(null); }
      else {
        const res = await add({ data: { email, ...payload } });
        toast.success("Person added");
        onSaved(res.password ? { email: email.trim().toLowerCase(), password: res.password, emailed: res.emailed } : null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save that.");
    } finally { setBusy(false); }
  };

  const heading = (step: number, text: string) => <div className="mb-2 px-1 text-[0.7rem] font-black uppercase tracking-widest text-muted-foreground">{step} · {text}</div>;
  const first = user ? 1 : 2;
  return (
    <Modal open fullPage onClose={onClose} title={user ? user.displayName ?? user.email ?? "Edit access" : "Add person"}>
      <div className="mx-auto max-w-xl space-y-6 pb-6">
        {!user && (
          <section>
            {heading(1, "Who")}
            <Field label="Their email"><input autoFocus className={inputCls} inputMode="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" /></Field>
            <p className="mt-1.5 px-1 text-xs text-muted-foreground">If they have no account yet, one is made and you get their password to pass on.</p>
          </section>
        )}

        <section>
          {heading(first, "What can they open")}
          <Segmented value={level} onChange={setLevel} options={[{ key: "some", label: "Only some sections" }, { key: "all", label: "Everything" }]} />
          {level === "all" ? (
            <p className="rounded-2xl bg-primary/5 p-4 text-sm text-muted-foreground">They can open every football and content section. Users, appeals, feedback, notifications, the recycle bin and this page always stay with you.</p>
          ) : (
            <div className="space-y-4">
              {GROUPS.map((group) => (
                <div key={group.title}>
                  <div className="mb-1 px-1 text-xs font-bold">{group.title}</div>
                  <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                    {group.scopes.map(({ scope, hint }) => <Switch key={scope} on={scopes.includes(scope)} onChange={(on) => toggle(scope, on)} label={SCOPE_LABEL[scope]} hint={hint} />)}
                  </div>
                </div>
              ))}
              {needsTeam && (
                <Field label="News for which club?">
                  <select className={inputCls} value={teamId} onChange={(e) => setTeamId(e.target.value)}>
                    <option value="">Pick a club…</option>
                    {(teams.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </Field>
              )}
            </div>
          )}
        </section>

        <section>
          {heading(first + 1, "Limits")}
          <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            <Switch on={requiresApproval} onChange={setRequiresApproval} label="Their work waits for my approval" hint="New players, teams, matches and tickets show in Admin work first" />
            <Switch on={limitCompetitions} onChange={setLimitCompetitions} label="Only certain competitions" hint={limitCompetitions ? `${competitionIds.length} chosen` : "Off — they can work on every competition"} />
          </div>
          {limitCompetitions && <CompetitionPicker all={comps.data ?? []} ids={competitionIds} setIds={setCompetitionIds} title="Tap the competitions they may work on" />}
          <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-card">
            <Switch on={blockMatches} onChange={setBlockMatches} label="No matches in some competitions" hint={blockMatches ? `${noMatchIds.length} chosen` : "Off — they can open matches in every competition they have"} />
          </div>
          {blockMatches && <CompetitionPicker all={limitCompetitions ? (comps.data ?? []).filter((c) => competitionIds.includes(c.id)) : (comps.data ?? [])} ids={noMatchIds} setIds={setNoMatchIds} title="Tap the competitions where they cannot see, add or edit matches" />}
        </section>

        {error && <p className="rounded-xl bg-destructive/10 p-3 text-xs font-semibold text-destructive">{error}</p>}
        <button className={`${actionPrimary} h-12 w-full text-sm`} disabled={!ready || busy} onClick={() => void submit()}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} {user ? "Save access" : "Add person"}
        </button>
      </div>
    </Modal>
  );
}
