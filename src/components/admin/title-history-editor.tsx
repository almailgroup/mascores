import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Calculator, Loader2, Plus, Save, Trash2, Pencil } from "lucide-react";
import { calculateCompetitionTitles, collectCompetitionTitleTeamIds } from "@/lib/competition-titles";
import { inputCls } from "./ui";

export function TitleHistoryEditor({ competitionId, teams }: { competitionId: string; teams: { id: string; name: string }[] }) {
  const qc = useQueryClient();
  const [season, setSeason] = useState("");
  const [teamId, setTeamId] = useState("");
  const [busy, setBusy] = useState(false);
  const [totalsBusy, setTotalsBusy] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [addedTeamIds, setAddedTeamIds] = useState<string[]>([]);
  const [teamToAdd, setTeamToAdd] = useState("");
  const [totalsDirty, setTotalsDirty] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const history = useQuery({
    queryKey: ["competition-title-history", competitionId],
    queryFn: async () => {
      const { data, error } = await supabase.from("competition_title_history").select("id,season,team_id,team:teams(id,name,logo_url)").eq("competition_id", competitionId).order("season", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const totals = useQuery({
    queryKey: ["admin", "comp-titles", competitionId],
    queryFn: async () => {
      const { data, error } = await supabase.from("competition_teams").select("team_id,titles").eq("competition_id", competitionId);
      if (error) throw error;
      return data ?? [];
    },
  });

  const totalsByTeam = useMemo(() => {
    const values = new Map<string, number>();
    for (const row of totals.data ?? []) values.set(row.team_id, Math.max(values.get(row.team_id) ?? 0, row.titles ?? 0));
    return values;
  }, [totals.data]);
  const titleTeams = useMemo(() => collectCompetitionTitleTeamIds(history.data ?? [], totals.data ?? [], addedTeamIds)
    .map((id) => ({
      id,
      name: teams.find((team) => team.id === id)?.name
        ?? history.data?.find((row) => row.team_id === id)?.team?.name
        ?? "Unknown team",
    }))
    .sort((a, b) => a.name.localeCompare(b.name)), [teams, history.data, totals.data, addedTeamIds]);

  useEffect(() => {
    if (totalsDirty || !totals.data) return;
    setDrafts(Object.fromEntries(titleTeams.map((team) => [team.id, String(totalsByTeam.get(team.id) ?? 0)])));
  }, [titleTeams, totals.data, totalsByTeam, totalsDirty]);

  const invalidateTotals = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["admin", "comp-titles", competitionId] }),
      qc.invalidateQueries({ queryKey: ["comp-titles", competitionId] }),
    ]);
  };

  const persistTotals = async (nextDrafts: Record<string, string>, successMessage: string) => {
    if (totalsBusy) return;
    const entries: { teamId: string; titles: number }[] = [];
    for (const team of titleTeams) {
      const raw = (nextDrafts[team.id] ?? "").trim();
      const value = Number(raw);
      if (!raw || !Number.isInteger(value) || value < 0) {
        setError(`Enter a whole number of zero or more for ${team.name}.`);
        return;
      }
      entries.push({ teamId: team.id, titles: value });
    }
    setTotalsBusy(true);
    setError("");
    setNotice("");
    try {
      const results = await Promise.all(entries.map(({ teamId, titles }) => totalsByTeam.has(teamId)
        ? supabase.from("competition_teams").update({ titles }).eq("competition_id", competitionId).eq("team_id", teamId)
        : supabase.from("competition_teams").insert({ competition_id: competitionId, team_id: teamId, titles }),
      ));
      const failure = results.find((result) => result.error);
      if (failure?.error) throw failure.error;
      await invalidateTotals();
      setDrafts(Object.fromEntries(entries.map((entry) => [entry.teamId, String(entry.titles)])));
      setTotalsDirty(false);
      setNotice(successMessage);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save title totals.");
      await invalidateTotals();
    } finally {
      setTotalsBusy(false);
    }
  };

  const calculateTotals = async () => {
    if (totalsBusy || !history.data?.length || !titleTeams.length) return;
    const calculated = calculateCompetitionTitles(history.data, titleTeams.map((team) => team.id));
    const nextDrafts = Object.fromEntries(titleTeams.map((team) => [team.id, String(calculated[team.id] ?? 0)]));
    setDrafts(nextDrafts);
    setTotalsDirty(true);
    setCalculating(true);
    await persistTotals(nextDrafts, "Title totals calculated from title history.");
    setCalculating(false);
  };

  const save = async () => {
    if (!season.trim() || !teamId || busy) return;
    setBusy(true); setError("");
    const { error } = await supabase.from("competition_title_history").upsert({ competition_id: competitionId, season: season.trim(), team_id: teamId }, { onConflict: "competition_id,season" });
    setBusy(false);
    if (error) { setError(error.message); return; }
    setSeason(""); setTeamId("");
    await qc.invalidateQueries({ queryKey: ["competition-title-history", competitionId] });
  };
  const remove = async (id: string) => {
    setError("");
    const { error } = await supabase.from("competition_title_history").delete().eq("id", id);
    if (error) { setError(error.message); return; }
    await qc.invalidateQueries({ queryKey: ["competition-title-history", competitionId] });
  };

  const shownTeamIds = new Set(titleTeams.map((team) => team.id));
  const availableTeams = teams.filter((team) => !shownTeamIds.has(team.id));
  const addTitleTeam = () => {
    if (!teamToAdd || shownTeamIds.has(teamToAdd)) return;
    setAddedTeamIds((current) => [...current, teamToAdd]);
    setDrafts((current) => ({ ...current, [teamToAdd]: "0" }));
    setTotalsDirty(true);
    setNotice("");
    setTeamToAdd("");
  };

  return <div className="space-y-5 border-t border-border pt-4">
    <section className="space-y-3 rounded-2xl border border-border bg-card p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold">Most titles</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">Set each team’s all-time total for this competition.</p>
        </div>
        <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5" disabled={totalsBusy || history.isLoading || !history.data?.length || !titleTeams.length} onClick={() => void calculateTotals()}>
          {calculating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Calculator className="h-3.5 w-3.5" />}
          Calculate from title history
        </Button>
      </div>
      <p className="text-[0.7rem] text-muted-foreground">Every team in the title history appears below. Pick any other team to set its total.</p>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <select aria-label="Pick a team for title totals" className={inputCls} value={teamToAdd} disabled={totalsBusy} onChange={(event) => setTeamToAdd(event.target.value)}>
          <option value="">Pick a team</option>
          {availableTeams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
        </select>
        <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5 self-center" disabled={!teamToAdd || totalsBusy} onClick={addTitleTeam}>
          <Plus className="h-3.5 w-3.5" /> Add team
        </Button>
      </div>
      <p className="text-[0.7rem] text-muted-foreground">Calculating replaces the totals below. It never adds, removes or changes season winners.</p>
      {totals.isLoading ? <div className="flex items-center gap-2 py-3 text-xs text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading title totals…</div> : titleTeams.length ? <div className="divide-y divide-border">
        {titleTeams.map((team) => <label key={team.id} className="grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-3 py-2 text-sm">
          <span className="min-w-0 break-words font-medium">{team.name}</span>
          <input
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            aria-label={`Titles for ${team.name}`}
            className={inputCls}
            value={drafts[team.id] ?? "0"}
            onChange={(event) => {
              setDrafts((current) => ({ ...current, [team.id]: event.target.value }));
              setTotalsDirty(true);
              setNotice("");
            }}
          />
        </label>)}
      </div> : <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">Pick a team above or add a season winner to set title totals.</p>}
      {titleTeams.length > 0 && <div className="flex justify-end">
        <Button type="button" size="sm" className="h-9 gap-1.5" disabled={totalsBusy || !totalsDirty} onClick={() => void persistTotals(drafts, "Title totals saved.")}>
          {totalsBusy && !calculating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Save title totals
        </Button>
      </div>}
    </section>

    <section className="space-y-3">
      <div>
        <h3 className="text-sm font-bold">Title history</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">Season winners stay separate from the all-time totals above.</p>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] gap-2">
        <input aria-label="Winner year or season" placeholder="2025/2026" maxLength={30} className={inputCls} value={season} onChange={e => setSeason(e.target.value)} />
        <select aria-label="Winning team" className={inputCls} value={teamId} onChange={e => setTeamId(e.target.value)}><option value="">Winning team</option>{teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        <Button type="button" size="icon" title="Save winner" aria-label="Save winner" disabled={busy || !season.trim() || !teamId} onClick={() => void save()}><Save className="h-4 w-4" /></Button>
      </div>
      <div className="divide-y divide-border">{history.data?.map(row => <div key={row.id} className="flex items-center gap-2 py-2 text-xs">
        <span className="w-20 shrink-0">{row.season}</span><span className="min-w-0 flex-1 break-words">{row.team?.name}</span>
        <Button type="button" variant="ghost" size="icon" title="Edit winner" aria-label={`Edit ${row.season} winner`} onClick={() => { setSeason(row.season); setTeamId(row.team_id); }}><Pencil className="h-3.5 w-3.5" /></Button>
        <Button type="button" variant="ghost" size="icon" title="Remove winner" aria-label={`Remove ${row.season} winner`} onClick={() => void remove(row.id)}><Trash2 className="h-3.5 w-3.5 text-destructive" /></Button>
      </div>)}</div>
    </section>
    {(error || history.isError || totals.isError) && <p role="alert" className="text-xs text-destructive">{error || (totals.isError ? "Unable to load title totals" : "Unable to load title history")}</p>}
    {notice && <p role="status" className="text-xs font-semibold text-primary">{notice}</p>}
  </div>;
}
