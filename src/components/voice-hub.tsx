import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Lock, Globe2, Users, Plus, Radio, UserPlus, UserCheck, Link2, Disc3, Search, Send, UserRound, Heart, Settings } from "lucide-react";
import { VoiceReplays } from "@/components/voice-replays";
import { VoicePeople, VoiceUserBadge } from "@/components/voice-people";
import { VoiceCreateDialog } from "@/components/voice-create-dialog";
import { AppShell, EmptyState, SectionHeader } from "@/components/app-shell";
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

export function VoiceHub({ section = "live", code, match }: { section?: "live" | "recordings" | "search" | "messages" | "profile"; code?: string; match?: string }) {
  const { user } = useAuth();
  const { lang } = useI18n();
  const tx = useTx();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(!!match);
  const [joinCode, setJoinCode] = useState(code ?? "");
  const [codeError, setCodeError] = useState<string | null>(null);
  const suspension = useMySuspension(user?.id);
  const label = (en: string, ar: string) => lang === "ar" ? ar : en;
  const profile = useQuery({ queryKey: ["voice-my-profile", user?.id], enabled: !!user, queryFn: async () => {
    if (!user) return null;
    const { data, error } = await supabase.rpc("public_profile", { _id: user.id });
    if (error) throw error;
    return data?.[0] ?? null;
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
        <Button variant="ghost" size="icon" aria-label={label("Start a room", "ابدأ غرفة")} onClick={() => user ? (suspension.data ? setCodeError(tx(suspensionMessage(suspension.data))) : setCreating(true)) : navigate({ to: "/auth" })}><Plus className="h-7 w-7" strokeWidth={1.6} /></Button>
        <h1 className="text-xl font-black">MaScores <span className="font-normal">{label("Voice", "صوت")}</span></h1>
        {user ? <SocialActivityButton /> : <Button asChild variant="ghost" size="icon"><Link to="/auth" aria-label={label("Sign in", "تسجيل الدخول")}><Heart className="h-6 w-6" /></Link></Button>}
      </header>
      {section === "live" && <>
        <div className="flex gap-5 overflow-x-auto border-b border-border py-5" data-no-gesture>
          <Button variant="ghost" onClick={() => user ? setCreating(true) : navigate({ to: "/auth" })} className="h-auto w-20 shrink-0 flex-col gap-2 rounded-none p-0">
            <span className="relative grid h-16 w-16 place-items-center rounded-full border-2 border-border bg-muted">{profile.data?.avatar_url ? <img src={profile.data.avatar_url} alt="" className="h-full w-full rounded-full object-cover" /> : <UserRound className="h-7 w-7 text-muted-foreground" />}<span className="absolute -bottom-1 -end-1 grid h-6 w-6 place-items-center rounded-full border-2 border-background bg-primary text-primary-foreground"><Plus className="h-4 w-4" /></span></span>
            <span className="text-xs font-semibold">{label("Your room", "غرفتك")}</span>
          </Button>
          {(rooms.data?.list ?? []).map(room => { const host = rooms.data?.hosts[room.host_id]; return <Link key={room.id} to="/voice/$id" params={{ id: room.id }} className="flex w-20 shrink-0 flex-col items-center gap-2"><span className="relative rounded-full border-2 border-primary p-1"><span className="grid h-14 w-14 place-items-center overflow-hidden rounded-full bg-muted">{host?.avatar_url ? <img src={host.avatar_url} alt="" className="h-full w-full object-cover" /> : <UserRound className="h-6 w-6 text-muted-foreground" />}</span><span className="absolute -bottom-1 start-1/2 -translate-x-1/2 rounded-full bg-destructive px-2 py-0.5 text-[9px] font-bold text-destructive-foreground">{label("LIVE", "مباشر")}</span></span><span className="w-full truncate text-center text-xs font-semibold">{host?.display_name ?? room.title}</span></Link>; })}
        </div>
        <div className="flex items-center gap-3 border-b border-border py-4">
          <Radio className="h-5 w-5 shrink-0 text-primary" />
          <h2 className="me-auto text-sm font-bold">{label("Live rooms", "الغرف المباشرة")}</h2>
          <form className="flex min-w-0 items-center gap-1" onSubmit={event => { event.preventDefault(); void openCode(joinCode); }}><input aria-label={label("Invite code", "رمز الدعوة")} placeholder={label("Invite code", "رمز الدعوة")} autoCorrect="off" autoCapitalize="none" spellCheck={false} value={joinCode} onChange={event => setJoinCode(event.target.value)} className="w-28 rounded-lg bg-muted px-3 py-2 text-base outline-none" /><Button type="submit" variant="ghost" size="icon" aria-label={label("Join by code", "دخول بالرمز")}><Link2 className="h-5 w-5" /></Button></form>
        </div>
      </>}
      {codeError && <p role="alert" className="py-3 text-sm text-destructive">{codeError}</p>}
      {section === "search" && <section className="pt-6"><h2 className="mb-4 text-xl font-bold">{label("Search", "بحث")}</h2><VoicePeople /></section>}
      {section === "messages" && <><h2 className="mt-6 text-xl font-bold">{label("Messages", "الرسائل")}</h2><VoiceMessages /></>}
      {section === "profile" && <section className="pt-6">
        {user ? <><div className="flex items-center gap-5"><span className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-full border border-border bg-muted">{profile.data?.avatar_url ? <img src={profile.data.avatar_url} alt="" className="h-full w-full object-cover" /> : <UserRound className="h-9 w-9 text-muted-foreground" />}</span><div className="min-w-0 flex-1"><p className="truncate text-xl font-bold">{profile.data?.display_name ?? profile.data?.username ?? label("My profile", "ملفي الشخصي")}</p><p className="truncate text-sm text-muted-foreground">{profile.data?.username ? `@${profile.data.username}` : ""}</p><div className="mt-3 flex gap-5 text-xs"><span><b>{Number(profile.data?.followers ?? 0)}</b> {label("Followers", "متابع")}</span><span><b>{Number(profile.data?.following ?? 0)}</b> {label("Following", "يتابع")}</span></div></div></div><div className="mt-5 flex gap-2">{profile.data?.username && <Button asChild variant="outline" className="flex-1"><Link to="/u/$username" params={{ username: profile.data.username }}>{label("View profile", "عرض الملف الشخصي")}</Link></Button>}<Button asChild variant="secondary" className="flex-1"><Link to="/settings"><Settings className="me-2 h-4 w-4" />{label("Edit profile", "تعديل الملف")}</Link></Button></div><h2 className="mb-4 mt-8 text-base font-bold">{label("Your recordings", "تسجيلاتك")}</h2><VoiceReplays mine /></> : <div className="py-16 text-center"><UserRound className="mx-auto mb-4 h-10 w-10 text-muted-foreground" /><Button asChild><Link to="/auth">{label("Sign in to view your profile", "سجل الدخول لعرض ملفك")}</Link></Button></div>}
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
      <nav aria-label={label("Voice navigation", "تنقل الصوت")} data-no-gesture className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-[max(0.75rem,var(--sa-bottom))] backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-xl items-center justify-around" dir={lang === "ar" ? "rtl" : "ltr"}>
          {([{ to: "/voice", key: "live", icon: Radio, en: "Live", ar: "مباشر" }, { to: "/voice/recordings", key: "recordings", icon: Disc3, en: "Recordings", ar: "التسجيلات" }, { to: "/voice/messages", key: "messages", icon: Send, en: "Messages", ar: "الرسائل" }, { to: "/voice/search", key: "search", icon: Search, en: "Search", ar: "بحث" }, { to: "/voice/profile", key: "profile", icon: UserRound, en: "Profile", ar: "حسابي" }] as const).map(item => <Link key={item.key} to={item.to} aria-current={section === item.key ? "page" : undefined} className={`flex h-14 w-16 flex-col items-center justify-center gap-1 text-[10px] ${section === item.key ? "text-foreground" : "text-muted-foreground"}`}><item.icon className="h-6 w-6" strokeWidth={section === item.key ? 2.5 : 1.7} />{label(item.en, item.ar)}</Link>)}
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

