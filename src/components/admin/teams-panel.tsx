import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase, POSITIONS, type Team, type Player, type Coach } from "@/lib/db";
import { Field, Modal, ImageInput, inputCls, btnPrimary, btnGhost, btnDanger } from "./ui";
import { uploadMedia } from "./upload";
import { CountrySelect } from "@/components/country-select";
import { COUNTRIES } from "@/lib/countries";
import { DateWheel } from "@/components/date-wheel";
import { TransfersEditor } from "./transfers-editor";
import { PlayerEditor } from "./player-editor";
import { PlayerAvatar } from "@/components/player-avatar";
import { releasePlayerToFreeAgent, transferPlayerToClub } from "@/lib/player-moves";
import { TeamCrest } from "@/components/team-crest";
import { StaffManager } from "./staff-manager";
import { ConfirmDelete } from "@/components/confirm-delete";
import { VenueSelect } from "./venue-select";
import { ArabicNameField } from "./arabic-name-field";
import { SocialLinksField } from "./social-links-field";
import { MediaUrls } from "./media-urls";
import { NationalSquadModal } from "./national-squad-modal";
import { useAdminAbility } from "@/lib/admin-ability";
import { requestReview } from "@/lib/review";
import { SeasonSquadModal } from "./season-squad-modal";
import { PlayerBatchImport } from "./player-batch-import";
import { AiPhotoRequest } from "./ai-photo-request";
import { SocialLinkBatch } from "./social-link-batch";
import { Button } from "@/components/ui/button";
import { Plus, Pencil, Trash2, Users, UserCog, UserMinus, ImagePlus, Library, Flag, Sparkles } from "lucide-react";

type TeamForm = Partial<Team>;
type PlayerForm = Partial<Player>;
type CoachForm = Partial<Coach>;

