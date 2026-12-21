import { portraitSource } from "@/lib/portrait-source";
import { useCallback, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Loader2, Search, UserRound, X, type LucideIcon } from "lucide-react";

/** Shared look for every admin section: one card, one header, one set of pills. */
export const card = "rounded-2xl border border-border bg-card p-3.5 shadow-xs";
export const actionBtn = "inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold transition active:scale-[0.97] hover:bg-accent disabled:opacity-50";
export const actionPrimary = "inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-bold text-primary-foreground shadow-sm transition active:scale-[0.97] disabled:opacity-50";
export const actionDanger = "inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-destructive/30 bg-destructive/10 px-3 text-xs font-semibold text-destructive transition active:scale-[0.97] hover:bg-destructive/15 disabled:opacity-50";

export function PanelHead({ icon: Icon, title, subtitle, action }: { icon: LucideIcon; title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-4 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"><Icon className="h-5 w-5" /></div>
      <div className="min-w-0">
        <h2 className="truncate text-lg font-bold leading-tight tracking-tight">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{subtitle}</p>}
      </div>
      {action && <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-1 sm:justify-end">{action}</div>}
    </div>
  );
}

/** Full-width pill switch between the parts of a section. */
export function Segmented<T extends string>({ value, onChange, options, className = "" }: {
  value: T; onChange: (value: T) => void; className?: string;
  options: readonly { key: T; label: string; count?: number | undefined; icon?: LucideIcon }[];
}) {
  return (
    <div role="tablist" className={`mb-4 grid gap-1 rounded-2xl bg-muted p-1 ${className}`} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map(({ key, label, count, icon: Icon }) => (
        <button key={key} type="button" role="tab" aria-selected={value === key} onClick={() => onChange(key)}
          className={`flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition ${value === key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}>
          {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
          <span className="truncate">{label}</span>
          {!!count && <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-destructive px-1 text-[0.6rem] font-black text-destructive-foreground">{count}</span>}
        </button>
      ))}
    </div>
  );
}

const TONES = {
  muted: "bg-muted text-muted-foreground",
  primary: "bg-primary/10 text-primary",
  success: "bg-success/15 text-success",
  warning: "bg-warning/15 text-warning",
  danger: "bg-destructive/10 text-destructive",
} as const;
export function Pill({ tone = "muted", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[0.65rem] font-bold ${TONES[tone]}`}>{children}</span>;
}

export function Empty({ icon: Icon, title, hint }: { icon: LucideIcon; title: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-border px-4 py-8 text-center">
      <div className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-muted text-muted-foreground"><Icon className="h-5 w-5" /></div>
      <div className="mt-2 text-sm font-bold">{title}</div>
      {hint && <p className="mx-auto mt-0.5 max-w-xs text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Spinner() {
  return <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
}

export function SearchField({ value, onChange, placeholder, className = "" }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) {
  return (
    <div className={`relative mb-3 ${className}`}>
      <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="h-11 w-full rounded-2xl border border-border bg-muted/50 ps-10 pe-10 text-base outline-hidden transition focus:border-primary focus:bg-background sm:text-sm" />
      {value && <button type="button" aria-label="Clear search" onClick={() => onChange("")} className="absolute end-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-accent"><X className="h-4 w-4" /></button>}
    </div>
  );
}

export function Face({ src, name, className = "h-10 w-10" }: { src?: string | null | undefined; name?: string | null | undefined; className?: string }) {
  return (
    <div className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-muted text-muted-foreground ${className}`} aria-label={name ?? undefined}>
      {src ? <img src={portraitSource(src)} alt="" className="h-full w-full object-cover" /> : <UserRound className="h-1/2 w-1/2" />}
    </div>
  );
}

/** "3 min ago", "Yesterday 21:40", or the date for older things. */
export function when(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  const diff = Date.now() - date.getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min ago`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${hours}h ago`;
  if (hours < 24 * 7) return `${Math.round(hours / 24)}d ago`;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

type Ask = { title: string; body?: string; action?: string; danger?: boolean };

/** One-tap confirmation shown inside the app, instead of the browser's own box. */
export function useConfirm() {
  const [state, setState] = useState<(Ask & { resolve: (ok: boolean) => void }) | null>(null);
  const ask = useCallback((question: Ask) => new Promise<boolean>((resolve) => setState({ ...question, resolve })), []);
  const close = (ok: boolean) => { state?.resolve(ok); setState(null); };
  const dialog = state && typeof document !== "undefined" ? createPortal(
    <div className="fixed inset-0 z-[210] flex items-end justify-center bg-foreground/50 p-4 backdrop-blur-sm animate-in fade-in duration-150 sm:items-center" style={{ paddingBottom: "calc(1rem + var(--sa-bottom))" }} onClick={() => close(false)}>
      <div role="alertdialog" aria-modal="true" aria-label={state.title} onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl border border-border bg-card p-5 text-center shadow-2xl animate-in slide-in-from-bottom-4 zoom-in-95 duration-200">
        <div className={`mx-auto grid h-12 w-12 place-items-center rounded-full ${state.danger ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"}`}><AlertTriangle className="h-5 w-5" /></div>
        <div className="mt-3 text-base font-bold">{state.title}</div>
        {state.body && <p className="mt-1 text-sm text-muted-foreground">{state.body}</p>}
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button type="button" className="h-11 rounded-2xl border border-border bg-background text-sm font-semibold" onClick={() => close(false)}>Cancel</button>
          <button type="button" autoFocus className={`h-11 rounded-2xl text-sm font-bold ${state.danger ? "bg-destructive text-destructive-foreground" : "bg-primary text-primary-foreground"}`} onClick={() => close(true)}>{state.action ?? "Confirm"}</button>
        </div>
      </div>
    </div>,
    document.body,
  ) : null;
  return [ask, dialog] as const;
}
