import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, ExternalLink, Plus, Trash2 } from "lucide-react";
const btnGhost = "inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-foreground disabled:opacity-30";
import { supabase } from "@/lib/db";
import type { Database } from "@/integrations/supabase/types";
import { Field, inputCls, btnPrimary, btnDanger } from "./ui";

type MediaItem = Database["public"]["Tables"]["media_items"]["Row"];
const SOURCES = ["youtube", "instagram", "facebook", "tiktok", "upload", "website"];
const KINDS = ["Full Match", "Highlights", "Live Stream", "Goals", "Extended Highlights", "Press Conference", "Interviews", "Behind the Scenes", "Fans", "Custom"];

export function MediaManager({ ownerType, ownerId }: { ownerType: string; ownerId: string }) {
  const qc = useQueryClient();
  const key = ["admin", "media", ownerType, ownerId];
  const [source, setSource] = useState("youtube");
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("Full Match");
  const matchInfo = useQuery({ queryKey: ["admin", "media-match", ownerId], enabled: ownerType === "match", queryFn: async () =>
    (await supabase.from("matches").select("home_score,away_score,home:teams!matches_home_team_id_fkey(name),away:teams!matches_away_team_id_fkey(name)").eq("id", ownerId).maybeSingle()).data as { home_score: number | null; away_score: number | null; home: { name: string } | null; away: { name: string } | null } | null });
  const autoTitle = () => {
    const m = matchInfo.data;
    const label = kind === "Custom" ? title.trim() : kind;
    if (!m) return label || null;
    const score = m.home_score != null && m.away_score != null ? `${m.home_score}-${m.away_score}` : "vs";
    return `${label} | ${m.home?.name ?? "TBD"} ${score} ${m.away?.name ?? "TBD"}`;
  };
  const [url, setUrl] = useState("");
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data } = await supabase.from("media_items").select("*").eq("owner_type", ownerType).eq("owner_id", ownerId).order("sort_order");
      return (data ?? []) as MediaItem[];
    },
  });

  const add = async () => {
    if (!url.trim()) return;
    await supabase.from("media_items").insert({ owner_type: ownerType, owner_id: ownerId, source, title: ownerType === "match" ? autoTitle() : title.trim() || null, url: url.trim(), sort_order: q.data?.length ?? 0 } as never);
    setTitle(""); setUrl("");
    qc.invalidateQueries({ queryKey: key });
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-2">
        {(q.data ?? []).map((item) => (
          <div key={item.id} className="flex items-center gap-3 rounded-lg border border-border bg-background p-3">
            <span className="rounded bg-muted px-2 py-1 text-[0.65rem] font-bold uppercase">{item.source}</span>
            <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{item.title || item.url}</div><div className="truncate text-xs text-muted-foreground">{item.url}</div></div>
            <a href={item.url} target="_blank" rel="noreferrer" className="text-muted-foreground" aria-label="Open media"><ExternalLink className="h-4 w-4" /></a>
            <button className={btnDanger} onClick={async () => { await supabase.from("media_items").delete().eq("id", item.id); qc.invalidateQueries({ queryKey: key }); }}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        ))}
      </div>
      <div className="grid gap-2 rounded-lg border border-border bg-background/50 p-3 sm:grid-cols-3">
        <Field label="Platform"><select className={inputCls} value={source} onChange={(e) => setSource(e.target.value)}>{SOURCES.map((item) => <option key={item}>{item}</option>)}</select></Field>
        {ownerType === "match"
          ? <Field label="Type"><select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select>{kind === "Custom" && <input className={`${inputCls} mt-2`} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Custom label" />}</Field>
          : <Field label="Title"><input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Optional title" /></Field>}
        <Field label="Link"><input className={inputCls} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" /></Field>
        {ownerType === "match" && <div className="text-xs text-muted-foreground sm:col-span-3">Saved as: <b>{autoTitle()}</b></div>}
        <div className="sm:col-span-3"><button className={btnPrimary} onClick={add}><Plus className="h-3.5 w-3.5" /> Add media</button></div>
      </div>
    </div>
  );
}

export function CompetitionAwardsManager({ competitionId }: { competitionId: string }) {
  const qc = useQueryClient();
  const key = ["admin", "competition-awards", competitionId];
  const [type, setType] = useState("player_of_round");
  const [playerId, setPlayerId] = useState("");
  const [round, setRound] = useState("");
  // Awards always belong to the competition's current season; no manual season entry.
  const currentSeason = useQuery({ queryKey: ["admin", "competition-season", competitionId], queryFn: async () => (await supabase.from("competitions").select("season").eq("id", competitionId).maybeSingle()).data?.season ?? null });
  const awards = useQuery({ queryKey: key, queryFn: async () => (await supabase.from("competition_awards").select("*, player:players(id,name,photo_url)").eq("competition_id", competitionId).order("sort_order", { ascending: true, nullsFirst: false }).order("round_number", { ascending: true }).order("created_at", { ascending: true })).data ?? [] });
  const players = useQuery({ queryKey: ["admin", "competition-players", competitionId], queryFn: async () => {
    const { data: links } = await supabase.from("competition_teams").select("team_id").eq("competition_id", competitionId);
    const ids = (links ?? []).map((item) => item.team_id);
    if (!ids.length) return [];
    return (await supabase.from("players").select("id,name,photo_url,team_id").in("team_id", ids).order("name")).data ?? [];
  } });
  const moveAward = async (index: number, dir: number) => {
    const list = [...(awards.data ?? [])];
    const target = index + dir;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    qc.setQueryData(key, list);
    await Promise.all(list.map((item, i) => supabase.from("competition_awards").update({ sort_order: i + 1 } as never).eq("id", item.id)));
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ["competition-awards", competitionId] });
  };
  return <div className="space-y-3"><div className="grid gap-2">{awards.data?.map((award, index) => <div key={award.id} className="flex items-center gap-3 rounded-lg border border-border bg-background p-3"><div className="min-w-0 flex-1"><div className="font-semibold">{award.player?.name ?? "No player selected"}</div><div className="text-xs text-muted-foreground">{award.award_type === "player_of_round" ? `Player of round ${award.round_number ?? "—"}` : "Player of the season"}{award.season ? ` · ${award.season}` : ""}</div></div><button className={btnGhost} aria-label="Move up" disabled={index === 0} onClick={() => moveAward(index, -1)}><ChevronUp className="h-3.5 w-3.5" /></button><button className={btnGhost} aria-label="Move down" disabled={index === (awards.data?.length ?? 0) - 1} onClick={() => moveAward(index, 1)}><ChevronDown className="h-3.5 w-3.5" /></button><button className={btnDanger} onClick={async () => { await supabase.from("competition_awards").delete().eq("id", award.id); qc.invalidateQueries({ queryKey: key }); }}><Trash2 className="h-3.5 w-3.5" /></button></div>)}</div><div className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-4"><Field label="Award"><select className={inputCls} value={type} onChange={(e) => setType(e.target.value)}><option value="player_of_round">Player of the round</option><option value="player_of_season">Player of the season</option></select></Field><Field label="Player"><select className={inputCls} value={playerId} onChange={(e) => setPlayerId(e.target.value)}><option value="">Choose player</option>{players.data?.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}</select></Field>{type === "player_of_round" && <Field label="Round"><input type="number" min={1} className={inputCls} value={round} onChange={(e) => setRound(e.target.value)} /></Field>}<div className="sm:col-span-4"><button className={btnPrimary} disabled={!playerId} onClick={async () => { await supabase.from("competition_awards").insert({ competition_id: competitionId, award_type: type, player_id: playerId, round_number: type === "player_of_round" && round ? Number(round) : null, season: currentSeason.data ?? null, sort_order: type === "player_of_round" && round ? Number(round) : 1000 } as never); setPlayerId(""); setRound(""); qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ["competition-awards", competitionId] }); }}><Plus className="h-3.5 w-3.5" /> Add award</button></div></div></div>;
}