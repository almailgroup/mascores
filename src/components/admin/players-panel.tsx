import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase, type Player, type Team, type Competition } from "@/lib/db";
import { Modal } from "./ui";
import { toast } from "sonner";
import { Empty, PanelHead, SearchField, Segmented, Spinner, actionBtn, actionPrimary, card, useConfirm } from "./kit";
import { PlayerEditor } from "./player-editor";
import { releasePlayerToFreeAgent, deletePlayerForever } from "@/lib/player-moves";
import { PlayerAvatar } from "@/components/player-avatar";
import { FlagIcon } from "@/components/flag";
import { TeamCrest } from "@/components/team-crest";
import { ConfirmDelete } from "@/components/confirm-delete";
import { PlayerBatchImport } from "./player-batch-import";
import { useAdminAbility } from "@/lib/admin-ability";
import { requestReview } from "@/lib/review";
import { Plus, Sparkles, Shield, Trash2, UserMinus, Users, ChevronRight, X } from "lucide-react";

type Row = Player & { team: Pick<Team, "id" | "name"> | null };

/** Every player in the database — edit, release or delete permanently. */
export function PlayersPanel() {
  const qc = useQueryClient();
  const [term, setTerm] = useState("");
  const [scope, setScope] = useState<"all" | "free">("all");
  const [editing, setEditing] = useState<Partial<Player> | null>(null);
  const [picking, setPicking] = useState(false);
  const [pickView, setPickView] = useState<"club" | "competition" | "country">("club");
  const [pickSearch, setPickSearch] = useState("");
  const [ask, confirmDialog] = useConfirm();
  const [confirmPlayer, setConfirmPlayer] = useState<Row | null>(null);
  const [teamFilter, setTeamFilter] = useState<{ id: string; name: string } | null>(null);
  const [compFilter, setCompFilter] = useState<{ id: string; name: string } | null>(null);
  const [countryFilter, setCountryFilter] = useState<string | null>(null);
  const [position, setPosition] = useState<string>("");
  const [batchOpen, setBatchOpen] = useState(false);
  const { needsApproval, isOwner } = useAdminAbility();
  const [reviewNote, setReviewNote] = useState<string | null>(null);

  const tree = useQuery({
    queryKey: ["admin", "player-tree"],
    queryFn: async () => {
      const [comps, teams] = await Promise.all([
        supabase.from("competitions").select("id,name,country,country_code,slug").order("name"),
        supabase.from("teams").select("id,name,logo_url,country,country_code,competition_id").order("name"),
      ]);
      return {
        competitions: (comps.data ?? []) as unknown as Competition[],
        teams: (teams.data ?? []) as unknown as Team[],
      };
    },
  });

  const countries = useMemo(() => {
    const map = new Map<string, { name: string; code: string | null }>();
    for (const c of tree.data?.competitions ?? []) if (c.country) map.set(c.country, { name: c.country, code: c.country_code ?? null });
    for (const t of tree.data?.teams ?? []) if (t.country) map.set(t.country, map.get(t.country) ?? { name: t.country, code: t.country_code ?? null });
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [tree.data]);

  const teamIdsForFilter = useMemo(() => {
    const teams = tree.data?.teams ?? [];
    if (teamFilter) return [teamFilter.id];
    if (compFilter) return teams.filter((t) => t.competition_id === compFilter.id).map((t) => t.id);
    if (countryFilter) {
      const compIds = new Set((tree.data?.competitions ?? []).filter((c) => c.country === countryFilter).map((c) => c.id));
      return teams.filter((t) => t.country === countryFilter || (t.competition_id && compIds.has(t.competition_id))).map((t) => t.id);
    }
    return null;
  }, [tree.data, teamFilter, compFilter, countryFilter]);

  const q = useQuery({
    queryKey: ["admin", "all-players", term, scope, position, teamIdsForFilter?.join(",") ?? "none"],
    queryFn: async () => {
      let query = supabase.from("players").select("*, team:team_id(id,name)").eq("is_temporary", false).order("name").limit(300);
      if (term.trim().length > 1) query = query.ilike("name", `%${term.trim()}%`);
      if (scope === "free") query = query.is("team_id", null);
      if (position) query = query.eq("position", position);
      if (scope !== "free" && teamIdsForFilter) {
        if (teamIdsForFilter.length === 0) return [];
        query = query.in("team_id", teamIdsForFilter);
      }
      const { data } = await query;
      return (data ?? []) as unknown as Row[];
    },
  });
  const invalidate = () => qc.invalidateQueries({ queryKey: ["admin", "all-players"] });
  const clearFilters = () => { setTeamFilter(null); setCompFilter(null); setCountryFilter(null); };
  const release = async (player: Row) => {
    if (!(await ask({ title: `Release ${player.name}?`, body: `He leaves ${player.team?.name ?? "his club"} and becomes a free agent.`, action: "Release" }))) return;
    await releasePlayerToFreeAgent(player, player.team?.name ?? null);
    toast.success(`${player.name} is now a free agent`);
    invalidate();
  };

  const filterLabel = teamFilter?.name ?? compFilter?.name ?? countryFilter;
  const needle = pickSearch.trim().toLowerCase();
  const pickRows: { key: string; label: string; sub?: string; logo?: string | null; flag?: string | null; onPick: () => void }[] =
    pickView === "club"
      ? (tree.data?.teams ?? []).filter((t) => !needle || t.name.toLowerCase().includes(needle)).slice(0, 80).map((t) => ({ key: t.id, label: t.name, sub: t.country ?? "", logo: t.logo_url, onPick: () => { setTeamFilter({ id: t.id, name: t.name }); setCompFilter(null); setCountryFilter(null); setScope("all"); } }))
      : pickView === "competition"
        ? (tree.data?.competitions ?? []).filter((c) => !needle || c.name.toLowerCase().includes(needle)).map((c) => ({ key: c.id, label: c.name, sub: c.country ?? "", onPick: () => { setCompFilter({ id: c.id, name: c.name }); setTeamFilter(null); setCountryFilter(null); setScope("all"); } }))
        : countries.filter((c) => !needle || c.name.toLowerCase().includes(needle)).map((c) => ({ key: c.name, label: c.name, flag: c.code ?? c.name, onPick: () => { setCountryFilter(c.name); setTeamFilter(null); setCompFilter(null); setScope("all"); } }));

  return (
    <div className="mx-auto max-w-3xl">
      {reviewNote && <div className="mb-3 rounded-2xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm font-semibold text-warning">{reviewNote}</div>}
      {isOwner && <PlayerBatchImport open={batchOpen} onClose={() => setBatchOpen(false)} teamId={teamFilter?.id ?? null} onSaved={invalidate} />}
      <PanelHead icon={Users} title="Players" subtitle="Search anyone, then tap the player to edit."
        action={<>
          <button className={actionPrimary} onClick={() => setEditing(teamFilter ? { team_id: teamFilter.id } : {})}><Plus className="h-4 w-4" /> New player</button>
          {isOwner && <button className={actionBtn} onClick={() => setBatchOpen(true)}><Sparkles className="h-4 w-4" /> From photos</button>}
        </>} />

      <SearchField value={term} onChange={setTerm} placeholder="Search a player's name" />
      <Segmented className="!mb-3" value={scope} onChange={(value) => { setScope(value); if (value === "free") clearFilters(); }} options={[{ key: "all", label: "All players" }, { key: "free", label: "Free agents" }]} />
      <div className="-mx-1 mb-3 flex items-center gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        {scope === "all" && (
          filterLabel ? (
            <span className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-primary ps-3.5 pe-1 text-xs font-bold text-primary-foreground">
              <button type="button" onClick={() => setPicking(true)} className="max-w-40 truncate">{filterLabel}</button>
              <button type="button" aria-label="Clear club filter" onClick={clearFilters} className="grid h-7 w-7 place-items-center rounded-full hover:bg-primary-foreground/15"><X className="h-3.5 w-3.5" /></button>
            </span>
          ) : (
            <button type="button" onClick={() => setPicking(true)} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-xs font-bold"><Shield className="h-3.5 w-3.5 text-primary" /> Club or competition</button>
          )
        )}
        {(["", "Goalkeeper", "Defender", "Midfielder", "Forward"] as const).map((p) => (
          <button key={p || "any"} type="button" onClick={() => setPosition(p)} className={`h-9 shrink-0 rounded-full px-3.5 text-xs font-bold ${position === p ? "bg-foreground text-background" : "border border-border bg-card text-muted-foreground"}`}>{p ? `${p}s` : "Any position"}</button>
        ))}
      </div>

      {q.isLoading && <Spinner />}
      <div className="grid gap-2">
        {(q.data ?? []).map((p) => (
          <div key={p.id} className={`${card} flex items-center gap-2 !p-2.5`}>
            <button type="button" onClick={() => setEditing(p)} className="flex min-w-0 flex-1 items-center gap-3 text-start">
              <span className="shrink-0"><PlayerAvatar src={p.photo_url} name={p.name} /></span>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-bold leading-snug">{p.name}</span>
                <span className="mt-0.5 block break-words text-xs leading-snug text-muted-foreground">{[p.team?.name ?? "Free agent", p.position, p.shirt_number ? `#${p.shirt_number}` : null].filter(Boolean).join(" · ")}</span>
              </span>
            </button>
            {p.team_id && <button type="button" aria-label={`Release ${p.name} to free agents`} title="Release to free agents" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-muted-foreground hover:bg-accent" onClick={() => void release(p)}><UserMinus className="h-4 w-4" /></button>}
            <button type="button" aria-label={`Delete ${p.name}`} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-destructive hover:bg-destructive/10" onClick={() => setConfirmPlayer(p)}><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
      {q.data && q.data.length === 0 && <Empty icon={Users} title="No players found" hint="Try another name or clear the filters." />}
      {q.data && q.data.length >= 300 && <p className="mt-3 text-center text-xs text-muted-foreground">Showing the first 300 — search or pick a club to narrow the list.</p>}

      {picking && (
        <Modal open fullPage title="Show players from" onClose={() => setPicking(false)}>
          <div className="mx-auto max-w-2xl">
            <Segmented value={pickView} onChange={(value) => { setPickView(value); setPickSearch(""); }} options={[{ key: "club", label: "Club" }, { key: "competition", label: "Competition" }, { key: "country", label: "Country" }]} />
            <SearchField value={pickSearch} onChange={setPickSearch} placeholder={`Search a ${pickView}`} />
            <div className="space-y-1.5">
              {pickRows.map((row) => (
                <button key={row.key} type="button" onClick={() => { row.onPick(); setPicking(false); setPickSearch(""); }} className={`${card} flex w-full items-center gap-3 !p-2.5 text-start`}>
                  {pickView === "club" && <TeamCrest name={row.label} logo={row.logo ?? null} className="h-8 w-8 shrink-0" />}
                  {pickView === "country" && <FlagIcon value={row.flag ?? row.label} />}
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{row.label}</span>{row.sub && <span className="block truncate text-xs text-muted-foreground">{row.sub}</span>}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180" />
                </button>
              ))}
            </div>
            {pickRows.length === 0 && <Empty icon={Shield} title="Nothing found" />}
          </div>
        </Modal>
      )}
      {confirmDialog}

      {editing && <PlayerEditor player={editing} teamId={editing.team_id ?? null} onClose={() => { setEditing(null); invalidate(); }} />}
      <ConfirmDelete
        open={!!confirmPlayer}
        title={`Delete ${confirmPlayer?.name ?? ""}`}
        description="This permanently removes the player from the database, including squad entries and history. This cannot be undone."
        confirmWord="DELETE"
        actionLabel="Delete player"
        onCancel={() => setConfirmPlayer(null)}
        onConfirm={async () => {
          if (needsApproval) {
            await requestReview({ entity: "player", action: "delete", label: `Remove player ${confirmPlayer!.name}`, targetId: confirmPlayer!.id });
            setReviewNote(`${confirmPlayer!.name} was sent to the site owner for approval.`);
          } else {
            await deletePlayerForever(confirmPlayer!.id);
          }
          setConfirmPlayer(null);
          invalidate();
        }}
      />
    </div>
  );
}
