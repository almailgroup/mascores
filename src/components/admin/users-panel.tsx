import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, ShieldOff, ShieldCheck, UserCog } from "lucide-react";
import { toast } from "sonner";
import { listModeratedUsers, setUserSuspension, clearUserSuspension, type ModeratedUser } from "@/lib/moderation.functions";
import { Field, inputCls, Modal } from "./ui";
import { BanHistory } from "./ban-history";
import { Empty, Face, PanelHead, Pill, SearchField, Segmented, Spinner, actionBtn, actionDanger, actionPrimary, card, useConfirm } from "./kit";

export const isRestricted = (user: Pick<ModeratedUser, "banned" | "suspendedUntil">) =>
  user.banned || (!!user.suspendedUntil && new Date(user.suspendedUntil).getTime() > Date.now());

export const restrictionLabel = (user: Pick<ModeratedUser, "banned" | "suspendedUntil">) => {
  if (user.banned) return "Banned";
  if (user.suspendedUntil && new Date(user.suspendedUntil).getTime() > Date.now()) return `Suspended until ${new Date(user.suspendedUntil).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
  return "Active";
};

/** Admin moderation: ban an account for good or suspend it for a set number of days. */
export function UsersPanel() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"all" | "restricted">("all");
  const [target, setTarget] = useState<ModeratedUser | null>(null);
  const [ask, confirmDialog] = useConfirm();
  const load = useServerFn(listModeratedUsers);
  const clear = useServerFn(clearUserSuspension);

  const users = useQuery({ queryKey: ["admin-users"], queryFn: () => load({ data: {} }) });
  const term = search.trim().toLowerCase();
  const all = users.data ?? [];
  const restricted = all.filter(isRestricted);
  const rows = (view === "restricted" ? restricted : all).filter((user) => !term || (user.email ?? "").toLowerCase().includes(term) || (user.displayName ?? "").toLowerCase().includes(term));
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["admin-users"] }); void qc.invalidateQueries({ queryKey: ["ban-history"] }); };

  const lift = async (user: ModeratedUser) => {
    if (!(await ask({ title: `Lift the restriction on ${user.displayName ?? user.email ?? "this account"}?`, body: "Previous strikes stay in the history.", action: "Lift" }))) return;
    await clear({ data: { userId: user.id } });
    toast.success("Restriction lifted");
    refresh();
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PanelHead icon={UserCog} title="Users" subtitle="Suspend or ban an account. Restricted people cannot use the app until it ends or you lift it." />
      <Segmented value={view} onChange={setView} options={[{ key: "all", label: `Everyone · ${all.length}` }, { key: "restricted", label: `Restricted · ${restricted.length}` }]} />
      <SearchField value={search} onChange={setSearch} placeholder="Search a name or email" />
      {users.isLoading && <Spinner />}
      {users.isError && <p className="text-sm text-destructive">Could not load accounts.</p>}
      <div className="space-y-2">
        {rows.slice(0, 200).map((user) => {
          const limited = isRestricted(user);
          return (
            <div key={user.id} className={card}>
              <div className="flex items-center gap-3">
                <Face src={user.avatarUrl} name={user.displayName} className="h-11 w-11" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold">{user.displayName ?? user.email ?? "Account"}</div>
                  <div className="truncate text-xs text-muted-foreground">{user.email}</div>
                </div>
                <Pill tone={limited ? "danger" : "success"}>{restrictionLabel(user)}</Pill>
              </div>
              {limited && user.reason && <p className="mt-2 rounded-xl bg-destructive/5 px-3 py-2 text-xs text-destructive">Reason: {user.reason}</p>}
              <BanHistory userId={user.id} />
              <div className="mt-3 grid grid-cols-2 gap-2">
                {limited ? <button className={actionBtn} onClick={() => void lift(user)}><ShieldCheck className="h-4 w-4" /> Lift restriction</button> : <span />}
                <button className={actionDanger} onClick={() => setTarget(user)}><ShieldOff className="h-4 w-4" /> {limited ? "Change" : "Restrict"}</button>
              </div>
            </div>
          );
        })}
      </div>
      {!users.isLoading && rows.length === 0 && <Empty icon={UserCog} title="No accounts here" hint={view === "restricted" ? "Nobody is banned or suspended." : "No account matches that search."} />}
      {target && <RestrictModal user={{ id: target.id, name: target.displayName ?? target.email ?? "account" }} onClose={() => setTarget(null)} onDone={() => { setTarget(null); refresh(); }} />}
      {confirmDialog}
    </div>
  );
}

/** Suspend-or-ban sheet, shared by Users and Reports so a report can be acted on in place. */
export function RestrictModal({ user, defaultReason = "", onClose, onDone }: { user: { id: string; name: string }; defaultReason?: string; onClose: () => void; onDone: () => void }) {
  const save = useServerFn(setUserSuspension);
  const [mode, setMode] = useState<"suspend" | "ban">("suspend");
  const [days, setDays] = useState("1");
  const [reason, setReason] = useState(defaultReason);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ask, confirmDialog] = useConfirm();

  const submit = async () => {
    const length = Math.max(1, Number(days) || 1);
    const ok = await ask(mode === "ban"
      ? { title: `Ban ${user.name} permanently?`, body: "They will not be able to use the app until you lift it.", action: "Ban", danger: true }
      : { title: `Suspend ${user.name} for ${length} day${length === 1 ? "" : "s"}?`, body: "Earlier strikes can make it longer.", action: "Suspend", danger: true });
    if (!ok) return;
    setBusy(true); setError(null);
    try {
      await save({ data: { userId: user.id, banned: mode === "ban", days: mode === "ban" ? 0 : length, reason } });
      toast.success(mode === "ban" ? "Account banned" : "Account suspended");
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this restriction.");
    } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title={`Restrict ${user.name}`}>
      <div className="space-y-3">
        <Segmented className="!mb-0" value={mode} onChange={setMode} options={[{ key: "suspend", label: "Suspend for a while" }, { key: "ban", label: "Ban for good" }]} />
        {mode === "suspend" && (
          <Field label="How many days">
            <div className="flex flex-wrap gap-2">
              {["1", "3", "7", "30"].map((d) => <button key={d} type="button" onClick={() => setDays(d)} className={`h-10 min-w-12 rounded-xl px-3 text-sm font-bold ${days === d ? "bg-primary text-primary-foreground" : "border border-border bg-background"}`}>{d}</button>)}
              <input className={`${inputCls} !w-24`} inputMode="numeric" aria-label="Days" value={days} onChange={(e) => setDays(e.target.value)} />
            </div>
          </Field>
        )}
        <Field label="Reason (the user sees this)"><input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Abusive messages in match chat" /></Field>
        <p className="text-xs text-muted-foreground">First strike uses the days you pick. A second strike is at least 7 days. A third is permanent.</p>
        <BanHistory userId={user.id} />
        {error && <p className="text-xs text-destructive">{error}</p>}
        <div className="grid grid-cols-2 gap-2">
          <button className={actionBtn} onClick={onClose}>Cancel</button>
          <button className={actionPrimary} disabled={busy} onClick={() => void submit()}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} Save restriction</button>
        </div>
      </div>
      {confirmDialog}
    </Modal>
  );
}
