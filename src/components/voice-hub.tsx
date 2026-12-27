import { SocialProfileView } from "@/components/social-profile-view";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Capacitor } from "@capacitor/core";
import { Loader2, Lock, Globe2, Users, Radio, Link2, PlaySquare, Search, Send, UserRound, Heart, Settings, BadgeCheck, Grid3X3, Repeat2, Mic, KeyRound, UserPlus, UserCheck } from "lucide-react";
import { VoiceReplays } from "@/components/voice-replays";
import { VoiceBadge, VoicePeople, VoiceUserBadge } from "@/components/voice-people";
import { VoiceCreateDialog } from "@/components/voice-create-dialog";
import { AppShell, BackButton, EmptyState, SectionHeader, SwipeTabGroup, SwipeTabPanels, SwipeTabs } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { VoiceMessages } from "@/components/voice-messages";
import { SocialActivityButton } from "@/components/social-activity";
import { GlassTabBar } from "@/components/glass-tab-bar";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { useCompact, useTx } from "@/lib/auto-translate";
import { extractInviteCode, isValidInviteCode, voiceProfiles, liveFor, roomCover, type VoiceHost, type VoiceRoom } from "@/lib/voice";
import { shouldHideVoiceHubNav } from "@/lib/voice-room-state";
import { suspensionMessage, useMySuspension } from "@/lib/suspension";
import { isNativeApp, shouldUseIOSGlass } from "@/lib/native-notify";
import { useNativeTabBar } from "@/lib/native-tab-bar";

type RoomWithCount = VoiceRoom & { listeners: number };
export type VoiceSection = "live" | "recordings" | "search" | "messages" | "profile";

const VOICE_NAV = [
  { to: "/voice", key: "live", icon: Radio, sf: "dot.radiowaves.left.and.right", en: "Live", ar: "مباشر" },
  { to: "/voice/recordings", key: "recordings", icon: PlaySquare, sf: "play.rectangle.fill", en: "Recordings", ar: "التسجيلات" },
  { to: "/voice/messages", key: "messages", icon: Send, sf: "paperplane.fill", en: "Messages", ar: "الرسائل" },
  { to: "/voice/search", key: "search", icon: Search, sf: "magnifyingglass", en: "Search", ar: "بحث" },
  { to: "/voice/profile", key: "profile", icon: UserRound, sf: "person.fill", en: "Profile", ar: "حسابي" },
] as const;