export function TeamsPanel({ competitionId, season = null, competition = null, lockKind }: { competitionId: string | null; season?: string | null; lockKind?: "clubs" | "national"; competition?: Pick<Team, "country" | "country_code"> & { scope?: string | null; is_national?: boolean | null; season?: string | null } | null }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<TeamForm>({});
  const [squadOf, setSquadOf] = useState<Team | null>(null);
  const [staffOf, setStaffOf] = useState<Team | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryTeamId, setLibraryTeamId] = useState("");
  const [libraryAll, setLibraryAll] = useState(false);
  const [kind, setKind] = useState<"all" | "clubs" | "national">(lockKind ?? "all");
  const activeKind = lockKind ?? kind;
  const [search, setSearch] = useState("");
  const [deleteTeam, setDeleteTeam] = useState<Team | null>(null);
  const [unlinkTeam, setUnlinkTeam] = useState<Team | null>(null);
  const [librarySearch, setLibrarySearch] = useState("");
  const [libraryCountry, setLibraryCountry] = useState("");
  const { needsApproval, competitionIds, isOwner } = useAdminAbility();
  const [reviewNote, setReviewNote] = useState<string | null>(null);
  /** A past season keeps its own frozen squad instead of the club's live squad. */
  const pastSeason = !!(season && competition?.season && season !== competition.season) ? season : null;
  /** When the owner tied this person to certain competitions, only those clubs can be opened. */
  const restricted = competitionIds.length > 0;
  const allowedTeams = useQuery({
    enabled: restricted,
    queryKey: ["admin", "allowed-teams", competitionIds.join(",")],
    queryFn: async () => {
      const { data } = await supabase.from("competition_teams").select("team_id").in("competition_id", competitionIds);
      return new Set((data ?? []).map((row) => row.team_id));
    },
  });

  /** Inside a competition only teams that belong to it make sense: same country, same kind. */
  const eligible = (team: Team) => {
    if (!competition) return true;
    if (competition.is_national != null && !!team.is_national !== !!competition.is_national) return false;
    const scope = competition.scope ?? "national";
    if (scope !== "national") return true;
    if (!competition.country && !competition.country_code) return true;
    return competition.country_code ? team.country_code === competition.country_code : team.country === competition.country;
  };



  const q = useQuery({
    queryKey: ["admin", "teams", competitionId, season],
    queryFn: async () => {
      if (!competitionId) return ((await supabase.from("teams").select("*").order("name")).data ?? []) as Team[];
      let linkQuery = supabase.from("competition_teams").select("team_id").eq("competition_id", competitionId);
      if (season) linkQuery = linkQuery.eq("season", season);
      const { data: links } = await linkQuery;
      const ids = (links ?? []).map((link) => link.team_id);
      const { data } = ids.length ? await supabase.from("teams").select("*").in("id", ids).order("name") : { data: [] };
      return (data ?? []) as Team[];
    },
  });
  const libraryQ = useQuery({ queryKey: ["admin", "team-library"], queryFn: async () => (await supabase.from("teams").select("*").order("name")).data as Team[] ?? [] });
  const titlesQ = useQuery({
    queryKey: ["admin", "comp-titles", competitionId],
    queryFn: async () => {
      if (!competitionId) return {} as Record<string, number>;
      const { data } = await supabase.from("competition_teams").select("team_id,titles").eq("competition_id", competitionId);
      return Object.fromEntries((data ?? []).map((r) => [r.team_id, r.titles ?? 0])) as Record<string, number>;
    },
  });

  const setTitles = async (teamId: string, titles: number) => {
    if (!competitionId) return;
    await supabase.from("competition_teams").update({ titles }).eq("competition_id", competitionId).eq("team_id", teamId);
    qc.invalidateQueries({ queryKey: ["admin", "comp-titles", competitionId] });
  };

  const save = async () => {
    if (!form.name) return;
    // A national team *is* its country, so derive the country from the name instead of asking for it.
    const base = { ...form };
    if (base.is_national) {
      const match = COUNTRIES.find((c) => c.name.toLowerCase() === (base.name ?? "").trim().toLowerCase());
      base.country = match?.name ?? null;
      base.country_code = match?.code ?? base.country_code ?? null;
    }
    const payload = competitionId ? { ...base, competition_id: competitionId } : { ...base };
    // Editing a club is fine; adding a brand new one waits for the owner.
    if (!form.id && needsApproval) {
      await requestReview({ entity: "team", action: "create", label: `Add team ${form.name}`, payload: payload as Record<string, unknown> });
      setOpen(false); setForm({});
      setReviewNote(`${form.name} was sent to the site owner for approval.`);
      return;
    }
    if (form.id) await supabase.from("teams").update(payload).eq("id", form.id);
    else {
      const { data } = await supabase.from("teams").insert(payload as never).select("id").single();
      if (data && competitionId) await supabase.from("competition_teams").insert({ competition_id: competitionId, team_id: data.id, season } as never);
    }
    setOpen(false); setForm({});
    qc.invalidateQueries({ queryKey: ["admin", "teams", competitionId] });
    qc.invalidateQueries({ queryKey: ["admin", "team-library"] });
  };

  /** Inside a competition the bin only unlinks the team; the club stays in the library. */
  const removeFromCompetition = async (id: string) => {
    if (!competitionId) return;
    let link = supabase.from("competition_teams").delete().eq("competition_id", competitionId).eq("team_id", id);
    if (season) link = link.eq("season", season);
    await link;
    let standings = supabase.from("standings_rows").delete().eq("competition_id", competitionId).eq("team_id", id);
    if (season) standings = standings.eq("season", season);
    await standings;
    qc.invalidateQueries({ queryKey: ["admin", "teams", competitionId] });
    qc.invalidateQueries({ queryKey: ["admin", "standings", competitionId] });
  };

  /** Only available in the global Teams library: wipes the club from the database. */
  const deleteForever = async (id: string) => {
    if (needsApproval) {
      await requestReview({ entity: "team", action: "delete", label: `Remove team ${deleteTeam?.name ?? ""}`, targetId: id });
      setDeleteTeam(null);
      setReviewNote("That removal was sent to the site owner for approval.");
      return;
    }
    await supabase.from("teams").delete().eq("id", id);
    setDeleteTeam(null);
    qc.invalidateQueries({ queryKey: ["admin", "teams", competitionId] });
    qc.invalidateQueries({ queryKey: ["admin", "team-library"] });
  };


  return (
    <div>
      {reviewNote && <div className="mb-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm font-semibold text-amber-700 dark:text-amber-300">{reviewNote}</div>}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold">Teams</h3>
        <div className="flex flex-wrap gap-2">{competitionId && <button className={btnGhost} onClick={() => setLibraryOpen(true)}><Library className="h-3.5 w-3.5" /> Add existing</button>}{(competitionId || !restricted) && <button className={btnPrimary} onClick={() => { setForm(competition ? { country: competition.country ?? null, country_code: competition.country_code ?? null, is_national: !!competition.is_national } : lockKind ? { is_national: lockKind === "national" } : {}); setOpen(true); }}><Plus className="h-3.5 w-3.5" /> New team</button>}</div>
      </div>
      {restricted && !competitionId && <p className="mb-3 rounded-xl border border-border bg-card p-3 text-xs text-muted-foreground">You only see clubs that play in the competitions the site owner chose for you.</p>}
      <div className="grid min-w-0 grid-cols-1 gap-2">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          {!competitionId && (
            <>
            {!lockKind && <div className="flex gap-1 rounded-full border border-border bg-card p-1 text-xs">
              {(["all", "clubs", "national"] as const).map((k) => (
                <button key={k} type="button" onClick={() => setKind(k)}
                  className={`rounded-full px-3 py-1 font-semibold capitalize ${kind === k ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
                  {k === "national" ? "National teams" : k}
                </button>
              ))}
            </div>}
            </>
          )}
          <input className={`${inputCls} max-w-48`} placeholder="Search teams" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {(q.data ?? [])
          .filter((t) => (competitionId || !restricted ? true : allowedTeams.data?.has(t.id) ?? false))
          .filter((t) => (competitionId ? true : activeKind === "all" || (activeKind === "national" ? t.is_national : !t.is_national)))
          .filter((t) => (!search.trim() ? true : t.name.toLowerCase().includes(search.trim().toLowerCase())))
          .slice(0, competitionId ? 500 : 120)
          .map((t) => (
          <div key={t.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3 sm:gap-3">
            <TeamCrest name={t.name} logo={t.logo_url} />
            <button type="button" onClick={() => { setForm(t); setOpen(true); }} className="min-w-0 flex-1 basis-40 text-start">
              <div className="truncate font-semibold text-sm">{t.name}</div>
              <div className="truncate text-xs text-muted-foreground">{[t.is_national ? "National team" : null, t.is_temporary ? "Temporary club" : null, t.is_national ? null : t.country, t.venue_name, `${t.trophies ?? 0} trophies`].filter(Boolean).join(" · ")}</div>
            </button>
            {competitionId && <label className="flex shrink-0 items-center gap-1 text-[0.65rem] font-semibold uppercase text-muted-foreground">
              Titles
              <input type="number" min={0} className="w-16 rounded-lg border border-border bg-background px-2 py-1.5 text-base sm:text-sm"
                value={titlesQ.data?.[t.id] ?? 0}
                onChange={(e) => setTitles(t.id, Math.max(0, Number(e.target.value) || 0))} />
            </label>}
            <button className={btnGhost} onClick={() => setSquadOf(t)}>{t.is_national ? <Flag className="h-3.5 w-3.5" /> : <Users className="h-3.5 w-3.5" />} {t.is_national ? "Call-ups" : "Squad"}</button>
            <button className={btnGhost} onClick={() => setStaffOf(t)}><UserCog className="h-3.5 w-3.5" /> Coaches &amp; staff</button>
            <button className={btnGhost} onClick={() => { setForm(t); setOpen(true); }}><Pencil className="h-3.5 w-3.5" /></button>
            {competitionId
              ? <button className={btnDanger} title="Remove from this competition" onClick={() => setUnlinkTeam(t)}><UserMinus className="h-3.5 w-3.5" /></button>
              : <button className={btnDanger} title="Delete permanently" onClick={() => setDeleteTeam(t)}><Trash2 className="h-3.5 w-3.5" /></button>}
          </div>
        ))}
        {q.data && q.data.length === 0 && <div className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">No teams yet.</div>}
      </div>

      <ConfirmDelete
        open={!!deleteTeam}
        title={`Delete ${deleteTeam?.name ?? "team"} permanently`}
        description="This removes the club from the database everywhere, including its squad links, matches and standings rows. To only take it out of one competition, open that competition's Teams tab instead."
        confirmWord="DELETE"
        actionLabel="Delete team"
        onCancel={() => setDeleteTeam(null)}
        onConfirm={() => deleteForever(deleteTeam!.id)}
      />



      <Modal open={open} onClose={() => setOpen(false)} title={form.id ? "Edit team" : "New team"} onSave={save} wide>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name"><input className={inputCls} value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <ArabicNameField englishName={form.name} />
          <Field label="Short name"><input className={inputCls} value={form.short_name ?? ""} onChange={(e) => setForm({ ...form, short_name: e.target.value })} /></Field>
          {!form.is_national && (
            <Field label="Country">
              <CountrySelect value={form.country} onChange={(name, c) => setForm({ ...form, country: name, country_code: c?.code ?? null })} />
            </Field>
          )}
          <Field label="Home venue">
            <VenueSelect venue={form.venue_name} city={form.venue_city} onChange={(v, city) => setForm({ ...form, venue_name: v, venue_city: city })} />
          </Field>
          <Field label="Founded on"><input type="date" className={inputCls} value={form.founded_on ?? ""} onChange={(e) => setForm({ ...form, founded_on: e.target.value || null })} /></Field>
          <Field label="Total trophies"><input type="number" min={0} className={inputCls} value={form.trophies ?? 0} onChange={(e) => setForm({ ...form, trophies: Math.max(0, Number(e.target.value) || 0) })} /></Field>
          <Field label="Contact phone"><input className={inputCls} inputMode="tel" value={form.contact_phone ?? ""} onChange={(e) => setForm({ ...form, contact_phone: e.target.value || null })} /></Field>
          <Field label="Contact email"><input className={inputCls} inputMode="email" value={form.contact_email ?? ""} onChange={(e) => setForm({ ...form, contact_email: e.target.value || null })} /></Field>
          <Field label="Website"><input className={inputCls} value={form.contact_website ?? ""} onChange={(e) => setForm({ ...form, contact_website: e.target.value || null })} /></Field>
          <Field label="Club colour (used across the club pages)">
            <div className="flex items-center gap-2">
              <input type="color" className="h-10 w-14 rounded-lg border border-border bg-background" value={form.accent_color ?? "#1d4ed8"} onChange={(e) => setForm({ ...form, accent_color: e.target.value })} />
              <input className={inputCls} placeholder="#1d4ed8" value={form.accent_color ?? ""} onChange={(e) => setForm({ ...form, accent_color: e.target.value || null })} />
            </div>
          </Field>
           <Field label="Chairman"><input className={inputCls} value={form.chairman ?? ""} onChange={(e) => setForm({ ...form, chairman: e.target.value || null })} /></Field>
          {form.id && form.chairman && (
            <div className="sm:col-span-2">
              <Field label="Chairman photo (shown as the club president on the club page)">
                <PresidentPhotoField teamId={form.id} chairman={form.chairman} />
              </Field>
            </div>
          )}
          <Field label="Displayed followers (leave blank for real count)"><input type="number" min={0} className={inputCls} value={form.followers_override ?? ""} onChange={(e) => setForm({ ...form, followers_override: e.target.value === "" ? null : Math.max(0, Math.floor(Number(e.target.value) || 0)) })} /></Field>
          {form.id && (
            <div className="sm:col-span-2">
              <YouthLinks
                team={form as Team}
                library={libraryQ.data ?? []}
                onUseParentLogo={(url) => setForm({ ...form, logo_url: url })}
              />
            </div>
          )}


          <div className="sm:col-span-2">{form.is_national && !isOwner
            ? <p className="rounded-xl border border-border bg-background/50 p-3 text-xs text-muted-foreground">Only the main admin can change a national team&apos;s flag.</p>
            : <Field label="Team logo">
            <ImageInput value={form.logo_url ?? null} onChange={(v) => setForm({ ...form, logo_url: v })} onFile={async (f) => { const url = await uploadMedia("team-logos", f); if (url) setForm({ ...form, logo_url: url }); }} />
          </Field>}</div>
          <div className="sm:col-span-2"><Field label="Media gallery">
            <MediaUrls urls={form.media_urls ?? []} onChange={(v) => setForm({ ...form, media_urls: v })} bucket="team-logos" />
          </Field></div>
          <div className="sm:col-span-2"><Field label="Social media">
            <SocialLinksField value={form.social_links} onChange={(v) => setForm({ ...form, social_links: v })} />
          </Field></div>
        </div>
        <label className="mt-3 flex items-start gap-2 rounded-xl border border-border bg-background/50 p-3 text-xs">
          <input type="checkbox" className="mt-0.5 h-4 w-4" checked={!!form.is_temporary} onChange={(e) => setForm({ ...form, is_temporary: e.target.checked })} />
          <span><strong className="block">Temporary club</strong>A placeholder only: no club information is kept and visitors cannot open its page.</span>
        </label>
        <label className="mt-2 flex items-start gap-2 rounded-xl border border-border bg-background/50 p-3 text-xs">
          <input type="checkbox" className="mt-0.5 h-4 w-4" checked={!!form.is_national} disabled={!!form.id && !isOwner} onChange={(e) => setForm({ ...form, is_national: e.target.checked })} />
          <span><strong className="block">National team</strong>Players are called up instead of transferred, so their club never changes.</span>
        </label>
        <p className="mt-3 text-[0.65rem] text-muted-foreground">Groups are managed from the Standings tab. Coaches and staff are added from the Coaches &amp; staff button.</p>
        <div className="mt-5 flex justify-end gap-2">
          <button className={btnGhost} onClick={() => setOpen(false)}>Cancel</button>
          <button className={btnPrimary} onClick={save}>{!form.id && needsApproval ? "Send for review" : "Save"}</button>
        </div>
      </Modal>

      <Modal open={libraryOpen} onClose={() => setLibraryOpen(false)} title="Add an existing team">
        {(() => {
          const pool = (libraryQ.data ?? [])
            .filter((team) => !(q.data ?? []).some((current) => current.id === team.id))
            .filter((team) => libraryAll || eligible(team));
          const countries = [...new Set(pool.map((team) => team.country).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b));
          const needle = librarySearch.trim().toLowerCase();
          const results = pool
            .filter((team) => (!libraryCountry ? true : team.country === libraryCountry))
            .filter((team) => (!needle ? true : `${team.name} ${team.short_name ?? ""} ${team.country ?? ""}`.toLowerCase().includes(needle)))
            .slice(0, 120);
          return (
            <>
              <div className="flex flex-wrap gap-2">
                <input className={`${inputCls} min-w-40 flex-1`} placeholder="Search teams…" value={librarySearch} onChange={(e) => setLibrarySearch(e.target.value)} />
                <select className={`${inputCls} max-w-44`} value={libraryCountry} onChange={(e) => setLibraryCountry(e.target.value)}>
                  <option value="">All countries</option>
                  {countries.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              {competition && (
                <label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" className="h-4 w-4" checked={libraryAll} onChange={(e) => setLibraryAll(e.target.checked)} />
                  Show every team in the world (off shows only {competition.is_national ? "national teams" : "teams"} from {competition.country ?? "this competition's country"})
                </label>
              )}
              <div className="mt-3 max-h-72 space-y-1 overflow-y-auto rounded-xl border border-border p-1">
                {results.map((team) => (
                  <button key={team.id} type="button" onClick={() => setLibraryTeamId(team.id)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm ${libraryTeamId === team.id ? "bg-primary/10 font-semibold text-primary" : "hover:bg-accent"}`}>
                    <TeamCrest name={team.name} logo={team.logo_url} className="h-7 w-7 shrink-0" />
                    <span className="min-w-0 flex-1"><span className="block truncate">{team.name}</span>{team.country && <span className="block truncate text-xs text-muted-foreground">{team.country}</span>}</span>
                  </button>
                ))}
                {results.length === 0 && <p className="p-3 text-xs text-muted-foreground">No matching team.</p>}
              </div>
            </>
          );
        })()}
        <div className="mt-4 flex justify-end gap-2"><button className={btnGhost} onClick={() => setLibraryOpen(false)}>Cancel</button><button className={btnPrimary} disabled={!libraryTeamId} onClick={async () => { await supabase.from("competition_teams").insert({ competition_id: competitionId, team_id: libraryTeamId, season } as never); setLibraryTeamId(""); setLibrarySearch(""); setLibraryCountry(""); setLibraryOpen(false); qc.invalidateQueries({ queryKey: ["admin", "teams", competitionId] }); qc.invalidateQueries({ queryKey: ["admin", "standings", competitionId] }); }}>Add to competition</button></div>
      </Modal>

      <Modal open={!!unlinkTeam} onClose={() => setUnlinkTeam(null)} title="Remove from this competition">
        <p className="text-sm text-muted-foreground">
          Take <strong className="text-foreground">{unlinkTeam?.name}</strong> out of this competition{season ? ` for ${season}` : ""}? Its table row goes too. The club itself and its matches stay saved.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button className={btnGhost} onClick={() => setUnlinkTeam(null)}>Keep it</button>
          <button className={btnDanger} onClick={async () => { const t = unlinkTeam!; setUnlinkTeam(null); await removeFromCompetition(t.id); }}>Remove team</button>
        </div>
      </Modal>


      {squadOf && (pastSeason
        ? <SeasonSquadModal team={squadOf} season={pastSeason} onClose={() => setSquadOf(null)} />
        : squadOf.is_national
          ? <NationalSquadModal team={squadOf} onClose={() => setSquadOf(null)} />
          : <SquadModal team={squadOf} onClose={() => setSquadOf(null)} />)}
      {staffOf && <CoachesModal team={staffOf} onClose={() => setStaffOf(null)} />}
    </div>
  );
}

