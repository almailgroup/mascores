import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Lock, Globe2, Users, Plus, Radio, UserPlus, UserCheck, Link2, Headphones, Disc3 } from "lucide-react";
import { VoiceReplays } from "@/components/voice-replays";
import { VoicePeople, VoiceUserBadge } from "@/components/voice-people";
import { VoiceCreateDialog } from "@/components/voice-create-dialog";
import { AppShell, BackButton, EmptyState, SectionHeader } from "@/components/app-shell";
import { SportsHeaderBackground } from "@/components/sports-header-background";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { useCompact, useTx } from "@/lib/auto-translate";
import { extractInviteCode, isValidInviteCode, voiceProfiles, liveFor, roomCover, type VoiceHost, type VoiceRoom } from "@/lib/voice";
import { suspensionMessage, useMySuspension } from "@/lib/suspension";

export const Route = createFileRoute("/voice/")({
  head: () => ({
    meta: [
      { title: "Voice rooms — MaScores" },
      { name: "description", content: "Join live football voice rooms, listen to fans and pundits, host your own room and follow the voices you like." },
      { property: "og:title", content: "Voice rooms — MaScores" },
      { property: "og:description", content: "Live football talk rooms: listen, speak and follow your favourite hosts." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): { code?: string; match?: string } => ({
    ...(typeof search["code"] === "string" ? { code: search["code"] as string } : {}),
    ...(typeof search["match"] === "string" ? { match: search["match"] as string } : {}),
  }),
  component: VoicePage,
});

type RoomWithCount = VoiceRoom & { listeners: number };

function VoicePage() {
  const { user } = useAuth();
  const { lang } = useI18n();
  const tx = useTx();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { code, match } = Route.useSearch();
  const [creating, setCreating] = useState(!!match);
  const [joinCode, setJoinCode] = useState(code ?? "");
  const [codeError, setCodeError] = useState<string | null>(null);
  const suspension = useMySuspension(user?.id);
  const [tab, setTab] = useState<"live" | "recordings">("live");

  const rooms = useQuery({
    queryKey: ["voice-rooms"],
    refetchInterval: 20000,
    queryFn: async () => {
      const { data } = await supabase
        .from("voice_rooms")
        .select("id, host_id, title, description, photo_url, visibility, invite_code, status, started_at, ended_at")
        .eq("status", "live")
        .order("started_at", { ascending: false })
        .limit(60);
      const list = (data ?? []) as unknown as VoiceRoom[];
      if (list.length === 0) return { list: [] as RoomWithCount[], hosts: {} as Record<string, VoiceHost> };
      const [{ data: hostRows }, { data: counts }] = await Promise.all([
        supabase.rpc("voice_host_profiles", { _ids: list.map((r) => r.host_id) }),
        supabase.from("voice_room_participants").select("room_id").in("room_id", list.map((r) => r.id)).is("left_at", null),
      ]);
      const names = new Map((await voiceProfiles(list.map((r) => r.host_id))).map((p) => [p.id, p]));
      const hosts: Record<string, VoiceHost> = {};
      ((hostRows ?? []) as VoiceHost[]).forEach((host) => { hosts[host.id] = { ...host, ...names.get(host.id), followers: Number(host.followers ?? 0) }; });
      const tally: Record<string, number> = {};
      ((counts ?? []) as { room_id: string }[]).forEach((row) => { tally[row.room_id] = (tally[row.room_id] ?? 0) + 1; });
      const withCounts: RoomWithCount[] = list.map((room) => ({ ...room, listeners: tally[room.id] ?? 0 }));
      // Feed order: most-followed hosts first, then busiest rooms.
      withCounts.sort((a, b) => (hosts[b.host_id]?.followers ?? 0) - (hosts[a.host_id]?.followers ?? 0) || b.listeners - a.listeners);
      return { list: withCounts, hosts };
    },
  });

  const following = useQuery({
    enabled: !!user,
    queryKey: ["voice-following", user?.id],
    queryFn: async () => {
      const { data } = await supabase.from("profile_follows").select("following_id").eq("follower_id", user!.id);
      return ((data ?? []) as { following_id: string }[]).map((row) => row.following_id);
    },
  });

  const toggleFollow = async (hostId: string) => {
    if (!user) { void navigate({ to: "/auth" }); return; }
    if ((following.data ?? []).includes(hostId)) await supabase.from("profile_follows").delete().eq("follower_id", user.id).eq("following_id", hostId);
    else await supabase.from("profile_follows").insert({ follower_id: user.id, following_id: hostId });
    await qc.invalidateQueries({ queryKey: ["voice-following"] });
  };

  const openCode = async (value: string) => {
    const normalized = extractInviteCode(value);
    if (!isValidInviteCode(normalized)) {
      setCodeError(lang === "ar" ? "رمز الدعوة غير مكتمل (6 أحرف على الأقل)." : tx("That invite code looks too short."));
      return;
    }
    setCodeError(null);
    const { data, error } = await supabase.rpc("voice_room_by_code", { _code: normalized });
    if (error) {
      setCodeError(tx("Could not verify that invite code. Please try again."));
      return;
    }
    const room = ((data ?? []) as { id: string; status: string }[])[0];
    if (!room) { setCodeError(tx("No room matches that invite code.")); return; }
    if (room.status === "ended") {
      setCodeError(lang === "ar" ? "انتهت هذه الغرفة الصوتية بالفعل." : tx("This room has already ended."));
      return;
    }
    setCodeError(null);
    void navigate({ to: "/voice/$id", params: { id: room.id }, search: { code: normalized } });
  };

  useEffect(() => { if (code) void openCode(code); }, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  const followed = useMemo(() => {
    const ids = following.data ?? [];
    return (rooms.data?.list ?? []).filter((room) => ids.includes(room.host_id));
  }, [rooms.data, following.data]);

  return (
    <AppShell>
      <BackButton />
      <VoicePeople />
      <div className="relative overflow-hidden rounded-3xl border border-border/70 bg-[var(--sports-header-surface)] p-6 text-[var(--sports-header-foreground)] shadow-lg sm:p-8">
        <SportsHeaderBackground start="var(--primary)" end="var(--sports-header-surface)" />
        <div className="relative z-10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 rounded-full bg-[var(--sports-header-chip)] px-3 py-1 text-[0.68rem] font-bold uppercase tracking-widest">
              <Radio className="h-3.5 w-3.5 text-primary" /> {tx("Voice rooms")}
            </div>
            {(rooms.data?.list.length ?? 0) > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-destructive/90 px-2.5 py-1 text-[0.68rem] font-bold uppercase tracking-wider text-destructive-foreground">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-destructive-foreground" />
                <span className="tabular-nums">{rooms.data?.list.length}</span> {tx("Live")}
              </span>
            )}
          </div>
          <h1 className="mt-3 text-2xl font-black tracking-tight sm:text-4xl">{tx("Live football talk")}</h1>
          <p className="mt-1.5 max-w-xl text-sm opacity-80">{tx("Join a room to listen, raise your hand to speak, or start your own room. Follow hosts to know when they go live.")}</p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              onClick={() => (user ? (suspension.data ? setCodeError(tx(suspensionMessage(suspension.data))) : setCreating(true)) : navigate({ to: "/auth" }))}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground shadow-md transition hover:brightness-110 active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" /> {tx("Start a room")}
            </button>
            <div className="flex items-center gap-1.5 rounded-full bg-[var(--sports-header-chip)] p-1 backdrop-blur-sm">
              <input
                aria-label={lang === "ar" ? "رمز الدعوة" : "Invite code"}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                onKeyDown={(e) => { if (e.key === "Enter") void openCode(joinCode); }}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder={tx("Invite code")}
                className="h-9 w-36 bg-transparent px-3.5 text-base text-[var(--sports-header-foreground)] outline-none placeholder:text-[var(--sports-header-foreground)]/60 sm:w-44 sm:text-sm"
              />
              <button
                onClick={() => openCode(joinCode)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-card px-3.5 text-xs font-bold text-foreground shadow-xs transition hover:bg-muted"
              >
                <Link2 className="h-3.5 w-3.5" /> {lang === "ar" ? "دخول" : "Enter"}
              </button>
            </div>
          </div>
          {codeError && <p className="mt-3 rounded-xl bg-destructive/20 px-3 py-2 text-xs font-semibold text-destructive-foreground">{codeError}</p>}
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-1 rounded-2xl border border-border/80 bg-muted/60 p-1" role="tablist" data-no-gesture>
        {(["live", "recordings"] as const).map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`inline-flex h-10 items-center justify-center gap-2 rounded-xl text-sm font-bold transition ${tab === k ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
            {k === "live" ? <Headphones className={`h-4 w-4 ${tab === k ? "text-primary" : ""}`} /> : <Disc3 className={`h-4 w-4 ${tab === k ? "text-primary" : ""}`} />}
            {k === "live" ? (lang === "ar" ? "مباشر" : "Live") : (lang === "ar" ? "التسجيلات" : "Recordings")}
          </button>
        ))}
      </div>

      {tab === "live" ? <>
      {followed.length > 0 && (
        <section className="mt-10">
          <SectionHeader title={tx("From people you follow")} />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 sm:gap-5">
            {followed.map((room) => <RoomCard key={room.id} room={room} host={rooms.data?.hosts[room.host_id]} lang={lang} following onFollow={() => toggleFollow(room.host_id)} isSelf={room.host_id === user?.id} />)}
          </div>
        </section>
      )}

      <section className="mt-10">
        <SectionHeader title={tx("Live now")} />
        {rooms.isLoading && <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}
        {!rooms.isLoading && (rooms.data?.list.length ?? 0) === 0 && (
          <EmptyState title={tx("No live rooms right now")} description={tx("Start the first one and fans can join in seconds.")} />
        )}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 sm:gap-5">
          {(rooms.data?.list ?? []).map((room) => (
            <RoomCard key={room.id} room={room} host={rooms.data?.hosts[room.host_id]} lang={lang}
              following={(following.data ?? []).includes(room.host_id)}
              onFollow={() => toggleFollow(room.host_id)}
              isSelf={room.host_id === user?.id} />
          ))}
        </div>
      </section>


      </> : (
        <section className="mt-6">
          <VoiceReplays publicOnly feed limit={60} />
        </section>
      )}

      {creating && <VoiceCreateDialog matchId={match ?? null} onClose={() => setCreating(false)} onCreated={(id) => navigate({ to: "/voice/$id", params: { id }, replace: !!match })} />}
    </AppShell>
  );
}

function RoomCard({ room, host, lang, following, onFollow, isSelf }: {
  room: RoomWithCount; host?: VoiceHost; lang: "en" | "ar"; following: boolean; onFollow: () => void; isSelf: boolean;
}) {
  const tx = useTx();
  const compact = useCompact();
  return (
    <div className="group overflow-hidden rounded-3xl border border-border/80 bg-card shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md">
      <Link to="/voice/$id" params={{ id: room.id }} className="block">
        <div className="relative aspect-[16/9] w-full overflow-hidden bg-muted">
          <img src={roomCover(room)} alt="" className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]" />
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--sports-header-surface)]/90 via-[var(--sports-header-surface)]/25 to-transparent" />
          <div className="absolute inset-x-0 top-0 flex items-center justify-between p-3 text-[var(--sports-header-foreground)]">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-destructive px-2.5 py-0.5 text-[0.65rem] font-bold uppercase tracking-widest text-destructive-foreground shadow-xs">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-destructive-foreground" /> {tx("Live")}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--sports-header-surface)]/75 px-2.5 py-0.5 text-[0.68rem] font-bold backdrop-blur-sm tabular-nums">
              <Users className="h-3 w-3" /> {room.listeners}
            </span>
          </div>
          <div className="absolute inset-x-0 bottom-0 p-3.5 text-[var(--sports-header-foreground)]">
            <div className="flex items-center gap-2 text-[0.65rem] font-semibold opacity-90">
              <span>{liveFor(room.started_at, lang)}</span>
              <span>·</span>
              {room.visibility === "private" ? <Lock className="h-3 w-3" /> : <Globe2 className="h-3 w-3" />}
            </div>
            <div className="mt-1 line-clamp-2 text-base font-extrabold leading-snug tracking-tight">{room.title}</div>
          </div>
        </div>
      </Link>
      <div className="flex items-center gap-3 px-4 py-3">
        <Link to="/voice/$id" params={{ id: room.id }} className="flex min-w-0 flex-1 items-center gap-2.5">
          {host?.avatar_url ? (
            <img src={host.avatar_url} alt="" className="h-9 w-9 shrink-0 rounded-full border border-border object-cover" />
          ) : (
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-xs font-bold">
              {(host?.display_name ?? "?").slice(0, 1).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1 text-xs font-bold">
              <span className="truncate">{host?.display_name ?? tx("Host")}</span>
              <VoiceUserBadge userId={room.host_id} />
            </div>
            <span className="block text-[0.68rem] text-muted-foreground tabular-nums">{compact(host?.followers ?? 0)} {tx("Followers")}</span>
          </div>
        </Link>
        {!isSelf && (
          <button onClick={onFollow} className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-bold transition ${following ? "border border-border bg-muted/60 text-muted-foreground hover:text-foreground" : "bg-primary text-primary-foreground shadow-xs hover:brightness-110"}`}>
            {following ? <UserCheck className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
            {following ? tx("Following") : tx("Follow")}
          </button>
        )}
      </div>
    </div>
  );
}

