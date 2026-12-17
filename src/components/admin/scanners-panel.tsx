import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, KeyRound, Loader2, ScanLine, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { addScanner, listScanners, removeScanner, resetManagedPassword } from "@/lib/owner.functions";
import { Empty, Face, PanelHead, Spinner, actionBtn, actionDanger, card, useConfirm, when } from "./kit";

/** Who may scan tickets at the stadium gate. Each person signs in at /scanner with the email added here. */
export function ScannersPanel() {
  const qc = useQueryClient();
  const list = useServerFn(listScanners);
  const add = useServerFn(addScanner);
  const remove = useServerFn(removeScanner);
  const reset = useServerFn(resetManagedPassword);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState<{ email: string; password: string | null; emailed: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [ask, confirmDialog] = useConfirm();
  const people = useQuery({ queryKey: ["admin", "scanners"], queryFn: () => list({}) });
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin", "scanners"] });
  const valid = /^\S+@\S+\.\S+$/.test(email.trim());

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    try {
      const res = await add({ data: { email: email.trim() } });
      setSecret({ email: email.trim().toLowerCase(), password: res.password, emailed: res.emailed });
      setCopied(false); setEmail("");
      toast.success("Scanning access given");
      await refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not add this email."); }
    finally { setBusy(false); }
  };
  const takeAway = async (userId: string, label: string) => {
    if (!(await ask({ title: "Remove scanning access?", body: `${label} will no longer be able to scan tickets.`, action: "Remove", danger: true }))) return;
    try { await remove({ data: { userId } }); toast.success("Access removed"); await refresh(); }
    catch { toast.error("Could not remove access."); }
  };
  const newPassword = async (userId: string, label: string) => {
    if (!(await ask({ title: "Set the sign-in password?", body: `${label} gets the MaScores password for this account. Any password they chose themselves stops working.`, action: "Show password" }))) return;
    try { const res = await reset({ data: { userId } }); setSecret({ email: label, password: res.password, emailed: false }); setCopied(false); }
    catch { toast.error("Could not set the password."); }
  };
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setCopied(true); } catch { toast.error("Could not copy."); } };

  return (
    <div className="mx-auto max-w-2xl">
      <PanelHead icon={ScanLine} title="Gate scanners" subtitle="Stadium staff who scan tickets. They sign in at mascores.live/scanner and see nothing else." />

      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className={`${card} mb-4`}>
        <label htmlFor="scanner-email" className="mb-1.5 block px-1 text-sm font-bold">Add a person by email</label>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <input id="scanner-email" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com"
            className="h-12 min-w-0 rounded-xl border border-border bg-background px-3.5 text-base outline-hidden focus:border-primary" />
          <button type="submit" disabled={!valid || busy} className="inline-flex h-12 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground transition active:scale-95 disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />} Add
          </button>
        </div>
      </form>

      {secret && (
        <div role="status" className="mb-4 rounded-2xl border border-success/30 bg-success/10 p-4">
          <div className="flex items-center gap-2 text-sm font-bold text-success"><Check className="h-4 w-4" /> {secret.email} can scan now</div>
          {secret.password ? (
            <>
              <p className="mt-2 text-xs text-muted-foreground">Give them these sign-in details{secret.emailed ? " (a sign-in email was sent too)" : ""}:</p>
              <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl bg-card p-3">
                <div className="min-w-0 text-sm"><div className="truncate font-semibold">{secret.email}</div><div className="select-text font-mono font-bold">{secret.password}</div></div>
                <button type="button" className={actionBtn} onClick={() => void copy(`${secret.email}\n${secret.password ?? ""}`)}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Copied" : "Copy"}</button>
              </div>
            </>
          ) : <p className="mt-2 text-xs text-muted-foreground">This email already has a MaScores account, so they sign in with their own password.</p>}
        </div>
      )}

      {people.isLoading && <Spinner />}
      <div className="space-y-2">
        {(people.data ?? []).map((person) => {
          const label = person.email ?? person.displayName ?? "This account";
          return (
            <div key={person.userId} className={`${card} grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 !p-3`}>
              <Face name={person.displayName ?? person.email} className="h-11 w-11" />
              <div className="min-w-0">
                <div className="truncate text-sm font-bold">{person.email ?? "No email"}</div>
                <div className="truncate text-xs text-muted-foreground">{person.displayName ? `${person.displayName} · ` : ""}Added {when(person.addedAt)}</div>
              </div>
              <div className="flex shrink-0 gap-1.5">
                <button type="button" aria-label={`Password for ${label}`} className={`${actionBtn} !px-3`} onClick={() => void newPassword(person.userId, label)}><KeyRound className="h-4 w-4" /></button>
                <button type="button" aria-label={`Remove ${label}`} className={`${actionDanger} !px-3`} onClick={() => void takeAway(person.userId, label)}><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          );
        })}
      </div>
      {people.data?.length === 0 && <Empty icon={ScanLine} title="No gate scanners yet" hint="Add the email of the person working the gate." />}
      {confirmDialog}
    </div>
  );
}
