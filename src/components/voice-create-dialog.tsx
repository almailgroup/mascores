import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { Calendar, Globe2, ImagePlus, Link2, Loader2, Lock, Mic, Radio, Search, Sparkles, Trophy, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { useDates, useNum, useTx } from "@/lib/auto-translate";
import { generatedCover } from "@/lib/voice";
import { TeamCrest } from "@/components/team-crest";
import { ImageCropper } from "@/components/image-cropper";
import { uploadMedia } from "@/components/admin/upload";

type PickerMatch = {
  id: string;
  status: string;
  kickoff_at: string | null;
  kickoff_date: string | null;
  home_score: number | null;
  away_score: number | null;
  round_number: number | null;
  home: { id: string; name: string; name_ar: string | null; logo_url: string | null } | null;
  away: { id: string; name: string; name_ar: string | null; logo_url: string | null } | null;
  competition: { name: string; name_ar: string | null; logo_url: string | null } | null;
};

type MatchBucket = "all" | "live" | "today" | "upcoming" | "recent";

function isSameLocalDay(iso: string | null, dateOnly: string | null) {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const todayKey = `${y}-${m}-${d}`;
  if (iso) {
    const dt = new Date(iso);
    if (!Number.isNaN(dt.getTime())) {
      const k = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
      return k === todayKey;
    }
  }
  return dateOnly === todayKey;
}

export function VoiceCreateDialog({
  onClose,
  onCreated,
  matchId = null,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
  matchId?: string | null;
}) {
  const { user } = useAuth();
  const { lang } = useI18n();
  const tx = useTx();
  const num = useNum();
  const dates = useDates();
  const ar = lang === "ar";

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [photo, setPhoto] = useState<string | null>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [linkedMatch, setLinkedMatch] = useState<PickerMatch | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [matchSearch, setMatchSearch] = useState("");
  const [bucket, setBucket] = useState<MatchBucket>("all");

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  // Load pre-selected match details if opened from a match page
  const initialMatch = useQuery({
    enabled: !!matchId,
    queryKey: ["voice-initial-match", matchId],
    queryFn: async () => {
      const { data } = await supabase
        .from("matches")
        .select("id, status, kickoff_at, kickoff_date, home_score, away_score, round_number, home:home_team_id(id,name,name_ar,logo_url), away:away_team_id(id,name,name_ar,logo_url), competition:competition_id(name,name_ar,logo_url)")
        .eq("id", matchId!)
        .maybeSingle();
      return (data ?? null) as unknown as PickerMatch | null;
    },
  });

  useEffect(() => {
    if (initialMatch.data && !linkedMatch) setLinkedMatch(initialMatch.data);
  }, [initialMatch.data, linkedMatch]);

  // Smart match feed: live + upcoming + recent fixtures across all competitions
  const matchPool = useQuery({
    enabled: !matchId && pickerOpen,
    queryKey: ["voice-match-picker-pool"],
    staleTime: 60_000,
    queryFn: async () => {
      const now = new Date();
      const past = new Date(now.getTime() - 14 * 86400000).toISOString();
      const future = new Date(now.getTime() + 30 * 86400000).toISOString();
      const selectCols = "id, status, kickoff_at, kickoff_date, home_score, away_score, round_number, home:home_team_id(id,name,name_ar,logo_url), away:away_team_id(id,name,name_ar,logo_url), competition:competition_id(name,name_ar,logo_url)";
      const [liveRes, windowRes, recentRes] = await Promise.all([
        supabase.from("matches").select(selectCols).in("status", ["live", "ht", "et", "pen"]).limit(30),
        supabase.from("matches").select(selectCols).gte("kickoff_at", past).lte("kickoff_at", future).order("kickoff_at", { ascending: true }).limit(120),
        supabase.from("matches").select(selectCols).order("kickoff_at", { ascending: false, nullsFirst: false }).limit(60),
      ]);
      const map = new Map<string, PickerMatch>();
      for (const row of [...(liveRes.data ?? []), ...(windowRes.data ?? []), ...(recentRes.data ?? [])] as unknown as PickerMatch[]) {
        if (row?.id && !map.has(row.id)) map.set(row.id, row);
      }
      return [...map.values()];
    },
  });

  // Server search across ALL matches when user types a team or competition name
  const trimmedSearch = matchSearch.trim();
  const remoteSearch = useQuery({
    enabled: !matchId && pickerOpen && trimmedSearch.length >= 2,
    queryKey: ["voice-match-search", trimmedSearch.toLowerCase()],
    staleTime: 30_000,
    queryFn: async () => {
      const pattern = `%${trimmedSearch.replace(/[%_,]/g, "")}%`;
      const { data: teams } = await supabase
        .from("teams")
        .select("id")
        .or(`name.ilike.${pattern},name_ar.ilike.${pattern},short_name.ilike.${pattern}`)
        .limit(20);
      const teamIds = (teams ?? []).map((t) => t.id);
      if (teamIds.length === 0) return [] as PickerMatch[];
      const idList = teamIds.join(",");
      const { data } = await supabase
        .from("matches")
        .select("id, status, kickoff_at, kickoff_date, home_score, away_score, round_number, home:home_team_id(id,name,name_ar,logo_url), away:away_team_id(id,name,name_ar,logo_url), competition:competition_id(name,name_ar,logo_url)")
        .or(`home_team_id.in.(${idList}),away_team_id.in.(${idList})`)
        .order("kickoff_at", { ascending: false, nullsFirst: false })
        .limit(40);
      return (data ?? []) as unknown as PickerMatch[];
    },
  });

  const allMatches = useMemo(() => {
    const map = new Map<string, PickerMatch>();
    for (const m of [...(remoteSearch.data ?? []), ...(matchPool.data ?? [])]) {
      if (!map.has(m.id)) map.set(m.id, m);
    }
    return [...map.values()];
  }, [matchPool.data, remoteSearch.data]);

  const isLiveStatus = (s: string) => s === "live" || s === "ht" || s === "et" || s === "pen";
  const isFinishedStatus = (s: string) => s === "finished" || s === "ft" || s === "aet" || s === "pen_ft";

  const liveCount = useMemo(() => allMatches.filter((m) => isLiveStatus(m.status)).length, [allMatches]);

  const filteredMatches = useMemo(() => {
    const q = trimmedSearch.toLowerCase();
    const now = Date.now();
    const list = allMatches.filter((m) => {
      if (bucket === "live" && !isLiveStatus(m.status)) return false;
      if (bucket === "today" && !isSameLocalDay(m.kickoff_at, m.kickoff_date)) return false;
      if (bucket === "upcoming") {
        const ts = m.kickoff_at ? new Date(m.kickoff_at).getTime() : 0;
        if (isFinishedStatus(m.status) || isLiveStatus(m.status)) return false;
        if (ts && ts < now - 3 * 3600 * 1000) return false;
      }
      if (bucket === "recent" && !isFinishedStatus(m.status)) return false;
      if (!q) return true;
      const hay = [
        m.home?.name, m.home?.name_ar,
        m.away?.name, m.away?.name_ar,
        m.competition?.name, m.competition?.name_ar,
      ].filter(Boolean).join(" ").toLowerCase();
      return hay.includes(q);
    });
    // Priority: live first, then closest to now (upcoming soonest, then recent newest)
    return list.sort((a, b) => {
      const aLive = isLiveStatus(a.status) ? 0 : 1;
      const bLive = isLiveStatus(b.status) ? 0 : 1;
      if (aLive !== bLive) return aLive - bLive;
      const aTs = a.kickoff_at ? new Date(a.kickoff_at).getTime() : 0;
      const bTs = b.kickoff_at ? new Date(b.kickoff_at).getTime() : 0;
      return Math.abs(aTs - now) - Math.abs(bTs - now);
    }).slice(0, 30);
  }, [allMatches, bucket, trimmedSearch]);

  const teamLabel = (t: { name: string; name_ar: string | null } | null) =>
    !t ? "TBD" : ar && t.name_ar ? t.name_ar : (tx(t.name) ?? t.name);

  const compLabel = (c: { name: string; name_ar: string | null } | null) =>
    !c ? "" : ar && c.name_ar ? c.name_ar : (tx(c.name) ?? c.name);

  const suggestedTitle = linkedMatch
    ? `${teamLabel(linkedMatch.home)} vs ${teamLabel(linkedMatch.away)}`
    : "";

  const create = async () => {
    if (!user || !title.trim() || busy) return;
    setBusy(true);
    setError(null);
    const { data: restricted } = await supabase.rpc("is_suspended", { _uid: user.id });
    if (restricted) {
      setError(tx("This account cannot start a voice room right now."));
      setBusy(false);
      return;
    }
    const targetMatchId = matchId || linkedMatch?.id || null;
    const { data, error: insertError } = await supabase
      .from("voice_rooms")
      .insert({
        host_id: user.id,
        title: title.trim(),
        description: description.trim() || null,
        photo_url: photo,
        visibility,
        match_id: targetMatchId,
      })
      .select("id")
      .maybeSingle();
    if (insertError || !data) {
      setError(tx("Could not start the room. Please try again."));
      setBusy(false);
      return;
    }
    const { error: participantError } = await supabase
      .from("voice_room_participants")
      .insert({ room_id: data.id, user_id: user.id, role: "host", is_muted: true });
    if (participantError) {
      await supabase.from("voice_rooms").delete().eq("id", data.id);
      setError(tx("The room was not started. Please try again."));
      setBusy(false);
      return;
    }
    setBusy(false);
    onCreated(data.id);
  };

  const preview = photo ?? generatedCover(title || (ar ? "غرفة صوتية" : "Voice room"));

  const content = (
    <div
      data-no-gesture
      dir={ar ? "rtl" : "ltr"}
      className="fixed inset-0 z-[130] flex items-end justify-center bg-foreground/65 backdrop-blur-md sm:items-center sm:p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tx("Start a voice room")}
        className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[2rem] border border-border/80 bg-card shadow-2xl sm:max-h-[88dvh] sm:rounded-[2rem]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Live Studio Cover Preview Header */}
        <div className="relative h-36 w-full shrink-0 overflow-hidden bg-[var(--sports-header-surface)] sm:h-40">
          <img src={preview} alt="" className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--sports-header-surface)] via-[var(--sports-header-surface)]/55 to-[var(--sports-header-surface)]/25" />
          <div className="absolute inset-x-0 top-0 flex items-center justify-between p-4">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1 text-[0.68rem] font-extrabold uppercase tracking-widest text-primary-foreground shadow-sm">
              <Radio className="h-3 w-3" /> {ar ? "غرفة صوتية جديدة" : "New Voice Room"}
            </span>
            <div className="flex items-center gap-2">
              <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--sports-header-surface)]/80 px-3 text-xs font-bold text-[var(--sports-header-foreground)] backdrop-blur-md transition hover:bg-[var(--sports-header-surface)]">
                <ImagePlus className="h-3.5 w-3.5 text-primary" />
                {photo ? (ar ? "تغيير الغلاف" : "Change cover") : (ar ? "غلاف" : "Cover")}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) setCropFile(file);
                    e.currentTarget.value = "";
                  }}
                />
              </label>
              <button
                type="button"
                onClick={onClose}
                aria-label={tx("Cancel")}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--sports-header-surface)]/80 text-[var(--sports-header-foreground)] backdrop-blur-md transition hover:bg-[var(--sports-header-surface)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4 text-[var(--sports-header-foreground)]">
            <div className="min-w-0">
              <div className="truncate text-lg font-black tracking-tight sm:text-xl">
                {title.trim() || (ar ? "عنوان غرفتك هنا..." : "Your room title here…")}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[0.7rem] font-semibold opacity-80">
                {visibility === "private" ? <Lock className="h-3 w-3" /> : <Globe2 className="h-3 w-3" />}
                <span>{visibility === "private" ? (ar ? "خاصة · رمز دعوة" : "Private · Invite code") : (ar ? "عامة · للجميع" : "Public · Open to all")}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-5">
          {/* Room Title & Topic */}
          <div className="space-y-2.5">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={90}
              placeholder={tx("Room title")}
              className="h-12 w-full rounded-2xl border border-border bg-background px-4 text-base font-semibold outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              maxLength={240}
              placeholder={tx("What is this room about? (optional)")}
              className="w-full resize-none rounded-2xl border border-border bg-background px-4 py-3 text-base outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm"
            />
          </div>

          {/* Creative Visual Match Linker */}
          <div className="rounded-2xl border border-border/80 bg-muted/25 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                <Trophy className="h-3.5 w-3.5 text-primary" />
                {ar ? "ربط بمباراة (اختياري)" : "Link to a match (optional)"}
              </div>
              {!matchId && !linkedMatch && (
                <button
                  type="button"
                  onClick={() => setPickerOpen((v) => !v)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary/12 px-3 text-xs font-bold text-primary transition hover:bg-primary/20"
                >
                  <Search className="h-3.5 w-3.5" />
                  {pickerOpen ? (ar ? "إخفاء" : "Hide") : (ar ? "اختيار مباراة" : "Find match")}
                </button>
              )}
            </div>

            {linkedMatch ? (
              <div className="mt-3 rounded-2xl border border-primary/35 bg-card p-3 shadow-xs">
                <div className="flex items-center gap-3">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <TeamCrest name={linkedMatch.home?.name} logo={linkedMatch.home?.logo_url} className="h-8 w-8 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-extrabold">
                        {teamLabel(linkedMatch.home)} <span className="text-muted-foreground">vs</span> {teamLabel(linkedMatch.away)}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[0.68rem] text-muted-foreground">
                        <span className="truncate">{compLabel(linkedMatch.competition)}</span>
                        {linkedMatch.kickoff_at && (
                          <>
                            <span>·</span>
                            <span className="shrink-0">{num(dates.kickoff(linkedMatch.kickoff_at, linkedMatch.kickoff_date))}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <TeamCrest name={linkedMatch.away?.name} logo={linkedMatch.away?.logo_url} className="h-8 w-8 shrink-0" />
                  </div>
                  {!matchId && (
                    <button
                      type="button"
                      onClick={() => { setLinkedMatch(null); setPickerOpen(true); }}
                      aria-label={ar ? "إزالة المباراة" : "Remove match"}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                {!title.trim() && suggestedTitle && (
                  <button
                    type="button"
                    onClick={() => setTitle(suggestedTitle)}
                    className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[0.7rem] font-bold text-primary transition hover:bg-primary/15"
                  >
                    <Sparkles className="h-3 w-3" /> {ar ? `استخدام "${suggestedTitle}" كعنوان` : `Use "${suggestedTitle}" as title`}
                  </button>
                )}
              </div>
            ) : !pickerOpen ? (
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="mt-2.5 flex w-full items-center gap-3 rounded-xl border border-dashed border-border bg-card/70 px-3.5 py-3 text-start transition hover:border-primary/50 hover:bg-card"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
                  <Link2 className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-bold text-foreground">
                    {ar ? "اربط الغرفة بمباراة مباشرة أو قادمة" : "Attach a live or upcoming match"}
                  </span>
                  <span className="block text-[0.7rem] text-muted-foreground">
                    {ar ? "ابحث باسم أي فريق أو بطولة لتظهر الغرفة داخل صفحة المباراة" : "Search any club or league so fans spot your room on the match page"}
                  </span>
                </span>
              </button>
            ) : null}

            {pickerOpen && !linkedMatch && (
              <div className="mt-3 space-y-2.5">
                {/* Instant Search Input (16px on mobile to prevent iOS zoom) */}
                <div className="relative">
                  <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    value={matchSearch}
                    onChange={(e) => setMatchSearch(e.target.value)}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder={ar ? "ابحث باسم الفريق أو البطولة..." : "Search club, rival, or competition…"}
                    className="h-11 w-full rounded-xl border border-border bg-background ps-10 pe-9 text-base outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm"
                  />
                  {matchSearch && (
                    <button
                      type="button"
                      onClick={() => setMatchSearch("")}
                      aria-label={ar ? "مسح البحث" : "Clear search"}
                      className="absolute end-2.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-muted text-muted-foreground"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Smart Bucket Pills */}
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  {([
                    ["all", ar ? "الكل" : "All"],
                    ["live", liveCount > 0 ? (ar ? `مباشر (${num(liveCount)})` : `Live (${liveCount})`) : (ar ? "مباشر" : "Live")],
                    ["today", ar ? "اليوم" : "Today"],
                    ["upcoming", ar ? "القادمة" : "Upcoming"],
                    ["recent", ar ? "الأخيرة" : "Recent"],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setBucket(key)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                        bucket === key
                          ? "bg-primary text-primary-foreground shadow-xs"
                          : "border border-border bg-card text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {key === "live" && liveCount > 0 && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-destructive" />}
                      {label}
                    </button>
                  ))}
                </div>

                {/* Visual Match Cards List */}
                <div className="max-h-52 space-y-1.5 overflow-y-auto overscroll-contain pe-0.5">
                  {(matchPool.isLoading || (trimmedSearch.length >= 2 && remoteSearch.isFetching)) && filteredMatches.length === 0 ? (
                    <div className="flex items-center justify-center py-6 text-xs text-muted-foreground">
                      <Loader2 className="me-2 h-4 w-4 animate-spin text-primary" /> {ar ? "جارٍ البحث عن المباريات..." : "Finding matches…"}
                    </div>
                  ) : filteredMatches.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border bg-card/50 py-5 text-center text-xs text-muted-foreground">
                      {ar ? "لا توجد مباريات مطابقة — جرب البحث باسم الفريق" : "No matching fixtures — try searching a club name"}
                    </div>
                  ) : (
                    filteredMatches.map((m) => {
                      const live = isLiveStatus(m.status);
                      const hasScore = live || isFinishedStatus(m.status);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setLinkedMatch(m);
                            setPickerOpen(false);
                            if (!title.trim()) setTitle(`${teamLabel(m.home)} vs ${teamLabel(m.away)}`);
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl border border-border/80 bg-card px-3 py-2.5 text-start transition hover:border-primary/60 hover:bg-primary/5 active:scale-[0.99]"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2">
                            <TeamCrest name={m.home?.name} logo={m.home?.logo_url} className="h-7 w-7 shrink-0" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 text-xs font-extrabold leading-tight">
                                <span className="truncate">{teamLabel(m.home)}</span>
                                <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.68rem] font-black tabular-nums">
                                  {hasScore ? `${num(m.home_score ?? 0)}-${num(m.away_score ?? 0)}` : "vs"}
                                </span>
                                <span className="truncate">{teamLabel(m.away)}</span>
                              </div>
                              <div className="mt-0.5 flex items-center gap-1.5 text-[0.66rem] text-muted-foreground">
                                {live ? (
                                  <span className="inline-flex items-center gap-1 font-bold text-destructive">
                                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-destructive" />
                                    {ar ? "مباشر" : "LIVE"}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 shrink-0">
                                    <Calendar className="h-2.5 w-2.5" />
                                    {m.kickoff_at || m.kickoff_date ? num(dates.kickoff(m.kickoff_at, m.kickoff_date)) : "TBD"}
                                  </span>
                                )}
                                {m.competition && (
                                  <>
                                    <span>·</span>
                                    <span className="truncate">{compLabel(m.competition)}</span>
                                  </>
                                )}
                              </div>
                            </div>
                            <TeamCrest name={m.away?.name} logo={m.away?.logo_url} className="h-7 w-7 shrink-0" />
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Visibility Selection */}
          <div className="grid grid-cols-2 gap-2.5">
            {([
              ["public", Globe2, ar ? "غرفة عامة" : "Public room", ar ? "يمكن لأي مشجع الدخول والاستماع" : "Anyone on MaScores can join"],
              ["private", Lock, ar ? "غرفة خاصة" : "Private room", ar ? "الدخول عبر رمز الدعوة فقط" : "Join by 6-character invite code"],
            ] as const).map(([value, Icon, heading, sub]) => {
              const active = visibility === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => setVisibility(value)}
                  className={`flex flex-col items-start gap-1 rounded-2xl border p-3.5 text-start transition ${
                    active
                      ? "border-primary bg-primary/10 text-foreground shadow-xs ring-1 ring-primary/30"
                      : "border-border bg-muted/25 text-muted-foreground hover:bg-muted/50"
                  }`}
                >
                  <span className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${active ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground"}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="mt-1 text-xs font-extrabold text-foreground">{heading}</span>
                  <span className="text-[0.68rem] leading-snug text-muted-foreground">{sub}</span>
                </button>
              );
            })}
          </div>

          {error && <p role="alert" className="rounded-xl bg-destructive/10 px-3.5 py-2.5 text-xs font-semibold text-destructive">{error}</p>}
        </div>

        {/* Sticky Bottom Action Bar */}
        <div
          className="flex shrink-0 items-center gap-2.5 border-t border-border/80 bg-card/95 px-5 pt-3.5 backdrop-blur-md"
          style={{ paddingBottom: "calc(1rem + var(--sa-bottom))" }}
        >
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-12 items-center justify-center rounded-2xl border border-border bg-background px-5 text-sm font-bold text-foreground transition hover:bg-muted"
          >
            {tx("Cancel")}
          </button>
          <button
            type="button"
            onClick={() => void create()}
            disabled={busy || !title.trim()}
            className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-extrabold text-primary-foreground shadow-md transition hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mic className="h-4 w-4" />}
            {tx("Go live")}
          </button>
        </div>
      </div>

      {cropFile && (
        <ImageCropper
          file={cropFile}
          aspect={16 / 9}
          onCancel={() => setCropFile(null)}
          onDone={async (file) => {
            const url = await uploadMedia("news-covers", file);
            setPhoto(url);
            setCropFile(null);
          }}
        />
      )}
    </div>
  );

  if (typeof document === "undefined") return null;
  return createPortal(content, document.body);
}