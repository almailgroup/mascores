import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { PlayerAvatar } from "@/components/player-avatar";
import { useTx } from "@/lib/auto-translate";
import { Ban, Check, Globe2, Plus, Thermometer, Trash2, UserX } from "lucide-react";
import type { Player } from "@/lib/db";
import { absenceReasonKind, type AbsenceKind } from "@/lib/absence-reason";
import { TemporaryPlayerDialog, type TemporaryPlayerInfo } from "@/components/temporary-player-dialog";
import { Modal, btnPrimary, inputCls } from "@/components/admin/ui";

function AbsenceBadge({ kind, label }: { kind: AbsenceKind; label: string }) {
  const base = "absolute -bottom-0.5 -end-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full ring-2 ring-card shadow-xs";
  if (kind === "injury") {
    return (
      <span title={label} aria-label={label} className={`${base} bg-destructive text-destructive-foreground`}>
        <svg viewBox="0 0 12 12" className="h-2.5 w-2.5 fill-current" aria-hidden="true">
          <rect x="4.75" y="1.5" width="2.5" height="9" rx="0.6" />
          <rect x="1.5" y="4.75" width="9" height="2.5" rx="0.6" />
        </svg>
      </span>
    );
  }
  if (kind === "suspension") {
    return (
      <span title={label} aria-label={label} className={`${base} bg-card text-destructive border border-border`}>
        <span className="h-2.5 w-[7px] rounded-[1.5px] bg-destructive" aria-hidden="true" />
      </span>
    );
  }
  if (kind === "illness") {
    return (
      <span title={label} aria-label={label} className={`${base} bg-warning text-warning-foreground`}>
        <Thermometer className="h-2.5 w-2.5" strokeWidth={2.5} aria-hidden="true" />
      </span>
    );
  }
  if (kind === "international") {
    return (
      <span title={label} aria-label={label} className={`${base} bg-primary text-primary-foreground`}>
        <Globe2 className="h-2.5 w-2.5" strokeWidth={2.4} aria-hidden="true" />
      </span>
    );
  }
  if (kind === "personal") {
    return (
      <span title={label} aria-label={label} className={`${base} bg-secondary text-secondary-foreground border border-border`}>
        <UserX className="h-2.5 w-2.5" strokeWidth={2.3} aria-hidden="true" />
      </span>
    );
  }
  return (
    <span title={label} aria-label={label} className={`${base} bg-muted text-muted-foreground border border-border`}>
      <Ban className="h-2.5 w-2.5" strokeWidth={2.4} aria-hidden="true" />
    </span>
  );
}

