import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ExternalLink, FlaskConical, Loader2, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase, STATUS_LABELS, type Competition, type Match, type Team } from "@/lib/db";
import { MatchEditor } from "./match-editor";
import { Field, btnDanger, btnGhost, btnPrimary, inputCls } from "./ui";

/**
 * Main-admin sandbox. Test matches behave exactly like real ones (clock, events, lineups,
 * notifications, public match page) but only the main admin can see them, their alerts go
 * only to the main admin, and they never count in standings.
 */
export function TestZonePanel() {
  const qc = useQueryClient();
  const [competitionId, setCompetitionId] = useState("");
  const [homeId, setHomeId] = useState("");
  const [awayId, setAwayId] = useState("");
  const [minutes, setMinutes] = useState("2");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Match | null>(null);

  const comps = useQuery({
    queryKey: ["admin", "test-zone", "competitions"],
    queryFn: async () => ((await supabase.from("competitions").select("*").order("sort_order").order("name")).data ?? []) as Competition[],
  });
  const comp = comps.data?.find((c) => c.id === competitionId) ?? null;
  const teams = useQuery({
    enabled: !!competitionId,
    queryKey: ["admin", "test-zone", "teams", competitionId, comp?.season ?? null],
    queryFn: async () => {
      let links = supabase.from("competition_teams").select("team_id").eq("competition_id", competitionId);
      if (comp?.season) links = links.eq("season", comp.season);
      let ids = ((await links).data ?? []).map((row) => row.team_id);
      if (ids.length === 0) ids = ((await supabase.from("competition_teams").select("team_id").eq("competition_id", competitionId)).data ?? []).map((row) => row.team_id);
      if (ids.length === 0) return [] as Team[];
      return ((await supabase.from("teams").select("*").in("id", [...new Set(ids)]).order("name")).data ?? []) as Team[];
    },
  });
  const tests = useQuery({
    queryKey: ["admin", "test-zone", "matches"],
    queryFn: async () => ((await supabase.from("matches").select("*, home:home_team_id(*), away:away_team_id(*), competition:competition_id(name)").eq("is_test", true).order("created_at", { ascending: false })).data ?? []) as unknown as (Match & { home: Team | null; away: Team | null; competition: { name: string } | null })[],
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin", "test-zone", "matches"] });

  const create = async () => {
    if (!competitionId || !homeId || !awayId || homeId === awayId) { toast.error("Pick a competition and two different teams."); return; }
    setBusy(true);
    try {
      const kickoff = new Date(Date.now() + Math.max(0, Number(minutes) || 0) * 60_000).toISOString();
      const { error } = await supabase.from("matches").insert({
        competition_id: competitionId, season: comp?.season ?? null, home_team_id: homeId, away_team_id: awayId,
        kickoff_at: kickoff, round: "Test match", status: "scheduled", is_test: true,
      } as never);
      if (error) throw new Error(error.message);
      toast.success("Test match created");
      setHomeId(""); setAwayId("");
      await refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not create the test match"); }
    finally { setBusy(false); }
  };
  const remove = async (id: string) => {
    const { error } = await supabase.from("matches").delete().eq("id", id).eq("is_test", true);
    if (error) toast.error("Could not delete the test match");
    await refresh();
  };

  const editorTeams = editing ? (tests.data ?? []).filter((m) => m.id === editing.id).flatMap((m) => [m.home, m.away]).filter((t): t is Team => Boolean(t)) : [];

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="rounded-2xl border border-primary/25 bg-primary/5 p-4 text-sm">
        <div className="flex items-center gap-2 font-bold"><FlaskConical className="h-4 w-4 text-primary" /> Test zone</div>
        <p className="mt-1 text-muted-foreground">Create a test match and run it like a real one: clock, goals, cards, lineups, penalties and full time. It appears in the app only for you, every notification is sent only to your phone, and it never changes standings.</p>
      </div>

      <div className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Competition">
          <select className={inputCls} value={competitionId} onChange={(e) => { setCompetitionId(e.target.value); setHomeId(""); setAwayId(""); }}>
            <option value="">— select —</option>
            {(comps.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field></div>
        <Field label="Home team">
          <select className={inputCls} value={homeId} onChange={(e) => setHomeId(e.target.value)} disabled={!competitionId}>
            <option value="">— select —</option>
            {(teams.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </Field>
        <Field label="Away team">
          <select className={inputCls} value={awayId} onChange={(e) => setAwayId(e.target.value)} disabled={!competitionId}>
            <option value="">— select —</option>
            {(teams.data ?? []).filter((t) => t.id !== homeId).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </Field>
        <Field label="Kick-off in (minutes)"><input type="number" min={0} max={600} className={inputCls} value={minutes} onChange={(e) => setMinutes(e.target.value)} /></Field>
        <div className="flex items-end"><button className={btnPrimary} disabled={busy} onClick={() => void create()}>{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Create test match</button></div>
        {competitionId && !teams.isLoading && (teams.data ?? []).length === 0 && <p className="text-xs text-muted-foreground sm:col-span-2">This competition has no teams linked yet.</p>}
      </div>

      <div>
        <h3 className="mb-2 text-sm font-bold">Your test matches</h3>
        {tests.isLoading && <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
        {!tests.isLoading && (tests.data ?? []).length === 0 && <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">No test matches yet.</p>}
        <div className="space-y-2">
          {(tests.data ?? []).map((m) => (
            <div key={m.id} className="rounded-2xl border border-border bg-card p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold">{m.home?.name ?? "TBD"} {m.home_score ?? 0} - {m.away_score ?? 0} {m.away?.name ?? "TBD"}</div>
                  <div className="truncate text-xs text-muted-foreground">{m.competition?.name ?? ""} · {STATUS_LABELS[m.status ?? "scheduled"] ?? m.status}</div>
                </div>
                <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[0.6rem] font-black uppercase tracking-wider text-primary">Test</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <button className={btnPrimary} onClick={() => setEditing(m)}><SlidersHorizontal className="h-3.5 w-3.5" /> Manage</button>
                <Link to="/matches/$id" params={{ id: m.id }} className={btnGhost}><ExternalLink className="h-3.5 w-3.5" /> View in app</Link>
                <button className={btnDanger} aria-label="Delete test match" onClick={() => void remove(m.id)}><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          ))}
        </div>
      </div>
      {editing && <MatchEditor match={editing} teams={editorTeams} onClose={() => { setEditing(null); void refresh(); }} />}
    </div>
  );
}
