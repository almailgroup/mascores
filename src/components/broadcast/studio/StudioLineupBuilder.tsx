import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Plus, Shield, Trash2, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  FORMATION_COORDS,
  STUDIO_FORMATIONS,
  type BroadcastStudioState,
  type StudioFormation,
  type StudioLineupMode,
  type StudioPlayer,
} from "@/lib/broadcast-studio";
import { toast } from "sonner";

const fieldCls =
  "w-full rounded-xl border border-border bg-background px-3 py-2 text-base text-foreground outline-none focus:border-primary sm:rounded-lg sm:px-2 sm:py-1 sm:text-xs";

export function StudioLineupBuilder({
  state,
  update,
}: {
  state: BroadcastStudioState;
  update: (fn: (cur: BroadcastStudioState) => BroadcastStudioState) => void;
}) {
  const [side, setSide] = useState<"home" | "away">("home");
  const [importing, setImporting] = useState(false);
  const [selectedClubId, setSelectedClubId] = useState("");

  const clubsQ = useQuery({
    queryKey: ["studio-clubs-list"],
    queryFn: async () => {
      const { data } = await supabase
        .from("teams")
        .select("id,name,name_ar,short_name,logo_url")
        .order("name")
        .limit(200);
      return data ?? [];
    },
    staleTime: 5 * 60 * 1000,
  });

  const team = side === "home" ? state.home : state.away;

  const updateTeam = (fn: (t: BroadcastStudioState["home"]) => BroadcastStudioState["home"]) => {
    update((cur) => ({ ...cur, [side]: fn(cur[side]) }));
  };

  const importClubSquad = async () => {
    if (!selectedClubId) return;
    const club = clubsQ.data?.find((c) => c.id === selectedClubId);
    if (!club) return;
    setImporting(true);
    try {
      const [{ data: players }, { data: coaches }] = await Promise.all([
        supabase
          .from("players")
          .select("id,name,name_ar,shirt_number,position,photo_url")
          .eq("team_id", selectedClubId)
          .order("shirt_number", { ascending: true, nullsFirst: false })
          .limit(23),
        supabase
          .from("coaches")
          .select("name")
          .eq("team_id", selectedClubId)
          .limit(1),
      ]);

      const list = players ?? [];
      if (list.length === 0) {
        toast.error("No squad players found for this club.");
        return;
      }

      const coords = FORMATION_COORDS[team.formation];
      const mapped: StudioPlayer[] = list.map((p, idx) => ({
        id: `${side}-${p.id}`,
        name: p.name,
        nameAr: p.name_ar ?? p.name,
        number: p.shirt_number ?? idx + 1,
        position: p.position?.toUpperCase().slice(0, 3) || coords[idx]?.pos || "MF",
        ...(idx === 2 ? { captain: true } : {}),
        photoUrl: p.photo_url ?? null,
      }));

      const code = (club.short_name?.trim() || club.name.replace(/^al\s+/i, "").slice(0, 3)).toUpperCase().slice(0, 4);
      const headCoach = coaches?.[0];

      updateTeam((t) => ({
        ...t,
        name: club.name,
        nameAr: club.name_ar ?? club.name,
        code,
        logoUrl: club.logo_url ?? t.logoUrl,
        coach: headCoach?.name ?? t.coach,
        coachAr: headCoach?.name ?? t.coachAr,
        starters: mapped.slice(0, 11),
        bench: mapped.slice(11, 23),
      }));
      toast.success(`Imported ${mapped.length} players from ${club.name}`);
    } catch {
      toast.error("Could not import club roster.");
    } finally {
      setImporting(false);
    }
  };

  const modes: { id: StudioLineupMode; label: string }[] = [
    { id: "none", label: "Off Air (Outro)" },
    { id: "pitch-home", label: `Pitch · ${state.home.code}` },
    { id: "pitch-away", label: `Pitch · ${state.away.code}` },
    { id: "split", label: "Split XI Cards" },
    { id: "ticker", label: "Scrolling Ticker" },
  ];

  const updatePlayer = (listKey: "starters" | "bench", idx: number, patch: Partial<StudioPlayer>) => {
    updateTeam((t) => {
      const copy = [...t[listKey]];
      const cur = copy[idx];
      if (!cur) return t;
      copy[idx] = { ...cur, ...patch };
      return { ...t, [listKey]: copy };
    });
  };

  return (
    <div className="space-y-4">
      {/* On-Air Display Mode */}
      <div className="space-y-2 rounded-xl border border-border bg-card p-3">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
          <Users className="h-3.5 w-3.5 text-primary" /> Lineup On-Air Mode (With Intro / Outro)
        </div>
        <div className="flex flex-wrap gap-1.5">
          {modes.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => update((c) => ({ ...c, graphics: { ...c.graphics, lineupMode: m.id } }))}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                state.graphics.lineupMode === m.id
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-background hover:bg-accent"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Side Switcher + Formation + 1-Click Club Import */}
      <div className="space-y-3 rounded-xl border border-border bg-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-full border border-border bg-background p-0.5">
            {(["home", "away"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSide(s)}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  side === s ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                }`}
              >
                {s === "home" ? `Home · ${state.home.name}` : `Away · ${state.away.name}`}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={selectedClubId}
              onChange={(e) => setSelectedClubId(e.target.value)}
              className="max-w-[170px] rounded-lg border border-border bg-background px-2 py-1 text-xs"
              aria-label="Select club to import squad"
            >
              <option value="">Import MaScores club…</option>
              {clubsQ.data?.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={!selectedClubId || importing}
              onClick={() => void importClubSquad()}
              className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" /> {importing ? "Importing…" : "Import XI"}
            </button>
          </div>
        </div>

        {/* Formation & Coach */}
        <div className="grid gap-2 sm:grid-cols-3">
          <div>
            <div className="mb-1 text-[11px] font-semibold text-muted-foreground">Formation</div>
            <div className="flex flex-wrap gap-1">
              {STUDIO_FORMATIONS.map((f: StudioFormation) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => updateTeam((t) => ({ ...t, formation: f }))}
                  className={`rounded-md px-2 py-1 font-mono text-[11px] font-bold ${
                    team.formation === f ? "bg-primary text-primary-foreground" : "border border-border bg-background"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1 text-[11px] font-semibold text-muted-foreground">Head Coach (EN)</div>
            <input
              className={fieldCls}
              value={team.coach}
              onChange={(e) => updateTeam((t) => ({ ...t, coach: e.target.value }))}
              placeholder="Coach name"
            />
          </div>
          <div>
            <div className="mb-1 text-[11px] font-semibold text-muted-foreground">Head Coach (AR)</div>
            <input
              className={fieldCls}
              dir="rtl"
              value={team.coachAr}
              onChange={(e) => updateTeam((t) => ({ ...t, coachAr: e.target.value }))}
              placeholder="اسم المدرب"
            />
          </div>
        </div>

        {/* Starting XI Editor */}
        <div className="space-y-1.5 border-t border-border pt-3">
          <div className="text-xs font-bold">Starting XI ({team.starters.length}/11)</div>
          <div className="space-y-1.5">
            {team.starters.map((p, idx) => (
              <div key={p.id} className="grid grid-cols-[54px_1fr_1fr_64px_38px] items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={99}
                  className={`${fieldCls} text-center font-mono font-bold`}
                  value={p.number}
                  onChange={(e) => updatePlayer("starters", idx, { number: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })}
                  aria-label={`Starter ${idx + 1} number`}
                />
                <input
                  className={fieldCls}
                  placeholder="Name (EN)"
                  value={p.name}
                  onChange={(e) => updatePlayer("starters", idx, { name: e.target.value })}
                />
                <input
                  className={fieldCls}
                  dir="rtl"
                  placeholder="الاسم (AR)"
                  value={p.nameAr}
                  onChange={(e) => updatePlayer("starters", idx, { nameAr: e.target.value })}
                />
                <input
                  className={`${fieldCls} text-center font-mono uppercase`}
                  placeholder="POS"
                  maxLength={4}
                  value={p.position}
                  onChange={(e) => updatePlayer("starters", idx, { position: e.target.value.toUpperCase() })}
                />
                <button
                  type="button"
                  title="Captain"
                  onClick={() =>
                    updateTeam((t) => ({
                      ...t,
                      starters: t.starters.map((s, i) => ({ ...s, captain: i === idx ? !s.captain : false })),
                    }))
                  }
                  className={`inline-flex h-7 items-center justify-center rounded-md border text-[11px] font-black ${
                    p.captain ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-muted-foreground"
                  }`}
                >
                  C
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Substitutes Bench */}
        <div className="space-y-1.5 border-t border-border pt-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <Shield className="h-3.5 w-3.5 text-primary" /> Bench ({team.bench.length}/12)
            </div>
            {team.bench.length < 12 && (
              <button
                type="button"
                onClick={() =>
                  updateTeam((t) => ({
                    ...t,
                    bench: [
                      ...t.bench,
                      {
                        id: `${side}-b-${Date.now()}`,
                        name: `Substitute ${t.bench.length + 1}`,
                        nameAr: `بديل ${t.bench.length + 1}`,
                        number: 12 + t.bench.length,
                        position: "SUB",
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1 text-[11px] font-semibold hover:bg-accent"
              >
                <Plus className="h-3 w-3" /> Add Sub
              </button>
            )}
          </div>
          <div className="space-y-1.5">
            {team.bench.map((p, idx) => (
              <div key={p.id} className="grid grid-cols-[54px_1fr_1fr_60px_32px] items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={99}
                  className={`${fieldCls} text-center font-mono font-bold`}
                  value={p.number}
                  onChange={(e) => updatePlayer("bench", idx, { number: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })}
                />
                <input
                  className={fieldCls}
                  placeholder="Sub (EN)"
                  value={p.name}
                  onChange={(e) => updatePlayer("bench", idx, { name: e.target.value })}
                />
                <input
                  className={fieldCls}
                  dir="rtl"
                  placeholder="البديل (AR)"
                  value={p.nameAr}
                  onChange={(e) => updatePlayer("bench", idx, { nameAr: e.target.value })}
                />
                <input
                  className={`${fieldCls} text-center font-mono uppercase`}
                  maxLength={4}
                  value={p.position}
                  onChange={(e) => updatePlayer("bench", idx, { position: e.target.value.toUpperCase() })}
                />
                <button
                  type="button"
                  aria-label="Remove substitute"
                  onClick={() => updateTeam((t) => ({ ...t, bench: t.bench.filter((_, i) => i !== idx) }))}
                  className="inline-flex h-7 items-center justify-center rounded-md border border-border text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}