function SquadModal({ team, onClose }: { team: Team; onClose: () => void }) {
  const qc = useQueryClient();
  const { isOwner } = useAdminAbility();
  const [editing, setEditing] = useState<Partial<Player> | null>(null);
  const [addExisting, setAddExisting] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [photoAiOpen, setPhotoAiOpen] = useState(false);
  const [socialAiOpen, setSocialAiOpen] = useState(false);
  const [pick, setPick] = useState("");
  const [poolSearch, setPoolSearch] = useState("");

  const key = ["admin", "players", team.id];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data } = await supabase.from("players").select("*").eq("team_id", team.id).order("shirt_number", { nullsFirst: false });
      return (data ?? []) as Player[];
    },
  });
  const pool = useQuery({
    enabled: addExisting,
    queryKey: ["admin", "player-pool", team.id],
    queryFn: async () => {
      const { data } = await supabase.from("players").select("*, team:team_id(id,name)").eq("is_temporary", false).neq("team_id", team.id).order("name").limit(500);
      const free = await supabase.from("players").select("*, team:team_id(id,name)").eq("is_temporary", false).is("team_id", null).order("name");
      const rows = [...(free.data ?? []), ...(data ?? [])] as unknown as (Player & { team: { id: string; name: string } | null })[];
      return rows.filter((row, index, all) => all.findIndex((r) => r.id === row.id) === index);
    },
  });
  const invalidate = () => { qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ["admin", "player-pool", team.id] }); qc.invalidateQueries({ queryKey: ["admin", "all-players"] }); };

  return (
    <Modal open onClose={onClose} title={`${team.name} — squad`} wide>
      <div className="mb-4 flex flex-wrap gap-2">
        <button className={btnPrimary} onClick={() => setEditing({ team_id: team.id })}><Plus className="h-3.5 w-3.5" /> Add player</button>
        <button className={btnGhost} onClick={() => setAddExisting(true)}><Library className="h-3.5 w-3.5" /> Add existing player</button>
        {isOwner && <button className={btnGhost} onClick={() => setBatchOpen(true)}><Sparkles className="h-3.5 w-3.5" /> Add many with Almail AI</button>}
        {isOwner && <button className={btnGhost} onClick={() => setPhotoAiOpen(true)}><ImagePlus className="h-3.5 w-3.5" /> AI photo request</button>}
        {isOwner && <Button variant="outline" size="sm" onClick={() => setSocialAiOpen(true)}><Sparkles className="h-3.5 w-3.5" /> Social links with AI</Button>}
      </div>

      {addExisting && (
        <div className="mb-4 rounded-2xl border border-border bg-background/50 p-3">
          <Field label="Search free agents and players at other clubs">
            <input autoFocus className={inputCls} placeholder="Type a player name" value={poolSearch} onChange={(e) => { setPoolSearch(e.target.value); setPick(""); }} />
          </Field>
          <div className="mt-2 max-h-64 space-y-1 overflow-y-auto">
            {(pool.data ?? [])
              .filter((p) => p.name.toLowerCase().includes(poolSearch.trim().toLowerCase()))
              .slice(0, 60)
              .map((p) => (
                <button key={p.id} type="button" onClick={() => setPick(p.id)}
                  className={`flex w-full items-center gap-2 rounded-lg border p-2 text-start ${pick === p.id ? "border-primary bg-primary/10" : "border-border bg-background hover:bg-accent"}`}>
                  <PlayerAvatar src={p.photo_url} name={p.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{p.name}</span>
                    <span className="block truncate text-[0.65rem] text-muted-foreground">{[p.team ? p.team.name : "Free agent", p.position, p.nationality].filter(Boolean).join(" · ")}</span>
                  </span>
                </button>
              ))}
            {(pool.data ?? []).filter((p) => p.name.toLowerCase().includes(poolSearch.trim().toLowerCase())).length === 0 && (
              <div className="rounded-lg border border-dashed border-border p-3 text-center text-xs text-muted-foreground">{pool.isLoading ? "Loading players…" : "No player matches that name"}</div>
            )}
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button className={btnGhost} onClick={() => { setAddExisting(false); setPick(""); setPoolSearch(""); }}>Cancel</button>
            <button className={btnPrimary} disabled={!pick} onClick={async () => {
              const player = (pool.data ?? []).find((p) => p.id === pick);
              if (!player) return;
              await transferPlayerToClub({ id: player.id }, player.team?.name ?? null, team.id, team.name);
              setPick(""); setPoolSearch(""); setAddExisting(false); invalidate();
            }}>Sign player</button>
          </div>
        </div>
      )}

      <div className="grid gap-5">
        {POSITIONS.map((position) => {
          const players = (q.data ?? []).filter((player) => (player.position ?? "Unknown") === position);
          if (position === "Unknown" && players.length === 0) return null;
          return (
            <section key={position}>
              <h4 className="mb-2 text-xs font-bold uppercase text-muted-foreground">{position}</h4>
              <div className="grid min-w-0 grid-cols-1 gap-2">
                {players.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-background p-2">
                    <PlayerAvatar src={p.photo_url} name={p.name} />
                    <div className="min-w-0 flex-1 basis-32">
                      <div className="truncate text-sm font-medium">{p.name}</div>
                      <div className="truncate text-[0.65rem] text-muted-foreground">{[p.position, p.nationality, p.shirt_number ? `#${p.shirt_number}` : null].filter(Boolean).join(" · ")}</div>
                    </div>
                    <button className={btnGhost} onClick={() => setEditing(p)}><Pencil className="h-3 w-3" /> Edit</button>
                    <button className={btnGhost} onClick={async () => { if (!confirm(`Release ${p.name} to free agents?`)) return; await releasePlayerToFreeAgent(p, team.name); invalidate(); }}><UserMinus className="h-3 w-3" /> Release</button>

                  </div>
                ))}
                {players.length === 0 && <div className="rounded border border-dashed border-border p-3 text-center text-xs text-muted-foreground">No {position.toLowerCase()}s</div>}
              </div>
            </section>
          );
        })}
      </div>

      <p className="mt-4 text-[0.65rem] text-muted-foreground">Releasing a player keeps him in the database as a free agent. To delete a player for good, use the Players section.</p>

      {isOwner && <PlayerBatchImport open={batchOpen} onClose={() => setBatchOpen(false)} teamId={team.id} onSaved={invalidate} />}
      {isOwner && photoAiOpen && <AiPhotoRequest open onClose={() => setPhotoAiOpen(false)} players={q.data ?? []} onSaved={invalidate} />}
      {isOwner && socialAiOpen && <SocialLinkBatch teamId={team.id} players={q.data ?? []} onClose={() => setSocialAiOpen(false)} onSaved={invalidate} />}
      {editing && <PlayerEditor player={editing} teamId={team.id} teamName={team.name} onClose={() => { setEditing(null); invalidate(); }} />}

    </Modal>
  );
}