/** One persistent Voice navigator: bottom tabs on phones and a desktop side dock. */
export function VoiceNavigation({ section, hidden = false }: { section: VoiceSection; hidden?: boolean }) {
  const { user } = useAuth();
  const { lang } = useI18n();
  const navigate = useNavigate();
  const [mounted, setMounted] = useState(false);
  const [nativeApp, setNativeApp] = useState(false);
  const [iosGlass, setIosGlass] = useState(false);
  const label = (en: string, ar: string) => lang === "ar" ? ar : en;
  useEffect(() => {
    setMounted(true);
    const native = isNativeApp();
    setNativeApp(native);
    setIosGlass(shouldUseIOSGlass(native, Capacitor.getPlatform(), navigator.userAgent));
  }, []);
  const activeIndex = Math.max(0, VOICE_NAV.findIndex((item) => item.key === section));
  const systemBar = useNativeTabBar({
    enabled: mounted && nativeApp,
    visible: mounted && !hidden,
    items: VOICE_NAV.map((item) => ({ title: label(item.en, item.ar), icon: item.sf })),
    selected: activeIndex,
    rtl: lang === "ar",
    onSelect: (index, reselect) => {
      const item = VOICE_NAV[index];
      if (!item) return;
      if (reselect) window.scrollTo({ top: 0, behavior: "smooth" });
      else { window.scrollTo(0, 0); void navigate({ to: item.to }); }
    },
  });
  const unreadDm = useQuery({ queryKey: ["voice-dm-unread", user?.id], enabled: !!user, refetchInterval: 30000, queryFn: async () => {
    if (!user) return 0;
    const { count } = await supabase.from("voice_direct_messages").select("id", { count: "exact", head: true }).eq("recipient_id", user.id).is("read_at", null);
    return count ?? 0;
  } });
  if (!mounted || hidden || systemBar) return null;
  const navigation = <nav aria-label={label("Voice navigation", "تنقل الصوت")} data-no-gesture className={iosGlass ? "pointer-events-none fixed inset-x-0 bottom-0 z-50 px-4 pb-[max(0.75rem,var(--sa-bottom))]" : "fixed inset-x-0 bottom-0 z-50 border-t border-border/70 bg-background/95 pb-[var(--sa-bottom)] backdrop-blur-xl md:inset-x-auto md:bottom-auto md:start-5 md:top-1/2 md:w-24 md:-translate-y-1/2 md:rounded-[2rem] md:border md:bg-card/90 md:p-2 md:shadow-xl"}>
    {iosGlass ? <GlassTabBar items={VOICE_NAV.map((item) => ({ to: item.to, labelKey: item.key, icon: item.icon }))} activeIndex={activeIndex} label={(key) => { const item = VOICE_NAV.find((entry) => entry.key === key); return item ? label(item.en, item.ar) : key; }} onReselect={() => window.scrollTo({ top: 0, behavior: "smooth" })} /> : <div dir={lang === "ar" ? "rtl" : "ltr"} className="mx-auto flex h-16 max-w-lg items-stretch justify-around px-1 md:h-auto md:max-w-none md:flex-col md:gap-1 md:p-0">{VOICE_NAV.map((item) => {
      const active = section === item.key;
      return <Link key={item.key} to={item.to} aria-label={label(item.en, item.ar)} aria-current={active ? "page" : undefined} className={`relative flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[0.6rem] font-semibold transition md:h-16 md:w-full md:flex-none md:rounded-2xl ${active ? "text-primary md:bg-primary/10" : "text-muted-foreground hover:text-foreground md:hover:bg-muted"}`}><item.icon className="h-5 w-5" strokeWidth={active ? 2.4 : 1.8} /><span className="truncate">{label(item.en, item.ar)}</span>{item.key === "messages" && (unreadDm.data ?? 0) > 0 && <span className="absolute end-2 top-1.5 h-2 w-2 rounded-full bg-destructive ring-2 ring-background" />}</Link>;
    })}</div>}
  </nav>;
  return createPortal(navigation, document.body);
}