export function MatchMissingPlayers({ matchId, teamId, players }: { matchId: string; teamId: string; players?: Player[] }) {
  const tx = useTx(); const qc = useQueryClient();
  const [adding, setAdding] = useState(false); const [playerId, setPlayerId] = useState("");
  const [search, setSearch] = useState("");
  const [reason, setReason] = useState("Injury"); const [custom, setCustom] = useState(""); const [error, setError] = useState("");
  const [tempPlayer, setTempPlayer] = useState<TemporaryPlayerInfo | null>(null);
  const key = ["match-missing-players", matchId, teamId];
  const refresh = () => { void qc.invalidateQueries({queryKey:key}); void qc.invalidateQueries({queryKey:["possible-lineups",matchId]}); };
  const q = useQuery({ queryKey: key, queryFn: async () => {
    const { data, error } = await supabase.from("match_missing_players").select("*, player:player_id(id,name,photo_url,is_temporary)").eq("match_id", matchId).eq("team_id", teamId);
    if (error) throw error; return data ?? [];
  }});
  if (!players && !q.data?.length) return null;
  return <><TemporaryPlayerDialog player={tempPlayer} onClose={() => setTempPlayer(null)} /><section className="mt-3 border-t border-border pt-3">
    <div className="mb-1 flex items-center justify-between"><h4 className="text-[0.68rem] font-bold uppercase tracking-widest text-muted-foreground">{tx("Missing players")}</h4>{players && <Button size="icon" variant="ghost" aria-label="Add missing player" onClick={() => setAdding(!adding)}><Plus className="h-4 w-4" /></Button>}</div>
    <div className="divide-y divide-border/60">
    {q.data?.map(row => {
      const isTemp = Boolean(row.player?.is_temporary);
      const reasonText = tx(row.reason === "Custom" ? row.custom_reason : row.reason) || tx("Unavailable");
      const kind = absenceReasonKind(row.reason, row.custom_reason);
      const inner = (
        <>
          <span className="relative shrink-0">
            <PlayerAvatar src={row.player?.photo_url} name={row.player?.name} temporary={isTemp} className="h-10 w-10" />
            <AbsenceBadge kind={kind} label={reasonText} />
          </span>
          <span className="min-w-0 flex-1 text-start">
            <span className="block truncate text-sm font-semibold leading-tight">{tx(row.player?.name)}</span>
            <span className="mt-0.5 block truncate text-xs text-muted-foreground">{reasonText}</span>
          </span>
        </>
      );
      return <div key={row.id} className="flex items-center gap-3 py-2.5">{isTemp ? <button type="button" onClick={() => setTempPlayer({ name: row.player?.name ?? "", photo_url: row.player?.photo_url ?? null })} className="flex min-w-0 flex-1 items-center gap-3">{inner}</button> : <Link to="/players/$id" params={{ id: row.player_id }} className="flex min-w-0 flex-1 items-center gap-3">{inner}</Link>}{players && <Button variant="ghost" size="icon" aria-label="Remove missing player" onClick={async () => { const {error} = await supabase.from("match_missing_players").delete().eq("id",row.id); if(error) setError(error.message); else refresh(); }}><Trash2 className="h-4 w-4 text-destructive" /></Button>}</div>;
    })}
    </div>
    {players && <Modal open={adding} onClose={() => { setAdding(false); setSearch(""); }} title={tx("Add missing player") || "Add missing player"}>
      <div className="max-h-[70vh] space-y-4 overflow-y-auto">
        <input aria-label="Search missing players" className={inputCls} placeholder={tx("Search players…")} value={search} onChange={(e) => setSearch(e.target.value)} />
        {["Goalkeeper", "Defender", "Midfielder", "Forward", "Unknown"].map((position) => {
          const query = search.trim().toLowerCase();
          const pool = players.filter((player) => player.team_id === teamId && (player.position ?? "Unknown") === position && !q.data?.some((row) => row.player_id === player.id) && (!query || player.name.toLowerCase().includes(query) || String(player.shirt_number ?? "") === query))
            .sort((a, b) => (a.shirt_number ?? 999) - (b.shirt_number ?? 999) || a.name.localeCompare(b.name));
          if (pool.length === 0) return null;
          return <section key={position}>
            <h4 className="mb-2 text-xs font-bold uppercase text-muted-foreground">{tx(position)}</h4>
            <div className="grid gap-2">{pool.map((player) => {
              const selected = playerId === player.id;
              return <button key={player.id} type="button" aria-pressed={selected} onClick={() => setPlayerId(player.id)} className={`flex items-center gap-3 rounded-lg border p-2 text-start ${selected ? "border-primary bg-primary/10" : "border-border bg-background"}`}>
                <PlayerAvatar src={player.photo_url} name={player.name} size="sm" />
                <span className="w-8 shrink-0 text-center text-sm font-bold">{player.shirt_number ?? "—"}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{tx(player.name)}</span><span className="block text-xs text-muted-foreground">{tx(player.position ?? "Unknown")}</span></span>
                {selected && <Check className="h-4 w-4 shrink-0 text-primary" />}
              </button>;
            })}</div>
          </section>;
        })}
        <select aria-label="Absence reason" className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)}>{["Injury","Suspension","Personal reason","Illness","International duty","Custom"].map((r) => <option key={r} value={r}>{tx(r)}</option>)}</select>
        {reason === "Custom" && <input aria-label="Custom reason" className={inputCls} value={custom} onChange={(e) => setCustom(e.target.value)} />}
        {error && <p className="text-xs text-destructive">{error}</p>}
        <button type="button" className={`${btnPrimary} w-full justify-center`} disabled={!playerId || (reason === "Custom" && !custom.trim())} onClick={async () => {
          const { error: saveError } = await supabase.from("match_missing_players").upsert({ match_id: matchId, team_id: teamId, player_id: playerId, reason, custom_reason: reason === "Custom" ? custom.trim() : null }, { onConflict: "match_id,player_id" });
          if (saveError) setError(saveError.message);
          else { setAdding(false); setPlayerId(""); setSearch(""); setCustom(""); setError(""); refresh(); }
        }}>{tx("Save changes")}</button>
      </div>
    </Modal>}
    {error && !adding && <p className="text-xs text-destructive">{error}</p>}
  </section></>;
}