function CoachesModal({ team, onClose }: { team: Team; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<CoachForm>({});
  const [editing, setEditing] = useState(false);
  const key = ["admin", "coaches", team.id];

  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data } = await supabase.from("coaches").select("*").eq("team_id", team.id).order("created_at");
      return (data ?? []) as Coach[];
    },
  });

  const save = async () => {
    if (!form.name) return;
    const payload = { ...form, team_id: team.id };
    if (form.id) await supabase.from("coaches").update(payload).eq("id", form.id);
    else {
      const { data } = await supabase.from("coaches").insert(payload as never).select("*").maybeSingle();
      if (data) setForm(data as Coach);
    }
    qc.invalidateQueries({ queryKey: key });
    if (form.id) { setForm({}); setEditing(false); }
  };

  // Removing only releases the coach from this club; his profile and past matches stay.
  const remove = async (id: string) => {
    if (!confirm("Release this coach from the club? He stays in the app as a free agent.")) return;
    const { error } = await supabase.from("coaches").update({ team_id: null }).eq("id", id);
    if (error) { alert("Could not release coach"); return; }
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ["coaches"] });
  };

  return (
    <Modal open onClose={onClose} title={`${team.name} — coaches & staff`} wide>
      <div className="mb-4 grid gap-2">
        {(q.data ?? []).map((c) => (
          <div key={c.id} className="flex items-center gap-3 rounded-lg border border-border bg-background p-2">
            <div className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-primary/10">
              {c.photo_url ? <img src={c.photo_url} alt="" className="h-full w-full object-cover" /> : <UserCog className="h-4 w-4" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{c.name}</div>
              <div className="truncate text-[0.65rem] text-muted-foreground">{[c.nationality, c.dob].filter(Boolean).join(" · ")}</div>
            </div>
            <button className={btnGhost} onClick={() => { setForm(c); setEditing(true); }}><Pencil className="h-3 w-3" /></button>
            <button className={btnDanger} onClick={() => remove(c.id)}><Trash2 className="h-3 w-3" /></button>
          </div>
        ))}
        {q.data && q.data.length === 0 && <div className="rounded border border-dashed border-border p-3 text-center text-xs text-muted-foreground">No coaches yet.</div>}
      </div>

      {editing ? (
        <Modal open onClose={() => setEditing(false)} title={form.name || "Coach"} onSave={save} wide>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name *"><input className={inputCls} value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <ArabicNameField englishName={form.name} />
            <Field label="Nationality">
              <CountrySelect value={form.nationality} onChange={(name, c) => setForm({ ...form, nationality: name, nationality_code: c?.code ?? null })} />
            </Field>
            <Field label="Date of birth"><DateWheel value={form.dob} onChange={(v) => setForm({ ...form, dob: v })} /></Field>
            <Field label="Birth place"><input className={inputCls} value={form.birth_place ?? ""} onChange={(e) => setForm({ ...form, birth_place: e.target.value || null })} /></Field>
            <Field label="Appointed on"><input type="date" className={inputCls} value={form.appointed_on ?? ""} onChange={(e) => setForm({ ...form, appointed_on: e.target.value || null })} /></Field>
            <Field label="Contract until"><input type="date" className={inputCls} value={form.contract_until ?? ""} onChange={(e) => setForm({ ...form, contract_until: e.target.value || null })} /></Field>
            <Field label="Trophies"><input type="number" min={0} className={inputCls} value={form.trophies ?? 0} onChange={(e) => setForm({ ...form, trophies: Math.max(0, Number(e.target.value) || 0) })} /></Field>
            <Field label="Photo">
              <ImageInput value={form.photo_url ?? null} onChange={(v) => setForm({ ...form, photo_url: v })} onFile={async (f) => { const url = await uploadMedia("team-logos", f); if (url) setForm({ ...form, photo_url: url }); }} />
            </Field>
            <div className="sm:col-span-2"><Field label="Biography"><textarea rows={3} className={inputCls} value={form.bio ?? ""} onChange={(e) => setForm({ ...form, bio: e.target.value || null })} /></Field></div>
          </div>
          {form.id && <div className="mt-4"><TransfersEditor personType="coach" personId={form.id} /></div>}
          <div className="mt-4 flex justify-end gap-2">
            <button className={btnGhost} onClick={() => { setEditing(false); setForm({}); }}>Cancel</button>
            <button className={btnPrimary} onClick={save}>{form.id ? "Save coach" : "Create coach"}</button>
          </div>
        </Modal>
      ) : (
        <button className={btnPrimary} onClick={() => { setForm({}); setEditing(true); }}><Plus className="h-3.5 w-3.5" /> Add coach</button>
      )}
      <StaffManager teamId={team.id} />
    </Modal>
  );
}
/**
 * Youth links for one club. On a first team you search the club list and pick
 * its youth sides; on a youth side it shows the first team and lets you reuse
 * that badge.
 */
