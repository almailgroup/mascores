import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Lock, LogIn, LogOut, ScanLine } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, BackButton } from "@/components/app-shell";
import { BrandLogo } from "@/components/brand-logo";
import { LanguageToggle } from "@/components/language-toggle";
import { TicketScanner } from "@/components/ticket-scanner";
import { useAuth } from "@/hooks/use-auth";
import { useTx } from "@/lib/auto-translate";
import { myAccess } from "@/lib/owner.functions";

export const Route = createFileRoute("/scanner")({
  head: () => ({
    meta: [
      { title: "Ticket scanner — MaScores" },
      { name: "description", content: "Gate staff scan supporter tickets here. Each QR code is accepted once." },
      { property: "og:title", content: "Ticket scanner — MaScores" },
      { property: "og:description", content: "Gate staff scan supporter tickets here. Each QR code is accepted once." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ScannerPage,
});

/** A page with nothing but ticket scanning, for the people working the gate. */
function ScannerPage() {
  const { user, loading } = useAuth();
  const tx = useTx();
  const qc = useQueryClient();
  const access = useServerFn(myAccess);
  const mine = useQuery({
    enabled: !!user,
    queryKey: ["my-access", user?.id],
    queryFn: () => access({}),
  });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const allowed = !!mine.data && (mine.data.isOwner || mine.data.grants.some((g) => g.scope === "scanner" || g.scope === "tickets" || g.scope === "all") || mine.data.ticketing.includes("scan_tickets"));
  const signIn = async () => {
    if (busy || !email.trim() || !password) return;
    setBusy(true); setProblem("");
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setProblem("That email or password is not right. Use the details you were given for the gate.");
    else setPassword("");
  };
  const signOut = async () => { await supabase.auth.signOut(); qc.removeQueries({ queryKey: ["my-access"] }); };
  const field = "h-13 w-full min-w-0 rounded-2xl border border-border bg-background px-4 text-base outline-hidden transition focus:border-primary";

  return (
    <AppShell bare>
      <div className="mx-auto max-w-xl px-4 pb-16 pt-[calc(1rem+var(--sa-top))]">
        <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <BackButton iconOnly className="shrink-0" />
            <BrandLogo showWordmark={false} className="h-10 w-10 shrink-0 object-contain" />
            <div className="min-w-0">
              <h1 className="text-lg font-black leading-tight tracking-tight">{tx("Gate scanner")}</h1>
              <p className="truncate text-xs text-muted-foreground">{user?.email ?? tx("MaScores tickets")}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <LanguageToggle />
            {user && <button type="button" aria-label={tx("Sign out")} title={tx("Sign out")} onClick={() => void signOut()} className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-border bg-card"><LogOut className="h-4 w-4" /></button>}
          </div>
        </div>

        {loading || (user && mine.isLoading) ? (
          <div className="grid place-items-center rounded-3xl border border-border bg-card p-12 text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : !user ? (
          <form onSubmit={(e) => { e.preventDefault(); void signIn(); }} className="overflow-hidden rounded-3xl border border-border bg-card">
            <div className="admin-hero p-5">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-sm"><ScanLine className="h-6 w-6" /></span>
              <h2 className="mt-3 text-2xl font-black tracking-tight">{tx("Sign in to scan")}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{tx("Use the email and password you were given for the gate.")}</p>
            </div>
            <div className="space-y-3 border-t border-border p-4">
              <label className="block"><span className="mb-1.5 block px-1 text-sm font-bold">{tx("Email")}</span>
                <input type="email" inputMode="email" autoComplete="username" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" className={field} /></label>
              <label className="block"><span className="mb-1.5 block px-1 text-sm font-bold">{tx("Password")}</span>
                <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={field} /></label>
              {problem && <p role="alert" className="rounded-2xl bg-destructive/10 px-3 py-2.5 text-xs font-semibold text-destructive">{tx(problem)}</p>}
              <button type="submit" disabled={busy || !email.trim() || !password} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-base font-bold text-primary-foreground shadow-sm transition active:scale-[0.98] disabled:opacity-50">
                {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <LogIn className="h-5 w-5" />} {tx("Sign in")}
              </button>
            </div>
          </form>
        ) : !allowed ? (
          <div className="rounded-3xl border border-border bg-card p-6 text-center">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-primary/10 text-primary"><Lock className="h-6 w-6" /></span>
            <h2 className="mt-4 text-lg font-black">{tx("No scanning access")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{user.email ?? tx("This account")} {tx("has not been given scanning access. Ask the MaScores admin to add this email, or sign in with the gate email.")}</p>
            <button type="button" onClick={() => void signOut()} className="mt-4 inline-flex h-11 items-center rounded-full bg-primary px-6 text-sm font-bold text-primary-foreground">{tx("Use another email")}</button>
          </div>
        ) : (
          <TicketScanner />
        )}
      </div>
    </AppShell>
  );
}
