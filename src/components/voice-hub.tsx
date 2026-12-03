import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Lock, Globe2, Users, Plus, Radio, UserPlus, UserCheck, Link2, PlaySquare, Search, Send, UserRound, Heart, Settings, BadgeCheck, Grid3X3, Repeat2 } from "lucide-react";
import { VoiceReplays } from "@/components/voice-replays";
import { VoiceBadge, VoicePeople, VoiceUserBadge } from "@/components/voice-people";
import { VoiceCreateDialog } from "@/components/voice-create-dialog";
import { AppShell, BackButton, EmptyState, SectionHeader } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { VoiceMessages } from "@/components/voice-messages";
import { SocialActivityButton } from "@/components/social-activity";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { useCompact, useTx } from "@/lib/auto-translate";
import { extractInviteCode, isValidInviteCode, voiceProfiles, liveFor, roomCover, type VoiceHost, type VoiceRoom } from "@/lib/voice";
import { suspensionMessage, useMySuspension } from "@/lib/suspension";

type RoomWithCount = VoiceRoom & { listeners: number };

export function VoiceHub({ section = "live", code, match, messageTo }: { section?: "live" | "recordings" | "search" | "messages" | "profile"; code?: string; match?: string; messageTo?: string }) {
  const { user } = useAuth();
  const { lang } = useI18n();
  const tx = useTx();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(!!match);
  const [joinCode, setJoinCode] = useState(code ?? "");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [profileTab, setProfileTab] = useState<"recordings" | "reposts">("recordings");
  const suspension = useMySuspension(user?.id);
  const label = (en: string, ar: string) => lang === "ar" ? ar : en;
  const profile = useQuery({ queryKey: ["voice-my-profile", user?.id], enabled: !!user, queryFn: async () => {
    if (!user) return null;
    const { data, error } = await supabase.rpc("public_profile", { _id: user.id });
    if (error) throw error;
    return data?.[0] ?? null;
  }});
  const mySocial = useQuery({ queryKey: ["voice-my-social", profile.data?.username, user?.id], enabled: !!user && !!profile.data?.username, queryFn: async () => {
    const { data, error } = await supabase.rpc("social_profile", { _username: profile.data!.username! });
    if (error) throw error;
    return data as { recordings?: number; followers?: number | null; following?: number | null; badge?: string | null; bio?: string | null; is_public?: boolean } | null;
  }});
  const unreadDm = useQuery({ queryKey: ["voice-dm-unread", user?.id], enabled: !!user, refetchInterval: 30000, queryFn: async () => {
    if (!user) return 0;
    const { count } = await supabase.from("voice_direct_messages").select("id", { count: "exact", head: true }).eq("recipient_id", user.id).is("read_at", null);
    return count ?? 0;
  }});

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
      if (!user) return [];
      const { data } = await supabase.from("profile_follows").select("following_id").eq("follower_id", user.id);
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
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 bg-background" />
      <div className="relative mx-auto max-w-3xl" dir={lang === "ar" ? "rtl" : "ltr"}>
      <header className="flex h-14 items-center justify-between border-b border-border pb-3">
        <div className="flex items-center gap-0.5">
          <BackButton iconOnly />
          <Button variant="ghost" size="icon" aria-label={label("Start a room", "ابدأ غرفة")} onClick={() => user ? (suspension.data ? setCodeError(tx(suspensionMessage(suspension.data))) : setCreating(true)) : navigate({ to: "/auth" })}><Plus className="h-6 w-6" strokeWidth={1.8} /></Button>
        </div>
        <h1 className="text-xl font-black tracking-tight">MaScores <span className="font-normal">{label("Voice", "صوت")}</span></h1>
        {user ? <SocialActivityButton /> : <Button asChild variant="ghost" size="icon"><Link to="/auth" aria-label={label("Sign in", "تسجيل الدخول")}><Heart className="h-6 w-6" /></Link></Button>}
      </header>
      {section === "live" && <>
        <div className="flex gap-5 overflow-x-auto border-b border-border py-5" data-no-gesture>
          <Button variant="ghost" onClick={() => user ? setCreating(true) : navigate({ to: "/auth" })} className="h-auto w-20 shrink-0 flex-col gap-2 rounded-none p-0">
            <span className="relative grid h-16 w-16 place-items-center rounded-full border-2 border-border bg-muted"><UserRound className="h-7 w-7 text-muted-foreground" />{profile.data?.avatar_url && <img src={profile.data.avatar_url} alt="" onError={event => { event.currentTarget.hidden = true; }} className="absolute inset-0 h-full w-full rounded-full object-cover" />}<span className="absolute -bottom-1 -end-1 z-10 grid h-6 w-6 place-items-center rounded-full border-2 border-background bg-primary text-primary-foreground"><Plus className="h-4 w-4" /></span></span>
            <span className="text-xs font-semibold">{label("Your room", "غرفتك")}</span>
          </Button>
          {(rooms.data?.list ?? []).map(room => { const host = rooms.data?.hosts[room.host_id]; return <Link key={room.id} to="/voice/$id" params={{ id: room.id }} className="flex w-20 shrink-0 flex-col items-center gap-2"><span className="relative rounded-full border-2 border-primary p-1"><span className="relative grid h-14 w-14 place-items-center overflow-hidden rounded-full bg-muted"><UserRound className="h-6 w-6 text-muted-foreground" />{host?.avatar_url && <img src={host.avatar_url} alt="" onError={event => { event.currentTarget.hidden = true; }} className="absolute inset-0 h-full w-full object-cover" />}</span><span className="absolute -bottom-1 start-1/2 -translate-x-1/2 rounded-full bg-destructive px-2 py-0.5 text-[9px] font-bold text-destructive-foreground">{label("LIVE", "مباشر")}</span></span><span className="w-full truncate text-center text-xs font-semibold">{host?.display_name ?? room.title}</span></Link>; })}
        </div>
        <div className="flex items-center gap-3 border-b border-border py-4">
          <Radio className="h-5 w-5 shrink-0 text-primary" />
          <h2 className="me-auto text-sm font-bold">{label("Live rooms", "الغرف المباشرة")}</h2>
          <form className="flex min-w-0 items-center gap-1" onSubmit={event => { event.preventDefault(); void openCode(joinCode); }}><input aria-label={label("Invite code", "رمز الدعوة")} placeholder={label("Invite code", "رمز الدعوة")} autoCorrect="off" autoCapitalize="none" spellCheck={false} value={joinCode} onChange={event => setJoinCode(event.target.value)} className="w-28 rounded-lg bg-muted px-3 py-2 text-base outline-none" /><Button type="submit" variant="ghost" size="icon" aria-label={label("Join by code", "دخول بالرمز")}><Link2 className="h-5 w-5" /></Button></form>
        </div>
      </>}
      {codeError && <p role="alert" className="py-3 text-sm text-destructive">{codeError}</p>}
      {section === "search" && <section className="pt-6"><h2 className="mb-4 text-xl font-bold">{label("Search", "بحث")}</h2><VoicePeople alwaysOpen /></section>}
      {section === "messages" && <><h2 className="mt-6 text-xl font-bold">{label("Messages", "الرسائل")}</h2><VoiceMessages initialPeer={messageTo} /></>}
      {section === "profile" && <section className="pt-6">
        {user ? <>
          {profile.data?.username && (
            <div className="mb-4 flex items-center gap-1.5">
              <h2 className="min-w-0 break-words text-lg font-extrabold tracking-tight">{profile.data.username}</h2>
              <VoiceBadge badge={mySocial.data?.badge} />
            </div>
          )}
          <div className="grid grid-cols-[80px_minmax(0,1fr)] items-center gap-5">
            <span className="relative grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-primary/25 bg-muted"><UserRound className="h-9 w-9 text-muted-foreground" />{profile.data?.avatar_url && <img src={profile.data.avatar_url} alt="" onError={event => { event.currentTarget.hidden = true; }} className="absolute inset-0 h-full w-full object-cover" />}</span>
            <div className="grid min-w-0 grid-cols-3 gap-1 text-center">
              <div className="flex h-16 min-w-0 flex-col items-center justify-center gap-1"><span className="block w-full text-center text-lg font-bold leading-6 tabular-nums">{Number(mySocial.data?.recordings ?? 0)}</span><span className="block w-full text-center text-xs font-normal leading-4 text-muted-foreground">{label("recordings", "تسجيلات")}</span></div>
              <div className="flex h-16 min-w-0 flex-col items-center justify-center gap-1"><span className="block w-full text-center text-lg font-bold leading-6 tabular-nums">{Number(profile.data?.followers ?? 0)}</span><span className="block w-full text-center text-xs font-normal leading-4 text-muted-foreground">{label("followers", "متابعون")}</span></div>
              <div className="flex h-16 min-w-0 flex-col items-center justify-center gap-1"><span className="block w-full text-center text-lg font-bold leading-6 tabular-nums">{Number(profile.data?.following ?? 0)}</span><span className="block w-full text-center text-xs font-normal leading-4 text-muted-foreground">{label("following", "يتابع")}</span></div>
            </div>
          </div>
          <div className="mt-4">
            <p className="min-w-0 break-words text-base font-bold [overflow-wrap:anywhere]">{profile.data?.display_name ?? profile.data?.username ?? label("My profile", "ملفي الشخصي")}</p>
            {profile.data?.bio && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-foreground/90">{profile.data.bio}</p>}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button asChild variant="secondary" className="h-10 flex-1 rounded-xl font-semibold"><Link to="/settings"><Settings className="h-4 w-4" />{label("Edit profile", "تعديل الملف")}</Link></Button>
            {profile.data?.username && <Button asChild variant="outline" className="h-10 flex-1 rounded-xl font-semibold"><Link to="/u/$username" params={{ username: profile.data.username }}>{label("View profile", "عرض الملف")}</Link></Button>}
            <Button asChild variant="outline" size="icon" aria-label={label("Verification", "التوثيق")} className="h-10 w-10 shrink-0 rounded-xl"><Link to="/verify"><BadgeCheck className="h-4 w-4 text-primary" /></Link></Button>
          </div>
          <div className="mb-4 mt-6 grid grid-cols-2 gap-1 rounded-2xl border border-border/80 bg-muted/60 p-1" data-no-gesture>
            <button type="button" onClick={() => setProfileTab("recordings")} className={`inline-flex h-10 items-center justify-center gap-2 rounded-xl text-sm font-bold transition ${profileTab === "recordings" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}><Grid3X3 className={`h-4 w-4 ${profileTab === "recordings" ? "text-primary" : ""}`} />{label("Recordings", "التسجيلات")}</button>
            <button type="button" onClick={() => setProfileTab("reposts")} className={`inline-flex h-10 items-center justify-center gap-2 rounded-xl text-sm font-bold transition ${profileTab === "reposts" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}><Repeat2 className={`h-4 w-4 ${profileTab === "reposts" ? "text-primary" : ""}`} />{label("Reposts", "إعادة النشر")}</button>
          </div>
          <VoiceReplays mine={profileTab === "recordings"} hostId={profileTab === "reposts" ? user.id : undefined} reposts={profileTab === "reposts"} />
        </> : <div className="py-16 text-center"><UserRound className="mx-auto mb-4 h-10 w-10 text-muted-foreground" /><Button asChild><Link to="/auth">{label("Sign in to view your profile", "سجل الدخول لعرض ملفك")}</Link></Button></div>}
      </section>}
      {section === "live" && <>
      {followed.length > 0 && (
        <section className="mt-6">
          <SectionHeader title={tx("From people you follow")} />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 sm:gap-5">
            {followed.map((room) => <RoomCard key={room.id} room={room} host={rooms.data?.hosts[room.host_id]} lang={lang} following onFollow={() => toggleFollow(room.host_id)} isSelf={room.host_id === user?.id} />)}
          </div>
        </section>
      )}

      <section className="mt-6">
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


      </>}
      {section === "recordings" && <section className="mt-5"><h2 className="mb-4 text-xl font-bold">{label("Recordings", "التسجيلات")}</h2><VoiceReplays publicOnly feed limit={60} /></section>}
      </div>
      <nav aria-label={label("Voice navigation", "تنقل الصوت")} data-no-gesture className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(0.75rem,var(--sa-bottom))]">
        <div className="pointer-events-auto mx-auto flex h-14 max-w-md items-center justify-around rounded-full border border-border/80 bg-card/95 px-2 shadow-lg backdrop-blur-md" dir={lang === "ar" ? "rtl" : "ltr"}>
          {([{ to: "/voice", key: "live", icon: Radio, en: "Live", ar: "مباشر" }, { to: "/voice/recordings", key: "recordings", icon: PlaySquare, en: "Recordings", ar: "التسجيلات" }, { to: "/voice/messages", key: "messages", icon: Send, en: "Messages", ar: "الرسائل" }, { to: "/voice/search", key: "search", icon: Search, en: "Search", ar: "بحث" }, { to: "/voice/profile", key: "profile", icon: UserRound, en: "Profile", ar: "حسابي" }] as const).map(item => {
            const active = section === item.key;
            return (
              <Link key={item.key} to={item.to} aria-label={label(item.en, item.ar)} aria-current={active ? "page" : undefined} className={`relative flex h-11 w-14 items-center justify-center rounded-full transition ${active ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
                {item.key === "profile" && profile.data?.avatar_url ? (
                  <span className={`relative grid h-7 w-7 place-items-center overflow-hidden rounded-full border-2 bg-muted ${active ? "border-foreground" : "border-border"}`}>
                    <UserRound className="h-4 w-4 text-muted-foreground" />
                    <img src={profile.data.avatar_url} alt="" onError={event => { event.currentTarget.hidden = true; }} className="absolute inset-0 h-full w-full object-cover" />
                  </span>
                ) : (
                  <item.icon className="h-6 w-6" strokeWidth={active ? 2.4 : 1.7} />
                )}
                {item.key === "messages" && (unreadDm.data ?? 0) > 0 && (
                  <span className="absolute end-3 top-2 h-2 w-2 rounded-full bg-destructive ring-2 ring-card" />
                )}
              </Link>
            );
          })}
        </div>
      </nav>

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
    <div className="group overflow-hidden rounded-lg border border-border/80 bg-card shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md">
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
          <Button onClick={onFollow} className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-bold transition ${following ? "border border-border bg-muted/60 text-muted-foreground hover:text-foreground" : "bg-primary text-primary-foreground shadow-xs hover:brightness-110"}`}>
            {following ? <UserCheck className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
            {following ? tx("Following") : tx("Follow")}
          </Button>
        )}
      </div>
    </div>
  );
}