function YouthLinks({ team, library, onUseParentLogo }: { team: Team; library: Team[]; onUseParentLogo: (url: string) => void }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin", "team-library"] });
    qc.invalidateQueries({ queryKey: ["youth-teams"] });
  };

  const link = async (id: string, parent: string | null) => {
    setBusy(true);
    await supabase.from("teams").update({ parent_team_id: parent }).eq("id", id);
    setBusy(false);
    refresh();
  };

  const parent = library.find((row) => row.id === team.parent_team_id) ?? null;
  const children = library.filter((row) => row.parent_team_id === team.id);
  const needle = search.trim().toLowerCase();
  const options = library.filter((row) =>
    row.id !== team.id && !row.is_national && !row.parent_team_id && row.id !== team.parent_team_id
    && !library.some((other) => other.parent_team_id === row.id)
    && (!needle ? false : `${row.name} ${row.country ?? ""}`.toLowerCase().includes(needle)));

  return (
    <div className="rounded-2xl border border-border bg-background/40 p-3">
      {parent && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 p-2">
          <TeamCrest name={parent.name} logo={parent.logo_url} className="h-8 w-8" />
          <span className="min-w-0 flex-1">
            <span className="block text-[0.6rem] font-bold uppercase tracking-wide text-primary">First team</span>
            <span className="block truncate text-sm font-semibold">{parent.name}</span>
          </span>
          {parent.logo_url && <button type="button" className={btnGhost} onClick={() => onUseParentLogo(parent.logo_url!)}>
            <ImagePlus className="h-3.5 w-3.5" /> Use this badge
          </button>}
          <button type="button" className={btnDanger} disabled={busy} onClick={() => link(team.id, null)}>
            <UserMinus className="h-3.5 w-3.5" /> Unlink
          </button>
        </div>
      )}
      <div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Youth teams</div>
      <p className="mt-1 text-[0.65rem] text-muted-foreground">Search a club and pick it to add it as a youth team of {team.name}. You can add as many as you like.</p>
      {children.length > 0 && (
        <div className="mt-2 grid gap-2">
          {children.map((child) => (
            <div key={child.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-2">
              <TeamCrest name={child.name} logo={child.logo_url} className="h-7 w-7" />
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{child.name}</span>
              {team.logo_url && <button type="button" className={btnGhost} disabled={busy} onClick={async () => {
                setBusy(true);
                await supabase.from("teams").update({ logo_url: team.logo_url }).eq("id", child.id);
                setBusy(false); refresh();
              }}><ImagePlus className="h-3.5 w-3.5" /> Give it this badge</button>}
              <button type="button" className={btnDanger} disabled={busy} onClick={() => link(child.id, null)}><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </div>
      )}
      <input className={`${inputCls} mt-2`} placeholder="Search clubs, e.g. Al Arabi SC U19" value={search} onChange={(e) => setSearch(e.target.value)} />
      {needle && (
        <div className="mt-2 max-h-56 space-y-1 overflow-y-auto">
          {options.slice(0, 40).map((row) => (
            <button key={row.id} type="button" disabled={busy} onClick={() => { link(row.id, team.id); setSearch(""); }}
              className="flex w-full items-center gap-2 rounded-lg border border-border bg-background p-2 text-start hover:bg-accent">
              <TeamCrest name={row.name} logo={row.logo_url} className="h-7 w-7" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{row.name}</span>
                {row.country && <span className="block truncate text-[0.65rem] text-muted-foreground">{row.country}</span>}
              </span>
              <Plus className="h-3.5 w-3.5 text-primary" />
            </button>
          ))}
          {options.length === 0 && <div className="rounded-lg border border-dashed border-border p-3 text-center text-xs text-muted-foreground">No club matches that name</div>}
        </div>
      )}
    </div>
  );
}

/** Photo for the club president: stored on the matching team_staff row so the club page picks it up. */
function PresidentPhotoField({ teamId, chairman }: { teamId: string; chairman: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["admin", "president-staff", teamId, chairman],
    queryFn: async () => {
      const { data } = await supabase.from("team_staff").select("id,name,role,photo_url").eq("team_id", teamId);
      const rows = (data ?? []) as { id: string; name: string; role: string; photo_url: string | null }[];
      return rows.find((person) => person.name === chairman || /president|chairman|رئيس/i.test(person.role)) ?? null;
    },
  });
  const setPhoto = async (url: string | null) => {
    if (q.data) await supabase.from("team_staff").update({ photo_url: url }).eq("id", q.data.id);
    else if (url) await supabase.from("team_staff").insert({ team_id: teamId, name: chairman, role: "President", photo_url: url } as never);
    qc.invalidateQueries({ queryKey: ["admin", "president-staff", teamId] });
    qc.invalidateQueries({ queryKey: ["club-president", teamId] });
  };
  return (
    <ImageInput
      value={q.data?.photo_url ?? null}
      onChange={(v) => { void setPhoto(v); }}
      onFile={async (f) => { const url = await uploadMedia("player-photos", f); if (url) await setPhoto(url); }}
    />
  );
}
