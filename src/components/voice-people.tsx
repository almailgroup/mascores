import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Search, X, Check, Crown, Clock, ChevronRight, UserRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { toast } from "sonner";

export function VoiceBadge({ badge }: { badge?: string | null }) {
  const { lang } = useI18n();
  if(badge==='owner')return <span role="img" aria-label={lang==='ar'?'مالك MaScores':'MaScores owner'} title={lang==='ar'?'مالك MaScores':'MaScores owner'} className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-warning bg-foreground text-warning"><Crown className="h-3.5 w-3.5" strokeWidth={2.5}/></span>;
  return badge === "golden" || badge === "verified" ? <span role="img" aria-label={badge === "golden" ? (lang === "ar" ? "توثيق ذهبي" : "Golden verified") : (lang === "ar" ? "موثق" : "Verified")} className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full shadow-sm ${badge === "golden" ? "bg-gradient-to-br from-warning via-warning to-warning/70 text-primary-foreground" : "bg-primary text-primary-foreground"}`}><Check className="h-3 w-3" strokeWidth={3} /></span> : null;
}
export function VoiceUserBadge({ userId }: { userId?: string }) {
  const result = useQuery({ queryKey: ["voice-badge", userId], enabled: !!userId, queryFn: async () => { if (!userId) return null; const { data } = await supabase.rpc('display_voice_badge',{_user:userId}); return data; } });
  return <VoiceBadge badge={result.data} />;
}

export function VoicePeople({ admin = false, alwaysOpen = false }: { admin?: boolean; alwaysOpen?: boolean }) {
  const { lang } = useI18n();
  const label = (en: string, ar: string) => lang === "ar" ? ar : en;
  const [active, setActive] = useState(alwaysOpen);
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const qc = useQueryClient();
  const boxRef = useRef<HTMLElement>(null);
  // Close only on a tap outside; closing on blur unmounted the list before a profile tap could open it.
  useEffect(() => {
    if (!active || admin || alwaysOpen) return;
    const outside = (e: PointerEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setActive(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [active, admin, alwaysOpen]);
  useEffect(() => { try { const saved = JSON.parse(localStorage.getItem("mas.voice.search") ?? "[]"); if (Array.isArray(saved)) setHistory(saved.filter((v) => typeof v === "string").slice(0, 8)); } catch { /* optional */ } }, []);
  useEffect(() => { const timer = setTimeout(() => setTerm(q.trim()), 250); return () => clearTimeout(timer); }, [q]);
  const people = useQuery({ queryKey: ["voice-people", term, admin], enabled: admin || active || alwaysOpen, queryFn: async () => { const { data, error } = await supabase.rpc("voice_people", { _q: term, _admin: admin }); if (error) throw error; return data ?? []; } });
  useEffect(() => {
    if (admin || !term || people.isLoading || !people.data?.length) return;
    const timer = setTimeout(() => {
      setHistory((old) => { const next = [term, ...old.filter((v) => v !== term)].slice(0, 8); try { localStorage.setItem("mas.voice.search", JSON.stringify(next)); } catch { /* optional */ } return next; });
    }, 500);
    return () => clearTimeout(timer);
  }, [admin, term, people.isLoading, people.data]);
  const remember = () => { if (!term) return; const next = [term, ...history.filter((v) => v !== term)].slice(0, 8); setHistory(next); try { localStorage.setItem("mas.voice.search", JSON.stringify(next)); } catch { /* optional */ } };
  const setBadge = async (id: string, badge: string) => {
    const result = badge ? await supabase.from("voice_user_badges").upsert({ user_id: id, badge }) : await supabase.from("voice_user_badges").delete().eq("user_id", id);
    if (result.error) { toast.error(label("Could not save verification", "تعذر حفظ التوثيق")); return; }
    await qc.invalidateQueries({ queryKey: ["voice-people"] });
  };
  const rank = (badge: string | null) => badge === 'owner' ? 3 : badge === "golden" ? 2 : badge === "verified" ? 1 : 0;
  const sorted = [...(people.data ?? [])].sort((a, b) => rank(b.badge) - rank(a.badge) || Number(b.followers) - Number(a.followers));
  const visible = !term && !admin ? sorted.slice(0, 5) : sorted;
  return (
    <section ref={boxRef} onFocus={() => setActive(true)} onClick={() => setActive(true)} className="mb-5 space-y-3">
      <div className={`flex items-center gap-2.5 rounded-2xl border bg-card px-4 py-2.5 shadow-xs transition ${active ? "border-primary/60 ring-2 ring-primary/15" : "border-border/80 hover:border-border"}`}>
        <Search className="h-4.5 w-4.5 shrink-0 text-muted-foreground" />
        <input
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          autoComplete="off"
          aria-label={label("Search for people", "ابحث عن أشخاص")}
          placeholder={label("Search for people", "ابحث عن أشخاص")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
        {q && (
          <Button variant="ghost" size="icon" aria-label="Clear search" onClick={() => setQ("")} className="h-7 w-7 rounded-full">
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>
      {(active || admin || alwaysOpen) && (
        <div className="rounded-3xl border border-border/80 bg-card p-4 shadow-sm">
          {!q && history.length > 0 && (
            <div className="mb-3.5 flex flex-wrap items-center gap-1.5 border-b border-border/70 pb-3">
              <span className="inline-flex items-center gap-1 text-[0.7rem] font-semibold uppercase tracking-wider text-muted-foreground me-1">
                <Clock className="h-3 w-3" /> {label("Recent", "الأخيرة")}
              </span>
              {history.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setQ(item)}
                  className="inline-flex h-7 items-center rounded-full border border-border/80 bg-muted/50 px-3 text-xs font-medium transition hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
                >
                  {item}
                </button>
              ))}
              <Button
                variant="ghost"
                size="icon"
                aria-label="Clear search history"
                onClick={() => { setHistory([]); localStorage.removeItem("mas.voice.search"); }}
                className="ms-auto h-7 w-7 rounded-full text-muted-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[0.7rem] font-bold uppercase tracking-widest text-muted-foreground">
              {admin ? label("Voice users", "مستخدمو الغرف الصوتية") : term ? label("People", "الأشخاص") : label("Recommended hosts", "حسابات مقترحة")}
            </h2>
          </div>
          {people.isError && <p className="py-2 text-sm text-destructive">{label("Could not load people", "تعذر تحميل الأشخاص")}</p>}
          <div className="grid gap-1.5 sm:grid-cols-2">
            {visible.map((person) => (
              <div key={person.id} className="flex min-w-0 items-center gap-3 rounded-2xl px-2.5 py-2 transition hover:bg-muted/60">
                <Link to="/u/$username" params={{ username: person.username ?? "" }} onClick={remember} className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full border border-border/80 bg-muted text-sm font-bold">
                    {person.avatar_url ? (
                      <img src={person.avatar_url} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} className="h-full w-full object-cover" />
                    ) : (
                      <UserRound className="h-5 w-5 text-muted-foreground" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-bold">{person.display_name ?? person.username}</span>
                      <VoiceBadge badge={person.badge} />
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      @{person.username} · <span className="tabular-nums">{Number(person.followers).toLocaleString()}</span> {label("followers", "متابع")}
                    </p>
                  </div>
                  {!admin && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/60 rtl:rotate-180" />}
                </Link>
                {admin && person.badge !== "owner" && (
                  <select
                    aria-label={`Verification for ${person.username}`}
                    value={person.badge ?? ""}
                    onChange={(e) => void setBadge(person.id, e.target.value)}
                    className="max-w-32 rounded-xl border border-border bg-background p-2 text-base"
                  >
                    <option value="">None</option>
                    <option value="verified">Verified</option>
                    <option value="golden">Golden verified</option>
                  </select>
                )}
              </div>
            ))}
          </div>
          {!people.isLoading && !people.isError && people.data?.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">{label("No people found", "لا توجد نتائج")}</p>
          )}
        </div>
      )}
    </section>
  );
}