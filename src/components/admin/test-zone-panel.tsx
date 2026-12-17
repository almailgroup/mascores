import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ExternalLink, FlaskConical, Loader2, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase, STATUS_LABELS, type Competition, type Match, type Team } from "@/lib/db";
import { MatchEditor } from "./match-editor";
import { inputCls } from "./ui";
import { TeamCrest } from "@/components/team-crest";
import { Empty, PanelHead, Pill, Spinner, actionBtn, actionDanger, actionPrimary, card, useConfirm } from "./kit";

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
      // Starts now, so it can be kicked off straight away from Manage.
      const kickoff = new Date().toISOString();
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

  const [ask, confirmDialog] = useConfirm();
  const askRemove = async (id: string) => {
    if (!(await ask({ title: "Delete this test match?", body: "Its events, lineups and alerts are removed with it.", action: "Delete", danger: true }))) return;
    await remove(id);
  };
  const pick = (id: string, name: string, logo: string | null, selected: boolean, onPick: () => void, disabled = false) => (
    <button key={id} type="button" disabled={disabled} onClick={onPick}
      className={`flex min-w-0 items-center gap-2 rounded-xl border p-2 text-start text-xs font-semibold transition active:scale-[0.97] disabled:opacity-30 ${selected ? "border-primary bg-primary/10 text-primary" : "border-border bg-background"}`}>
      <TeamCrest name={name} logo={logo} className="h-6 w-6 shrink-0" /><span className="truncate">{name}</span>
    </button>
  );

  return (
    <div className="mx-auto max-w-2xl">
      <PanelHead icon={FlaskConical} title="Test zone" subtitle="Run a match exactly like a real one. Only you see it, only your phone gets its alerts, and it never touches standings." />

      <div className={`${card} space-y-4`}>
        <div>
          <div className="mb-1.5 text-[0.65rem] font-black uppercase tracking-widest text-muted-foreground">1 · Competition</div>
          <select className={inputCls} value={competitionId} onChange={(e) => { setCompetitionId(e.target.value); setHomeId(""); setAwayId(""); }} aria-label="Competition">
            <option value="">Pick a competition…</option>
            {(comps.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        {competitionId && (
          <>
            <div>
              <div className="mb-1.5 text-[0.65rem] font-black uppercase tracking-widest text-muted-foreground">2 · Home team</div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">{(teams.data ?? []).map((t) => pick(t.id, t.name, t.logo_url, homeId === t.id, () => setHomeId(t.id), awayId === t.id))}</div>
            </div>
            <div>
              <div className="mb-1.5 text-[0.65rem] font-black uppercase tracking-widest text-muted-foreground">3 · Away team</div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">{(teams.data ?? []).map((t) => pick(t.id, t.name, t.logo_url, awayId === t.id, () => setAwayId(t.id), homeId === t.id))}</div>
            </div>
            {teams.isLoading && <Spinner />}
            {!teams.isLoading && (teams.data ?? []).length === 0 && <p className="text-xs text-muted-foreground">This competition has no teams linked yet.</p>}
          </>
        )}
        <button className={`${actionPrimary} h-12 w-full text-sm`} disabled={busy || !competitionId || !homeId || !awayId} onClick={() => void create()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Create test match</button>
        <p className="text-center text-[0.7rem] text-muted-foreground">It is ready straight away — open Manage and start the match whenever you want.</p>
      </div>

      <h3 className="mb-2 mt-6 px-1 text-[0.7rem] font-black uppercase tracking-widest text-muted-foreground">Your test matches</h3>
      {tests.isLoading && <Spinner />}
      {!tests.isLoading && (tests.data ?? []).length === 0 && <Empty icon={FlaskConical} title="No test matches yet" hint="Create one above to try alerts, events and lineups." />}
      <div className="space-y-2.5">
        {(tests.data ?? []).map((m) => (
          <div key={m.id} className={card}>
            <div className="flex items-center justify-between gap-2 text-[0.68rem] text-muted-foreground">
              <span className="truncate">{m.competition?.name ?? ""}</span>
              <Pill tone={["live", "ht"].includes(m.status ?? "") ? "danger" : "primary"}>{STATUS_LABELS[m.status ?? "scheduled"] ?? m.status}</Pill>
            </div>
            <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
              <div className="flex min-w-0 items-center gap-2"><TeamCrest name={m.home?.name ?? "TBD"} logo={m.home?.logo_url ?? null} className="h-8 w-8 shrink-0" /><span className="truncate text-sm font-bold">{m.home?.name ?? "TBD"}</span></div>
              <div className="rounded-xl bg-muted px-3 py-1 text-base font-black tabular-nums">{m.home_score ?? 0} - {m.away_score ?? 0}</div>
              <div className="flex min-w-0 items-center justify-end gap-2"><span className="truncate text-sm font-bold">{m.away?.name ?? "TBD"}</span><TeamCrest name={m.away?.name ?? "TBD"} logo={m.away?.logo_url ?? null} className="h-8 w-8 shrink-0" /></div>
            </div>
            <div className="mt-3 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2">
              <button className={actionPrimary} onClick={() => setEditing(m)}><SlidersHorizontal className="h-4 w-4" /> Manage</button>
              <Link to="/matches/$id" params={{ id: m.id }} className={actionBtn}><ExternalLink className="h-4 w-4" /> View in app</Link>
              <button className={actionDanger} aria-label="Delete test match" onClick={() => void askRemove(m.id)}><Trash2 className="h-4 w-4" /></button>
            </div>
          </div>
        ))}
      </div>
      {editing && <MatchEditor match={editing} teams={editorTeams} onClose={() => { setEditing(null); void refresh(); }} />}
      {confirmDialog}
    </div>
  );
}