export function VoiceHub({ section = "live", code, match, messageTo, recording }: { section?: VoiceSection; code?: string; match?: string; messageTo?: string; recording?: string }) {
  const { user } = useAuth();
  const { lang } = useI18n();
  const tx = useTx();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(!!match);
  const [createVisibility, setCreateVisibility] = useState<"public" | "private">("public");
  const [joinCode, setJoinCode] = useState(code ?? "");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [profileTab, setProfileTab] = useState<"recordings" | "reposts">("recordings");
  const [inConversation, setInConversation] = useState(Boolean(section === "messages" && messageTo && messageTo !== user?.id));
  const suspension = useMySuspension(user?.id);
  const label = (en: string, ar: string) => lang === "ar" ? ar : en;
  useEffect(() => { if (section !== "messages") setInConversation(false); }, [section]);

  const profile = useQuery({ queryKey: ["voice-my-profile", user?.id], enabled: !!user, queryFn: async () => {
    if (!user) return null;
    const { data, error } = await supabase.rpc("public_profile", { _id: user.id });
    if (error) throw error;
    return data?.[0] ?? null;
  } });
  const mySocial = useQuery({ queryKey: ["voice-my-social", profile.data?.username, user?.id], enabled: !!user && !!profile.data?.username, queryFn: async () => {
    const { data, error } = await supabase.rpc("social_profile", { _username: profile.data!.username! });
    if (error) throw error;
    return data as { recordings?: number; followers?: number | null; following?: number | null; badge?: string | null; bio?: string | null; is_public?: boolean } | null;
  } });
  const rooms = useQuery({
    queryKey: ["voice-rooms"], refetchInterval: 20000,
    queryFn: async () => {
      const { data } = await supabase.from("voice_rooms").select("id, host_id, title, description, photo_url, visibility, invite_code, status, started_at, ended_at").eq("status", "live").eq("room_kind", "room").order("started_at", { ascending: false }).limit(60);
      const list = (data ?? []) as unknown as VoiceRoom[];
      if (list.length === 0) return { list: [] as RoomWithCount[], hosts: {} as Record<string, VoiceHost> };
      const [{ data: hostRows }, { data: counts }] = await Promise.all([
        supabase.rpc("voice_host_profiles", { _ids: list.map((room) => room.host_id) }),
        supabase.from("voice_room_participants").select("room_id").in("room_id", list.map((room) => room.id)).is("left_at", null),
      ]);
      const names = new Map((await voiceProfiles(list.map((room) => room.host_id))).map((person) => [person.id, person]));
      const hosts: Record<string, VoiceHost> = {};
      ((hostRows ?? []) as VoiceHost[]).forEach((host) => { hosts[host.id] = { ...host, ...names.get(host.id), followers: Number(host.followers ?? 0) }; });
      const tally: Record<string, number> = {};
      ((counts ?? []) as { room_id: string }[]).forEach((row) => { tally[row.room_id] = (tally[row.room_id] ?? 0) + 1; });
      const withCounts: RoomWithCount[] = list.map((room) => ({ ...room, listeners: tally[room.id] ?? 0 }));
      withCounts.sort((a, b) => (hosts[b.host_id]?.followers ?? 0) - (hosts[a.host_id]?.followers ?? 0) || b.listeners - a.listeners);
      return { list: withCounts, hosts };
    },
  });
  const following = useQuery({ enabled: !!user, queryKey: ["voice-following", user?.id], queryFn: async () => {
    if (!user) return [];
    const { data } = await supabase.from("profile_follows").select("following_id").eq("follower_id", user.id);
    return ((data ?? []) as { following_id: string }[]).map((row) => row.following_id);
  } });

  const toggleFollow = async (hostId: string) => {
    if (!user) { void navigate({ to: "/auth" }); return; }
    if ((following.data ?? []).includes(hostId)) await supabase.from("profile_follows").delete().eq("follower_id", user.id).eq("following_id", hostId);
    else await supabase.from("profile_follows").insert({ follower_id: user.id, following_id: hostId });
    await qc.invalidateQueries({ queryKey: ["voice-following"] });
  };
  const openCode = async (value: string) => {
    const normalized = extractInviteCode(value);
    if (!isValidInviteCode(normalized)) { setCodeError(lang === "ar" ? "رمز الدعوة غير مكتمل (6 أحرف على الأقل)." : tx("That invite code looks too short.")); return; }
    setCodeError(null);
    const { data, error } = await supabase.rpc("voice_room_by_code", { _code: normalized });
    if (error) { setCodeError(tx("Could not verify that invite code. Please try again.")); return; }
    const room = ((data ?? []) as { id: string; status: string }[])[0];
    if (!room) { setCodeError(tx("No room matches that invite code.")); return; }
    if (room.status === "ended") { setCodeError(lang === "ar" ? "انتهت هذه الغرفة الصوتية بالفعل." : tx("This room has already ended.")); return; }
    void navigate({ to: "/voice/$id", params: { id: room.id }, search: { code: normalized } });
  };
  useEffect(() => { if (code) void openCode(code); }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  const openCreate = (visibility: "public" | "private") => {
    if (!user) { void navigate({ to: "/auth" }); return; }
    if (suspension.data) { setCodeError(tx(suspensionMessage(suspension.data))); return; }
    setCreateVisibility(visibility); setCreating(true);
  };

  const hideVoiceNav = shouldHideVoiceHubNav({ creating, section, inConversation });

  // One profile: the Voice profile tab embeds the same editable profile as /u/$username, keeping Voice navigation.
  const myUsername = profile.data?.username;
  return <AppShell suppressNativeTabBar>
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 bg-background" />
    <div className={`relative mx-auto max-w-3xl ${hideVoiceNav ? "pb-2" : "pb-24"}`} dir={lang === "ar" ? "rtl" : "ltr"}>
      <header className="flex h-14 items-center justify-between border-b border-border pb-3">
        <BackButton iconOnly to="/" />
        <div className="text-center"><h1 className={`inline-flex items-center gap-1.5 text-xl font-black tracking-tight ${section === "live" ? "mas-voice-title" : ""}`}>MaScores <span className="font-normal">{label("Voice", "صوت")}</span>{section === "live" && <span aria-hidden="true" className="mas-voice-wave flex h-5 items-center gap-[3px] text-primary">{[7, 12, 18, 12, 7].map((height, index) => <span key={index} className="w-[3px] rounded-full bg-current" style={{ height, animationDelay: `${index * 20}ms` }} />)}</span>}</h1><p className="text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground">{label("Football, together", "كرة القدم تجمعنا")}</p></div>
        {user ? <SocialActivityButton /> : <Button asChild variant="ghost" size="icon"><Link to="/auth" aria-label={label("Sign in", "تسجيل الدخول")}><Heart className="h-6 w-6" /></Link></Button>}
      </header>

      {section === "live" && <>
        <section className="mt-5 grid grid-cols-2 gap-3">
          <button type="button" onClick={() => openCreate("public")} className="group relative overflow-hidden rounded-3xl border border-primary/25 bg-primary/10 p-4 text-start shadow-xs transition hover:border-primary/50 hover:bg-primary/15"><span className="grid h-10 w-10 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-sm"><Globe2 className="h-5 w-5" /></span><span className="mt-4 block text-sm font-black">{label("Create public room", "إنشاء غرفة عامة")}</span><span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{label("Open the conversation to every fan", "افتح النقاش لجميع المشجعين")}</span><Radio className="absolute -bottom-5 -end-4 h-20 w-20 text-primary/8" /></button>
          <button type="button" onClick={() => openCreate("private")} className="group relative overflow-hidden rounded-3xl border border-border/80 bg-card p-4 text-start shadow-xs transition hover:border-primary/40 hover:shadow-md"><span className="grid h-10 w-10 place-items-center rounded-2xl bg-foreground text-background shadow-sm"><Lock className="h-5 w-5" /></span><span className="mt-4 block text-sm font-black">{label("Create private room", "إنشاء غرفة خاصة")}</span><span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{label("Invite only the people you choose", "ادعُ فقط الأشخاص الذين تختارهم")}</span><KeyRound className="absolute -bottom-5 -end-4 h-20 w-20 text-foreground/5" /></button>
        </section>
        <form className="mt-4 flex items-center gap-2 rounded-2xl border border-border/80 bg-card p-2 shadow-xs" onSubmit={(event) => { event.preventDefault(); void openCode(joinCode); }}><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground"><Link2 className="h-4 w-4" /></span><input aria-label={label("Invite code", "رمز الدعوة")} placeholder={label("Enter a private-room invite code", "أدخل رمز دعوة الغرفة الخاصة")} autoCorrect="off" autoCapitalize="characters" spellCheck={false} value={joinCode} onChange={(event) => setJoinCode(event.target.value)} className="h-10 min-w-0 flex-1 bg-transparent text-base outline-none" /><Button type="submit" variant="secondary" className="rounded-xl">{label("Join", "دخول")}</Button></form>
      </>}
      {codeError && <p role="alert" className="mt-3 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{codeError}</p>}
      {section === "search" && <section className="pt-6"><h2 className="mb-4 text-xl font-bold">{label("Search", "بحث")}</h2><VoicePeople alwaysOpen /></section>}
      {section === "messages" && <>{!inConversation && <h2 className="mt-6 text-xl font-bold">{label("Messages", "الرسائل")}</h2>}<VoiceMessages initialPeer={messageTo} onConversationChange={setInConversation} /></>}
      {section === "profile" && user && myUsername && <section className="pt-6"><SocialProfileView username={myUsername} embedded /></section>}
      {section === "profile" && !(user && myUsername) && <section className="pt-6">
        {user ? <>
          <div className="overflow-hidden rounded-3xl border border-border/80 bg-card p-5 shadow-xs">
            <div className="flex items-center gap-4"><span className="relative grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-primary/25 bg-muted"><UserRound className="h-9 w-9 text-muted-foreground" />{profile.data?.avatar_url && <img src={profile.data.avatar_url} alt="" onError={(event) => { event.currentTarget.hidden = true; }} className="absolute inset-0 h-full w-full object-cover" />}</span><div className="min-w-0"><div className="flex items-center gap-1.5"><h2 className="min-w-0 break-words text-lg font-extrabold tracking-tight">{profile.data?.username ?? label("My profile", "ملفي")}</h2><VoiceBadge badge={mySocial.data?.badge} /></div><p className="mt-1 break-words text-sm text-muted-foreground">{profile.data?.display_name}</p></div></div>
            {profile.data?.bio && <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-relaxed">{profile.data.bio}</p>}
            <div className="mt-5 grid grid-cols-3 divide-x divide-border/70 rounded-2xl bg-muted/45 py-3 text-center rtl:divide-x-reverse"><div><span className="block text-lg font-black tabular-nums">{Number(mySocial.data?.recordings ?? 0)}</span><span className="text-xs text-muted-foreground">{label("Recordings", "تسجيلات")}</span></div><div><span className="block text-lg font-black tabular-nums">{Number(profile.data?.followers ?? 0)}</span><span className="text-xs text-muted-foreground">{label("Followers", "متابعون")}</span></div><div><span className="block text-lg font-black tabular-nums">{Number(profile.data?.following ?? 0)}</span><span className="text-xs text-muted-foreground">{label("Following", "يتابع")}</span></div></div>
            <div className="mt-4 flex gap-2"><Button asChild variant="secondary" className="h-11 flex-1 rounded-2xl font-semibold"><Link to="/settings"><Settings className="h-4 w-4" />{label("Edit profile", "تعديل الملف")}</Link></Button><Button asChild variant="outline" className="h-11 rounded-2xl font-semibold"><Link to="/verify"><BadgeCheck className="h-4 w-4 text-primary" />{label("Verification", "التوثيق")}</Link></Button></div>
          </div>
          <SwipeTabGroup tabs={["recordings", "reposts"] as const} value={profileTab} onChange={setProfileTab}>
            <SwipeTabs layout="grid" indicatorClassName="bg-primary" indicatorInset={20} className="mb-4 mt-6 grid-cols-2 border-b border-border">
              <button type="button" role="tab" aria-selected={profileTab === "recordings"} onClick={() => setProfileTab("recordings")} className={`inline-flex h-11 items-center justify-center gap-2 text-sm font-bold transition-colors duration-200 ${profileTab === "recordings" ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}><Grid3X3 className={`h-4 w-4 ${profileTab === "recordings" ? "text-primary" : ""}`} />{label("Recordings", "التسجيلات")}</button>
              <button type="button" role="tab" aria-selected={profileTab === "reposts"} onClick={() => setProfileTab("reposts")} className={`inline-flex h-11 items-center justify-center gap-2 text-sm font-bold transition-colors duration-200 ${profileTab === "reposts" ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}><Repeat2 className={`h-4 w-4 ${profileTab === "reposts" ? "text-primary" : ""}`} />{label("Reposts", "إعادة النشر")}</button>
            </SwipeTabs>
            <SwipeTabPanels
              renderPanel={(panelTab: "recordings" | "reposts", isActive: boolean) => (
                <VoiceReplays mine={panelTab === "recordings"} hostId={panelTab === "reposts" ? user.id : undefined} reposts={panelTab === "reposts"} focusId={isActive ? recording : undefined} />
              )}
            />
          </SwipeTabGroup>
        </> : <div className="py-16 text-center"><UserRound className="mx-auto mb-4 h-10 w-10 text-muted-foreground" /><Button asChild><Link to="/auth">{label("Sign in to view your profile", "سجل الدخول لعرض ملفك")}</Link></Button></div>}
      </section>}
      {section === "live" && <section className="mt-7"><SectionHeader title={tx("Live now")} action={<span className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground"><span className="h-2 w-2 animate-pulse rounded-full bg-destructive" />{rooms.data?.list.length ?? 0}</span>} />
        {rooms.isLoading && <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}
        {!rooms.isLoading && (rooms.data?.list.length ?? 0) === 0 && <div className="rounded-3xl border border-dashed border-border bg-card/60 py-12 text-center"><Mic className="mx-auto mb-3 h-8 w-8 text-primary" /><p className="font-bold">{tx("No live rooms right now")}</p><p className="mt-1 text-sm text-muted-foreground">{tx("Choose public or private above and start the conversation.")}</p></div>}
        <div className="grid gap-4 sm:grid-cols-2">{(rooms.data?.list ?? []).map((room) => <RoomCard key={room.id} room={room} host={rooms.data?.hosts[room.host_id]} lang={lang} following={(following.data ?? []).includes(room.host_id)} onFollow={() => toggleFollow(room.host_id)} isSelf={room.host_id === user?.id} />)}</div>
      </section>}
      {section === "recordings" && <section className="mt-5"><div className="mb-5"><p className="text-xs font-black uppercase tracking-[0.2em] text-primary">{label("MaScores Audio", "صوتيات MaScores")}</p><h2 className="mt-1 text-2xl font-black tracking-tight">{label("Recordings", "التسجيلات")}</h2><p className="mt-1 text-sm text-muted-foreground">{label("Listen again, follow the conversation and catch every voice.", "استمع مجددًا وتابع المحادثات وكل الأصوات.")}</p></div><VoiceReplays publicOnly feed limit={60} focusId={recording} /></section>}
    </div>
    <VoiceNavigation section={section} hidden={hideVoiceNav} />
    {creating && <VoiceCreateDialog initialVisibility={createVisibility} matchId={match ?? null} onClose={() => setCreating(false)} onCreated={(id) => navigate({ to: "/voice/$id", params: { id }, replace: !!match })} />}
  </AppShell>;
}

function RoomCard({ room, host, lang, following, onFollow, isSelf }: { room: RoomWithCount; host?: VoiceHost; lang: "en" | "ar"; following: boolean; onFollow: () => void; isSelf: boolean }) {
  const tx = useTx();
  const compact = useCompact();
  return <article className="group overflow-hidden rounded-3xl border border-border/80 bg-card shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg">
    <Link to="/voice/$id" params={{ id: room.id }} className="block"><div className="relative aspect-[16/9] w-full overflow-hidden bg-muted"><img src={roomCover(room)} alt="" className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]" /><div className="absolute inset-0 bg-gradient-to-t from-[var(--sports-header-surface)]/95 via-[var(--sports-header-surface)]/20 to-transparent" /><div className="absolute inset-x-0 top-0 flex items-center justify-between p-3 text-[var(--sports-header-foreground)]"><span className="inline-flex items-center gap-1.5 rounded-full bg-destructive px-2.5 py-1 text-[0.65rem] font-bold uppercase tracking-widest text-destructive-foreground"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-destructive-foreground" />{tx("Live")}</span><span className="inline-flex items-center gap-1 rounded-full bg-[var(--sports-header-surface)]/75 px-2.5 py-1 text-[0.68rem] font-bold backdrop-blur-sm tabular-nums"><Users className="h-3 w-3" />{room.listeners}</span></div><div className="absolute inset-x-0 bottom-0 p-4 text-[var(--sports-header-foreground)]"><div className="flex items-center gap-2 text-[0.65rem] font-semibold opacity-90"><span>{liveFor(room.started_at, lang)}</span><span>·</span>{room.visibility === "private" ? <Lock className="h-3 w-3" /> : <Globe2 className="h-3 w-3" />}</div><h3 className="mt-1 line-clamp-2 text-lg font-black leading-snug tracking-tight">{room.title}</h3></div></div></Link>
    <div className="flex items-center gap-3 px-4 py-3"><Link to="/voice/$id" params={{ id: room.id }} className="flex min-w-0 flex-1 items-center gap-2.5">{host?.avatar_url ? <img src={host.avatar_url} alt="" className="h-9 w-9 shrink-0 rounded-full border border-border object-cover" /> : <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-border bg-muted text-xs font-bold">{(host?.display_name ?? "?").slice(0, 1).toUpperCase()}</span>}<div className="min-w-0"><div className="flex items-center gap-1 text-xs font-bold"><span className="truncate">{host?.display_name ?? tx("Host")}</span><VoiceUserBadge userId={room.host_id} /></div><span className="block text-[0.68rem] text-muted-foreground tabular-nums">{compact(host?.followers ?? 0)} {tx("Followers")}</span></div></Link>{!isSelf && <Button onClick={onFollow} variant={following ? "outline" : "default"} className="h-8 shrink-0 rounded-full px-3 text-xs font-bold">{following ? <UserCheck className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}{following ? tx("Following") : tx("Follow")}</Button>}</div>
  </article>;
}
