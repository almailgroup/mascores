import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Check, ChevronDown, ChevronUp, ExternalLink, Minus, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
const btnGhost = "inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-foreground disabled:opacity-30";
import { supabase } from "@/lib/db";
import type { Database } from "@/integrations/supabase/types";
import { Field, Modal, inputCls } from "./ui";
import { Empty, Face, PanelHead, Pill, SearchField, Segmented, Spinner, actionPrimary, card, useConfirm } from "./kit";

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
      {(q.data ?? []).length > 0 && (
        <div className="space-y-2">
          {(q.data ?? []).map((item) => (
            <div key={item.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-2 rounded-xl border border-border bg-background p-2.5">
              <span className="rounded-md bg-muted px-2 py-1 text-[0.6rem] font-bold uppercase tracking-wide">{item.source}</span>
              <div className="min-w-0"><div className="truncate text-sm font-semibold">{item.title || item.url}</div><div dir="ltr" className="truncate text-start text-xs text-muted-foreground">{item.url}</div></div>
              <a href={item.url} target="_blank" rel="noreferrer" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-accent" aria-label="Open media"><ExternalLink className="h-4 w-4" /></a>
              <button type="button" aria-label="Remove media" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-destructive/10 text-destructive" onClick={async () => { await supabase.from("media_items").delete().eq("id", item.id); qc.invalidateQueries({ queryKey: key }); }}><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
      )}
      <div className="rounded-xl border border-dashed border-border bg-muted/30 p-3">
        <div className="mb-2.5 text-xs font-bold">Add a link</div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <Field label="Platform"><select className={inputCls} value={source} onChange={(e) => setSource(e.target.value)}>{SOURCES.map((item) => <option key={item}>{item}</option>)}</select></Field>
          {ownerType === "match"
            ? <Field label="Type"><select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select>{kind === "Custom" && <input className={`${inputCls} mt-2`} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Custom label" />}</Field>
            : <Field label="Title"><input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Optional title" /></Field>}
          <div className="col-span-2 min-w-0 sm:col-span-1"><Field label="Link"><input dir="ltr" inputMode="url" autoCapitalize="none" autoCorrect="off" className={inputCls} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" /></Field></div>
          {ownerType === "match" && <div className="col-span-2 min-w-0 break-words text-xs text-muted-foreground sm:col-span-3">Saved as: <b className="text-foreground">{autoTitle()}</b></div>}
          <div className="col-span-2 sm:col-span-3"><button type="button" className={`${actionPrimary} h-11 w-full sm:w-auto`} disabled={!url.trim()} onClick={add}><Plus className="h-4 w-4" /> Add media</button></div>
        </div>
      </div>
    </div>
  );
}

type AwardPlayer = { id: string; name: string; photo_url: string | null; team_id: string | null };

export function CompetitionAwardsManager({ competitionId }: { competitionId: string }) {
  const qc = useQueryClient();
  const key = ["admin", "competition-awards", competitionId];
  const [type, setType] = useState<"player_of_round" | "player_of_season">("player_of_round");
  const [player, setPlayer] = useState<AwardPlayer | null>(null);
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState("");
  const [club, setClub] = useState("all");
  const [round, setRound] = useState(1);
  const [saving, setSaving] = useState(false);
  const [ask, confirmDialog] = useConfirm();
  // Awards always belong to the competition's current season; no manual season entry.
  const currentSeason = useQuery({ queryKey: ["admin", "competition-season", competitionId], queryFn: async () => (await supabase.from("competitions").select("season").eq("id", competitionId).maybeSingle()).data?.season ?? null });
  const awards = useQuery({ queryKey: key, queryFn: async () => (await supabase.from("competition_awards").select("*, player:players(id,name,photo_url)").eq("competition_id", competitionId).order("sort_order", { ascending: true, nullsFirst: false }).order("round_number", { ascending: true }).order("created_at", { ascending: true })).data ?? [] });
  const squad = useQuery({ queryKey: ["admin", "competition-players", competitionId], queryFn: async () => {
    const { data: links } = await supabase.from("competition_teams").select("team_id, team:teams(id,name,logo_url)").eq("competition_id", competitionId);
    const clubs = new Map<string, { id: string; name: string; logo_url: string | null }>();
    for (const link of links ?? []) { const team = link.team as { id: string; name: string; logo_url: string | null } | null; if (team) clubs.set(team.id, team); }
    const ids = [...clubs.keys()];
    const players = ids.length ? ((await supabase.from("players").select("id,name,photo_url,team_id").in("team_id", ids).order("name").limit(2000)).data ?? []) as AwardPlayer[] : [];
    return { clubs: [...clubs.values()].sort((a, b) => a.name.localeCompare(b.name)), players };
  } });
  const refresh = () => { void qc.invalidateQueries({ queryKey: key }); void qc.invalidateQueries({ queryKey: ["competition-awards", competitionId] }); };
  const moveAward = async (index: number, dir: number) => {
    const list = [...(awards.data ?? [])];
    const target = index + dir;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    qc.setQueryData(key, list);
    await Promise.all(list.map((item, i) => supabase.from("competition_awards").update({ sort_order: i + 1 } as never).eq("id", item.id)));
    refresh();
  };
  // Opening the form suggests the round after the newest one already given.
  const nextRound = Math.max(0, ...(awards.data ?? []).map((award) => award.round_number ?? 0)) + 1;
  const open = () => { setPlayer(null); setSearch(""); setClub("all"); setRound(nextRound); setPicking(true); };
  const add = async () => {
    if (!player || saving) return;
    setSaving(true);
    const byRound = type === "player_of_round";
    const { error } = await supabase.from("competition_awards").insert({ competition_id: competitionId, award_type: type, player_id: player.id, round_number: byRound ? round : null, season: currentSeason.data ?? null, sort_order: byRound ? round : 1000 } as never);
    setSaving(false);
    if (error) { toast.error("Could not save this award."); return; }
    toast.success(byRound ? `Player of round ${round} saved` : "Player of the season saved");
    setPicking(false); refresh();
  };
  const remove = async (id: string, name: string) => {
    if (!(await ask({ title: "Remove this award?", body: `${name} loses this award.`, action: "Remove", danger: true }))) return;
    await supabase.from("competition_awards").delete().eq("id", id);
    refresh();
  };
  const clubName = new Map((squad.data?.clubs ?? []).map((team) => [team.id, team]));
  const term = search.trim().toLowerCase();
  const shown = (squad.data?.players ?? []).filter((item) => (club === "all" || item.team_id === club) && (!term || item.name.toLowerCase().includes(term)));
  const chip = (active: boolean) => `inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition active:scale-95 ${active ? "bg-primary text-primary-foreground" : "border border-border bg-background"}`;

  return (
    <div className="mx-auto max-w-2xl">
      <PanelHead icon={Award} title="Awards" subtitle="Player of the round and player of the season."
        action={<button className={actionPrimary} onClick={open}><Plus className="h-4 w-4" /> Add award</button>} />
      <div className="space-y-2">
        {awards.data?.map((award, index) => {
          const name = award.player?.name ?? "No player selected";
          return (
            <div key={award.id} className={`${card} grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 !p-3`}>
              <Face src={award.player?.photo_url} name={name} className="h-12 w-12" />
              <div className="min-w-0">
                <div className="truncate text-sm font-bold">{name}</div>
                <div className="mt-0.5"><Pill tone={award.award_type === "player_of_round" ? "primary" : "warning"}>{award.award_type === "player_of_round" ? `Round ${award.round_number ?? "—"}` : "Player of the season"}</Pill></div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button className={btnGhost} aria-label="Move up" disabled={index === 0} onClick={() => void moveAward(index, -1)}><ChevronUp className="h-3.5 w-3.5" /></button>
                <button className={btnGhost} aria-label="Move down" disabled={index === (awards.data?.length ?? 0) - 1} onClick={() => void moveAward(index, 1)}><ChevronDown className="h-3.5 w-3.5" /></button>
                <button className="grid h-8 w-8 place-items-center rounded-md bg-destructive/10 text-destructive" aria-label={`Remove award for ${name}`} onClick={() => void remove(award.id, name)}><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          );
        })}
        {awards.data?.length === 0 && <Empty icon={Award} title="No awards yet" hint="Tap Add award, then tap a player." />}
      </div>

      <Modal open={picking} fullPage onClose={() => setPicking(false)} title="Add award">
        <div className="mx-auto max-w-xl space-y-4 pb-28">
          <Segmented value={type} onChange={setType} options={[{ key: "player_of_round", label: "Player of the round" }, { key: "player_of_season", label: "Player of the season" }]} />
          {type === "player_of_round" && (
            <div className={`${card} grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3`}>
              <div className="text-sm font-bold">Round</div>
              <div className="flex items-center gap-2">
                <button type="button" aria-label="Previous round" disabled={round <= 1} onClick={() => setRound(round - 1)} className="grid h-11 w-11 place-items-center rounded-full border border-border bg-background disabled:opacity-30"><Minus className="h-4 w-4" /></button>
                <span aria-live="polite" className="w-10 text-center text-xl font-black tabular-nums">{round}</span>
                <button type="button" aria-label="Next round" onClick={() => setRound(round + 1)} className="grid h-11 w-11 place-items-center rounded-full border border-border bg-background"><Plus className="h-4 w-4" /></button>
              </div>
            </div>
          )}
          <div>
            <div className="mb-2 px-1 text-sm font-bold">Tap the player</div>
            <SearchField value={search} onChange={setSearch} placeholder="Search a player name" />
            <div className="-mx-1 mb-2 flex gap-2 overflow-x-auto px-1 pb-1">
              <button type="button" aria-pressed={club === "all"} onClick={() => setClub("all")} className={chip(club === "all")}>All clubs</button>
              {(squad.data?.clubs ?? []).map((team) => (
                <button key={team.id} type="button" aria-pressed={club === team.id} onClick={() => setClub(team.id)} className={chip(club === team.id)}>
                  {team.logo_url && <img src={team.logo_url} alt="" className="h-5 w-5 object-contain" />}{team.name}
                </button>
              ))}
            </div>
            {squad.isLoading && <Spinner />}
            <div className="space-y-1.5">
              {shown.slice(0, 80).map((item) => {
                const picked = player?.id === item.id;
                return (
                  <button key={item.id} type="button" aria-pressed={picked} onClick={() => setPlayer(item)}
                    className={`grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border p-2.5 text-start transition active:scale-[0.99] ${picked ? "border-primary bg-primary/10" : "border-border bg-card"}`}>
                    <Face src={item.photo_url} name={item.name} className="h-11 w-11" />
                    <span className="min-w-0"><span className="block truncate text-sm font-bold">{item.name}</span><span className="block truncate text-xs text-muted-foreground">{clubName.get(item.team_id ?? "")?.name ?? ""}</span></span>
                    <span className={`grid h-7 w-7 place-items-center rounded-full ${picked ? "bg-primary text-primary-foreground" : "border border-border"}`}>{picked && <Check className="h-4 w-4" />}</span>
                  </button>
                );
              })}
            </div>
            {shown.length > 80 && <p className="mt-2 text-center text-xs text-muted-foreground">Showing the first 80 — search or pick a club to narrow it down.</p>}
            {!squad.isLoading && shown.length === 0 && <Empty icon={Award} title="No player found" hint="Try another name or club." />}
          </div>
        </div>
        <div className="fixed inset-x-0 bottom-0 z-[72] border-t border-border bg-card/95 px-4 pt-2 backdrop-blur-md" style={{ paddingBottom: "max(0.5rem, var(--sa-bottom))" }}>
          <button type="button" disabled={!player || saving} onClick={() => void add()} className="mx-auto flex h-13 w-full max-w-xl items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-lg transition active:scale-[0.98] disabled:opacity-50">
            {player ? `Give it to ${player.name}` : "Tap a player first"}
          </button>
        </div>
      </Modal>
      {confirmDialog}
    </div>
  );
}
