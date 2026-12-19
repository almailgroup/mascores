import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, Loader2, Trash2, UserPlus, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { addTicketingStaff, listTicketingStaff, removeTicketingStaff } from "@/lib/owner.functions";
import { TICKETING_PERMISSIONS, TICKETING_ROLES, roleLabel, type TicketingRole } from "@/lib/ticketing";
import { Empty, Face, PanelHead, Pill, Segmented, Spinner, actionBtn, actionDanger, card, useConfirm, when } from "../kit";
import { inputCls } from "../ui";

/** Main admin only: who holds a ticketing role, and what each role may do. The database enforces both. */
export function TicketingStaff() {
  const [view, setView] = useState<"people" | "roles">("people");
  return (
    <div className="mx-auto max-w-3xl">
      <PanelHead icon={UsersRound} title="Staff & permissions" subtitle={view === "people" ? "Give a person a ticketing role by email." : "Choose what each role is allowed to do."} />
      <Segmented value={view} onChange={setView} options={[{ key: "people", label: "People" }, { key: "roles", label: "Role permissions" }]} />
      {view === "people" ? <People /> : <Roles />}
    </div>
  );
}

function People() {
  const qc = useQueryClient();
  const list = useServerFn(listTicketingStaff);
  const add = useServerFn(addTicketingStaff);
  const remove = useServerFn(removeTicketingStaff);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<TicketingRole>("stadium_manager");
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState<{ email: string; password: string | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const [ask, confirmDialog] = useConfirm();
  const people = useQuery({ queryKey: ["admin", "ticketing-staff"], queryFn: () => list({}) });
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin", "ticketing-staff"] });
  const valid = /^\S+@\S+\.\S+$/.test(email.trim());

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    try {
      const res = await add({ data: { email: email.trim(), role } });
      setSecret({ email: email.trim().toLowerCase(), password: res.password });
      setCopied(false); setEmail("");
      toast.success("Role given");
      await refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not add this email."); }
    finally { setBusy(false); }
  };
  const takeAway = async (id: string, label: string, roleName: string) => {
    if (!(await ask({ title: "Remove this role?", body: `${label} will no longer be ${roleName}.`, action: "Remove", danger: true }))) return;
    try { await remove({ data: { id } }); toast.success("Role removed"); await refresh(); }
    catch { toast.error("Could not remove the role."); }
  };

  return (
    <div>
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className={`${card} mb-4 space-y-2.5`}>
        <label htmlFor="staff-email" className="block px-1 text-sm font-bold">Add a person by email</label>
        <input id="staff-email" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" className={`${inputCls} h-12`} />
        <label htmlFor="staff-role" className="block px-1 text-sm font-bold">Role</label>
        <select id="staff-role" className={`${inputCls} h-12`} value={role} onChange={(e) => setRole(e.target.value as TicketingRole)}>
          {TICKETING_ROLES.map((r) => <option key={r.key} value={r.key}>{r.label} — {r.hint}</option>)}
        </select>
        <button type="submit" disabled={!valid || busy} className="inline-flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground transition active:scale-[0.98] disabled:opacity-50">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />} Give role
        </button>
      </form>

      {secret && (
        <div role="status" className="mb-4 rounded-2xl border border-success/30 bg-success/10 p-4">
          <div className="flex items-center gap-2 text-sm font-bold text-success"><Check className="h-4 w-4" /> {secret.email} was added</div>
          {secret.password ? (
            <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl bg-card p-3">
              <div className="min-w-0 text-sm"><div className="truncate font-semibold">{secret.email}</div><div className="select-text font-mono font-bold">{secret.password}</div></div>
              <button type="button" className={actionBtn} onClick={async () => { try { await navigator.clipboard.writeText(`${secret.email}\n${secret.password ?? ""}`); setCopied(true); } catch { toast.error("Could not copy."); } }}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Copied" : "Copy"}</button>
            </div>
          ) : <p className="mt-2 text-xs text-muted-foreground">This email already has a MaScores account, so they sign in with their own password.</p>}
        </div>
      )}

      {people.isLoading && <Spinner />}
      <div className="space-y-2">
        {(people.data ?? []).map((person) => {
          const label = person.email ?? person.displayName ?? "This account";
          return (
            <div key={person.id} className={`${card} grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 !p-3`}>
              <Face name={person.displayName ?? person.email} className="h-11 w-11" />
              <div className="min-w-0">
                <div className="truncate text-sm font-bold">{person.email ?? "No email"}</div>
                <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground"><Pill tone="primary">{roleLabel(person.role)}</Pill><span className="truncate">Added {when(person.addedAt)}</span></div>
              </div>
              <button type="button" aria-label={`Remove ${label}`} className={`${actionDanger} !px-3`} onClick={() => void takeAway(person.id, label, roleLabel(person.role))}><Trash2 className="h-4 w-4" /></button>
            </div>
          );
        })}
      </div>
      {people.data?.length === 0 && <Empty icon={UsersRound} title="No ticketing staff yet" hint="Add a person's email and choose their role." />}
      {confirmDialog}
    </div>
  );
}

function Roles() {
  const qc = useQueryClient();
  const key = ["admin", "ticketing-role-permissions"];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase.from("ticketing_role_permissions").select("role,permission");
      if (error) throw error;
      return new Set((data ?? []).map((row) => `${row.role}:${row.permission}`));
    },
  });
  const [pending, setPending] = useState<string | null>(null);
  const toggle = async (role: string, permission: string) => {
    const id = `${role}:${permission}`;
    if (pending) return;
    const on = q.data?.has(id) ?? false;
    setPending(id);
    // The switch answers at once; a refused save puts it back.
    qc.setQueryData<Set<string>>(key, (current) => { const next = new Set(current); if (on) next.delete(id); else next.add(id); return next; });
    const { error } = on
      ? await supabase.from("ticketing_role_permissions").delete().eq("role", role).eq("permission", permission)
      : await supabase.from("ticketing_role_permissions").insert({ role, permission });
    setPending(null);
    if (error) { toast.error("Could not save that permission."); void qc.invalidateQueries({ queryKey: key }); }
  };
  if (q.isLoading) return <Spinner />;
  return (
    <div className="space-y-3">
      <p className="px-1 text-xs text-muted-foreground">You always have every permission. Permissions marked “later” are saved now and start deciding things when that part of ticketing is built.</p>
      {TICKETING_ROLES.map((role) => (
        <div key={role.key} className={card}>
          <div className="text-sm font-bold">{role.label}</div>
          <div className="text-xs text-muted-foreground">{role.hint}</div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {TICKETING_PERMISSIONS.map((permission) => {
              const on = q.data?.has(`${role.key}:${permission.key}`) ?? false;
              return (
                <button key={permission.key} type="button" role="switch" aria-checked={on} onClick={() => void toggle(role.key, permission.key)}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition active:scale-[0.97] ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-muted-foreground"}`}>
                  {on && <Check className="h-3.5 w-3.5" />} {permission.label}{!permission.live && <span className="opacity-70">· later</span>}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
