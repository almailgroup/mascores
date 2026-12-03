import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Mic, MicOff, Loader2, Hand, LogOut, Copy, Check, UserPlus, UserCheck, PhoneOff, Radio, EyeOff, Trash2, UserMinus, Disc3, ShieldAlert, Users, Headphones, Link2 } from "lucide-react";
import { AppShell, BackButton } from "@/components/app-shell";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { useTx } from "@/lib/auto-translate";
import { extractInviteCode, inviteLink, voiceProfiles, liveFor, roomCover, type VoiceHost, type VoiceRoom } from "@/lib/voice";
import { isRoomAlreadyGoneError, isVoiceRoomDismissed, markVoiceRoomDismissed, shouldShowVoiceNav } from "@/lib/voice-room-state";
import { useVoiceRoom, type VoiceRole } from "@/lib/use-voice-room";
import { suspensionMessage, useMySuspension } from "@/lib/suspension";
import { uploadMedia } from "@/components/admin/upload";
import { VoiceRoomChat } from "@/components/voice-room-chat";
import { VoiceUserBadge } from "@/components/voice-people";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { VoiceReactions, useVoiceReactions } from "@/components/voice-reactions";
import { VoiceNavigation } from "@/components/voice-hub";
import { PrivateCallScreen } from "@/components/private-call-screen";

export const Route = createFileRoute("/voice/$id")({
  validateSearch: (search: Record<string, unknown>): { code?: string; answer?: string } => ({
    ...(typeof search["code"] === "string" ? { code: search["code"] } : {}),
    ...(typeof search["answer"] === "string" ? { answer: search["answer"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Voice room — MaScores" },
      { name: "description", content: "Live football voice room: listen to the conversation, raise your hand to speak and follow the host." },
      { property: "og:title", content: "Voice room — MaScores" },
      { property: "og:description", content: "Live football talk with fans and hosts." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: VoiceRoomPage,
});

function VoiceRoomPage() {
  const { id } = Route.useParams();
  const { code: searchCode, answer: searchAnswer } = Route.useSearch();
  const normalizedCode = extractInviteCode(searchCode ?? "");
  const { user } = useAuth();
  const { lang } = useI18n();
  const tx = useTx();

  const qc = useQueryClient();
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);
  const [anon, setAnon] = useState(false);
  const [joining, setJoining] = useState(false);
  const [saving, setSaving] = useState(false);
  const [ending, setEnding] = useState(false);
  const [recDescription, setRecDescription] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [confirmChoice, setConfirmChoice] = useState<null | "save" | "delete">(null);
  const dismissed = isVoiceRoomDismissed(id);

  const room = useQuery({
    queryKey: ["voice-room", id, normalizedCode],
    enabled: !dismissed,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchInterval: dismissed ? false : 15000,
    queryFn: async () => {
      if (isVoiceRoomDismissed(id)) return null;
      const { data } = await supabase
        .from("voice_rooms")
        .select("id, host_id, title, description, photo_url, visibility, invite_code, status, started_at, ended_at, match_id, room_kind, direct_peer_id")
        .eq("id", id)
        .maybeSingle();
      if (data) return data as unknown as VoiceRoom;
      // Private rooms are reachable through their invite code lookup.
      const fallbackCode = normalizedCode || extractInviteCode(typeof window !== "undefined" ? (new URLSearchParams(window.location.search).get("code") ?? "") : "");
      if (!fallbackCode) return null;
      const { data: viaCode } = await supabase.rpc("voice_room_by_code", { _code: fallbackCode });
      return (((viaCode ?? []) as VoiceRoom[]).find((entry) => entry.id === id) ?? null) as VoiceRoom | null;
    },
  });

  const host = useQuery({
    enabled: !!room.data,
    queryKey: ["voice-host", room.data?.host_id],
    queryFn: async () => {
      const { data } = await supabase.rpc("voice_host_profiles", { _ids: [room.data!.host_id] });
      const found = ((data ?? []) as VoiceHost[])[0];
      const names = await voiceProfiles([room.data!.host_id]);
      return found ? { ...found, ...names[0], followers: Number(found.followers ?? 0) } : null;
    },
  });

  const membership = useQuery({
    enabled: !!user && !!room.data,
    queryKey: ["voice-membership", id, user?.id],
    refetchInterval: 15000,
    queryFn: async () => {
      const { data } = await supabase.from("voice_room_participants").select("id, role, is_muted, hand_raised, anonymous").eq("room_id", id).eq("user_id", user!.id).maybeSingle();
      return data as { id: string; role: VoiceRole; is_muted: boolean; hand_raised: boolean; anonymous: boolean } | null;
    },
  });

  const participants = useQuery({
    enabled: !!room.data && joined,
    queryKey: ["voice-participants", id],
    refetchInterval: 8000,
    queryFn: async () => {
      const { data } = await supabase.from("voice_room_participants").select("user_id,role,is_muted,hand_raised,anonymous").eq("room_id", id).is("left_at", null);
      const ids = (data ?? []).filter((row) => !row.anonymous).map((row) => row.user_id);
      const profiles = await voiceProfiles(ids);
      const byId = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
      return (data ?? []).map((row) => ({
        userId: row.user_id,
        name: row.anonymous ? "Anonymous listener" : (byId.get(row.user_id)?.display_name ?? "Listener"),
        avatar: row.anonymous ? null : (byId.get(row.user_id)?.avatar_url ?? null),
        role: row.role as VoiceRole,
        muted: row.is_muted,
        hand: row.hand_raised,
        speaking: false,
      }));
    },
  });

  const following = useQuery({
    enabled: !!user && !!room.data,
    queryKey: ["voice-follow", room.data?.host_id, user?.id],
    queryFn: async () => {
      const { data } = await supabase.from("profile_follows").select("id").eq("follower_id", user!.id).eq("following_id", room.data!.host_id).maybeSingle();
      return !!data;
    },
  });

  const isHost = !!user && room.data?.host_id === user.id;
  const suspension = useMySuspension(user?.id);
  const role: VoiceRole = isHost ? "host" : (membership.data?.role ?? "listener");

  const profile = useQuery({
    enabled: !!user,
    queryKey: ["voice-me", user?.id],
    queryFn: async () => {
      const data = (await voiceProfiles([user!.id]))[0];
      return data as { display_name: string | null; avatar_url: string | null } | null;
    },
  });

  const live = room.data?.status === "live";
  const isPrivateCall = room.data?.room_kind === "private_call";
  const me = user && joined
    ? {
        userId: user.id,
        name: anon ? "Anonymous listener" : (profile.data?.display_name ?? "Guest"),
        avatar: anon ? null : (profile.data?.avatar_url ?? null),
        role: anon ? ("listener" as VoiceRole) : role,
      }
    : null;

  const { roster, remote, muted, toggleMute, forceMute, hand, setHand, micError, retryMic, connected, audioReady, speakerCount, listenerCount, recording, startRecording, stopRecording, sendModeration } = useVoiceRoom({ roomId: id, me, enabled: !!me && live, storedPeers: participants.data ?? [], onModeration: () => { void qc.invalidateQueries({ queryKey: ["voice-membership", id] }); void qc.invalidateQueries({ queryKey: ["voice-participants", id] }); } });
  const [pending, setPending] = useState<Record<string, boolean>>({});

  const { latest: reactions, react } = useVoiceReactions(id, user?.id);
  const hostSpeaking = roster.some((peer) => peer.self && peer.speaking);
  const lastActivitySent = useRef(0);
  useEffect(() => {
    if (!isHost || !joined || !live || !hostSpeaking) return;
    const activity = () => { if (Date.now() - lastActivitySent.current < 15000) return; lastActivitySent.current = Date.now(); void supabase.rpc("voice_host_activity", { _room_id: id }); };
    activity();
    const timer = window.setInterval(activity, 15000);
    return () => window.clearInterval(timer);
  }, [isHost, joined, live, hostSpeaking, id]);

  // Join the room roster (host joins automatically when the room is created).
  const join = async (anonymous = false) => {
    if (!user) { void navigate({ to: "/auth" }); return; }
    if (suspension.data) { setActionError(tx(suspensionMessage(suspension.data))); return; }
    setJoining(true);
    setActionError(null);
    setAnon(anonymous);
    const existingRole = membership.data?.role;
    const { error } = await supabase.from("voice_room_participants")
      .upsert({ room_id: id, user_id: user.id, role: isHost ? "host" : (anonymous ? "listener" : (existingRole ?? (isPrivateCall ? "speaker" : "listener"))), is_muted: true, left_at: null, anonymous: anonymous }, { onConflict: "room_id,user_id" });
    if (error) {
      setActionError(tx("Could not join this room. Please try again."));
      setJoining(false);
      return;
    }
    await qc.invalidateQueries({ queryKey: ["voice-membership", id] });
    setJoined(true);
    setJoining(false);
    window.dispatchEvent(new Event("voice-audio-unlock"));
  };

  const leave = async () => {
    setJoined(false);
    if (user && isPrivateCall) await supabase.rpc("voice_end_private_call", { _room_id: id });
    else if (user) await supabase.from("voice_room_participants").delete().eq("room_id", id).eq("user_id", user.id);
    void navigate({ to: isPrivateCall ? "/voice/messages" : "/voice", replace: true });
  };

  const exitDeletedRoom = async () => {
    markVoiceRoomDismissed(id);
    setEnding(false);
    setConfirmChoice(null);
    setJoined(false);
    qc.setQueryData(["voice-room", id], null);
    qc.removeQueries({ queryKey: ["voice-room", id] });
    void qc.invalidateQueries({ queryKey: ["voice-rooms"] });
    void qc.invalidateQueries({ queryKey: ["match-voice-rooms"] });
    await qc.invalidateQueries({ queryKey: ["voice-replays"] });
    void navigate({ to: "/voice", replace: true });
  };

  const endRoom = () => {
    if (!isPrivateCall) { setEnding(true); return; }
    void (async () => {
      setSaving(true);
      const { error } = await supabase.rpc("voice_end_private_call", { _room_id: id });
      setSaving(false);
      if (error) { setActionError(error.message); return; }
      await qc.invalidateQueries({ queryKey: ["private-call-incoming"] });
      void navigate({ to: "/voice/messages", replace: true });
    })();
  };

  const finishRoom = async (keep: boolean) => {
    if (saving || !user) return;
    setSaving(true);
    setActionError(null);
    try {
      if (keep && !recording) {
        const { count, error } = await supabase.from("voice_recordings").select("id", { count: "exact", head: true }).eq("room_id", id).eq("host_id", user.id);
        if (error) throw error;
        if (!count) throw new Error(lang === "ar" ? "سجل الغرفة أولاً لحفظها في ملفك الشخصي." : "Record the room first to save it to your profile.");
      }
      if (keep) {
        if (recording) await saveRecording();
        const { error } = await supabase.rpc("voice_end_room", { _room_id: id });
        if (error && !isRoomAlreadyGoneError(error.message)) throw error;
      } else {
        if (recording) await stopRecording().catch(() => null);
        await supabase.from("voice_recordings").delete().eq("room_id", id).eq("host_id", user.id);
        const { error } = await supabase.rpc("voice_delete_room", { _room_id: id });
        if (error && !isRoomAlreadyGoneError(error.message)) throw error;
      }
      await exitDeletedRoom();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : tx("Could not end the room. Please try again."));
    } finally { setSaving(false); }
  };

  const deleteRoom = async () => {
    const { error } = await supabase.rpc("voice_delete_room", { _room_id: id });
    if (error && !isRoomAlreadyGoneError(error.message)) { setActionError(error.message); return; }
    await exitDeletedRoom();
  };

  // Saved replays stay private until the host publishes them from their profile.
  const saveRecording = async () => {
    const result = await stopRecording();
    if (!result || !user || !room.data) throw new Error(tx("No recording is available."));
    if (result.blob.size < 1000) throw new Error(tx("No sound was recorded, so the replay was not saved."));
    const ext = result.blob.type.includes("mp4") ? "m4a" : "webm";
    const file = new File([result.blob], `${crypto.randomUUID()}.${ext}`, { type: result.blob.type });
    const url = await uploadMedia("voice-recordings", file, user.id);
    if (!url) throw new Error(tx("The replay could not be saved."));
    // Room chat is replayed alongside the audio at the moment each message was sent.
    const startedAt = Date.now() - result.seconds * 1000;
    const { data: msgs } = await supabase.from("voice_room_messages").select("user_id,body,created_at").eq("room_id", id).order("created_at").limit(1000);
    const authorIds = [...new Set((msgs ?? []).map((m) => m.user_id))];
    const { data: authors } = authorIds.length ? await supabase.rpc("social_identity", { _ids: authorIds }) : { data: [] };
    const byId = new Map(((authors ?? []) as { id: string; display_name: string | null; username: string | null; avatar_url: string | null }[]).map((a) => [a.id, a]));
    const chat_log = (msgs ?? []).map((m) => { const a = byId.get(m.user_id); return { t: Math.max(0, (new Date(m.created_at).getTime() - startedAt) / 1000), name: a?.display_name ?? a?.username ?? "Fan", avatar: a?.avatar_url ?? null, body: m.body }; });
    const { error } = await supabase.from("voice_recordings").insert({ room_id: id, host_id: user.id, match_id: room.data.match_id ?? null, title: room.data.title, description: recDescription.trim() || null, chat_log, cover_url: room.data.photo_url, audio_url: url, duration_seconds: result.seconds, is_public: false, speaker_timeline: { moments: result.timeline, people: result.people } });
    if (error) throw error;
    await qc.invalidateQueries({ queryKey: ["voice-replays"] });
  };

  const manage = async (userId: string, action: "promote" | "demote" | "mute" | "remove") => {
    if (pending[userId]) return;
    setPending((p) => ({ ...p, [userId]: true }));
    // Move the person immediately so one tap is enough.
    qc.setQueryData(["voice-participants", id], (rows: typeof participants.data) => rows?.flatMap((row) => row.userId !== userId ? [row] : action === "remove" ? [] : [{ ...row, role: action === "promote" ? "speaker" as VoiceRole : action === "demote" ? "listener" as VoiceRole : row.role, muted: action === "mute" ? true : row.muted, hand: action === "promote" || action === "demote" ? false : row.hand }]));
    const { error } = await supabase.rpc("voice_manage_participant", { _room_id: id, _user_id: userId, _action: action });
    setPending((p) => { const next = { ...p }; delete next[userId]; return next; });
    if (error) { setActionError(error.message); await qc.invalidateQueries({ queryKey: ["voice-participants", id] }); return; }
    sendModeration(userId, action);
    await qc.invalidateQueries({ queryKey: ["voice-membership", id] });
    await qc.invalidateQueries({ queryKey: ["voice-participants", id] });
  };

  // Room audio is always on: unlock playback on the first touch anywhere in the room.
  useEffect(() => {
    if (!joined) return;
    const unlock = () => {
      const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) { const context = new AudioCtx(); void context.resume().catch(() => undefined).finally(() => void context.close().catch(() => undefined)); }
      window.dispatchEvent(new Event("voice-audio-unlock"));
    };
    unlock();
    document.addEventListener("pointerdown", unlock, { once: true });
    return () => document.removeEventListener("pointerdown", unlock);
  }, [joined]);

  // Hosts record automatically; the end dialog decides whether the replay is kept.
  const autoRecordStarted = useRef(false);
  useEffect(() => {
    if (!isHost || isPrivateCall || !joined || !live || recording || autoRecordStarted.current) return;
    autoRecordStarted.current = true;
    void startRecording();
  }, [isHost, isPrivateCall, joined, live, recording, startRecording]);

  const toggleFollow = async () => {
    if (!user || !room.data) { void navigate({ to: "/auth" }); return; }
    if (following.data) await supabase.from("profile_follows").delete().eq("follower_id", user.id).eq("following_id", room.data.host_id);
    else await supabase.from("profile_follows").insert({ follower_id: user.id, following_id: room.data.host_id });
    await qc.invalidateQueries({ queryKey: ["voice-follow"] });
    await qc.invalidateQueries({ queryKey: ["voice-host"] });
  };

  // Reflect mute / hand state on the stored participant row so hosts see it after refresh.
  useEffect(() => {
    if (!user || !joined) return;
    void supabase.from("voice_room_participants").update({ is_muted: muted, hand_raised: hand, last_seen_at: new Date().toISOString() }).eq("room_id", id).eq("user_id", user.id);
  }, [muted, hand, joined, user, id]);

  // React only to a stored mute-state change (for example a host moderation
  // action). Including local `muted` here caused the initial stored `true`
  // value to immediately undo a speaker's own Unmute gesture.
  // Host mutes now arrive as an instant room message (see onModeration), so a
  // stale stored value can never silence a speaker who just unmuted.
  void forceMute;

  useEffect(() => { if (membership.data?.anonymous) setAnon(true); }, [membership.data?.anonymous]);

  useEffect(() => { if (isHost && live && !joined && !dismissed) setJoined(true); }, [isHost, live, joined, dismissed]);

  // Auto-answer when tapping Answer from the incoming private call overlay.
  const autoAnswered = useRef(false);
  useEffect(() => {
    if (!isPrivateCall || !live || joined || joining || isHost || searchAnswer !== "1" || autoAnswered.current) return;
    autoAnswered.current = true;
    void join(false);
  }, [isPrivateCall, live, joined, joining, isHost, searchAnswer]); // eslint-disable-line react-hooks/exhaustive-deps

  // Instant sync when the other person ends or declines a private call.
  useEffect(() => {
    if (!isPrivateCall) return;
    const ch = supabase
      .channel(`private-call-status-${id}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "voice_rooms", filter: `id=eq.${id}` }, () => {
        void qc.invalidateQueries({ queryKey: ["voice-room", id] });
      })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [isPrivateCall, id, qc]);

  if (!dismissed && room.isLoading) {
    return <AppShell><div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div></AppShell>;
  }
  if (dismissed || !room.data) {
    return (
      <AppShell>
        <BackButton />
        <div className="mx-auto max-w-md rounded-3xl border border-border/80 bg-card p-8 text-center shadow-sm">
          <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
            <Radio className="h-6 w-6" />
          </span>
          <div className="text-base font-bold">{tx("This room is not available")}</div>
          <p className="mt-1.5 text-sm text-muted-foreground">{tx("It may be private or already finished.")}</p>
          <Link to="/voice" replace className="mt-5 inline-flex h-10 items-center rounded-full bg-primary px-5 text-xs font-bold text-primary-foreground shadow-xs">{tx("Browse rooms")}</Link>
        </div>
      </AppShell>
    );
  }

  if (isPrivateCall) {
    const otherUserId = user?.id === room.data.host_id ? (room.data.direct_peer_id ?? null) : room.data.host_id;
    return (
      <AppShell bare fullScreen>
        {remote.map((entry) => <RemoteAudio key={entry.userId} stream={entry.stream} />)}
        <PrivateCallScreen
          otherUserId={otherUserId}
          live={live}
          joined={joined}
          joining={joining}
          connected={connected}
          muted={muted}
          roster={roster}
          micError={micError ? tx(micError) : null}
          actionError={actionError}
          saving={saving}
          onAnswer={() => void join(false)}
          onToggleMute={toggleMute}
          onRetryMic={retryMic}
          onEnd={endRoom}
        />
      </AppShell>
    );
  }

  const speakers = roster.filter((peer) => peer.role !== "listener");
  const listeners = roster.filter((peer) => peer.role === "listener");
  const hands = roster.filter((peer) => peer.hand && peer.role === "listener");

  return (
    <AppShell>
      {/* The Voice tabs step aside while a call is running; the room keeps its own controls. */}
      {shouldShowVoiceNav({ live, joined }) && <VoiceNavigation section="live" />}
      <Dialog open={ending} onOpenChange={(open) => { if (!saving) { setEnding(open); setConfirmChoice(null); } }}>
        <DialogContent
          overlayClassName="z-[149] bg-foreground/55 backdrop-blur-sm"
          dir={lang === "ar" ? "rtl" : "ltr"}
          className="z-[150] w-[calc(100%-2rem)] max-w-md rounded-3xl border-border/80 bg-card p-6 shadow-2xl"
        >
          <div className="flex flex-col items-center text-center">
            <span className={`mb-3 flex h-13 w-13 items-center justify-center rounded-2xl ${confirmChoice === "delete" ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"}`}>
              {confirmChoice === "delete" ? <ShieldAlert className="h-6 w-6" /> : confirmChoice === "save" ? <Disc3 className="h-6 w-6" /> : <PhoneOff className="h-6 w-6" />}
            </span>
            <DialogHeader className="items-center text-center sm:text-center">
              <DialogTitle className="text-xl font-bold tracking-tight">
                {confirmChoice ? (lang === "ar" ? "هل أنت متأكد؟" : "Are you sure?") : (lang === "ar" ? "إنهاء الغرفة" : "End room")}
              </DialogTitle>
              <DialogDescription className="mt-1 text-sm leading-relaxed">
                {confirmChoice === "save"
                  ? (lang === "ar" ? "سيتم إنهاء الغرفة وحفظ التسجيل في ملفك الشخصي." : "The room will end and the replay will be saved to your profile.")
                  : confirmChoice === "delete"
                    ? (lang === "ar" ? "سيتم إنهاء الغرفة وحذفها مع التسجيل نهائياً." : "The room and its recording will be ended and deleted permanently.")
                    : (lang === "ar" ? "الغرفة تُسجَّل تلقائياً. احفظها في ملفك الشخصي أو احذفها." : "The room is recorded automatically. Save it to your profile or delete it.")}
              </DialogDescription>
            </DialogHeader>
          </div>
          {actionError && <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">{actionError}</p>}
          {confirmChoice === "save" && (
            <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
              {lang === "ar" ? "الوصف (اختياري)" : "Description (optional)"}
              <textarea
                rows={3}
                maxLength={1000}
                value={recDescription}
                onChange={(e) => setRecDescription(e.target.value)}
                placeholder={lang === "ar" ? "عن ماذا كان الحديث؟" : "What was this conversation about?"}
                className="mt-2 w-full rounded-2xl border border-border bg-background p-3.5 text-base font-normal text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
              />
            </label>
          )}
          {confirmChoice ? (
            <div className="mt-1 grid grid-cols-2 gap-3">
              <button disabled={saving} onClick={() => { setEnding(false); setConfirmChoice(null); }} className="h-11 rounded-xl border border-border bg-muted/40 font-semibold text-foreground transition hover:bg-muted disabled:opacity-50">
                {lang === "ar" ? "إلغاء" : "Cancel"}
              </button>
              <button disabled={saving} onClick={() => void finishRoom(confirmChoice === "save")} className={`inline-flex h-11 items-center justify-center gap-2 rounded-xl font-bold transition disabled:opacity-50 ${confirmChoice === "save" ? "bg-primary text-primary-foreground hover:brightness-110" : "bg-destructive text-destructive-foreground hover:brightness-110"}`}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {lang === "ar" ? "تأكيد" : "Confirm"}
              </button>
            </div>
          ) : (
            <div className="mt-1 space-y-2.5">
              <button onClick={() => setConfirmChoice("save")} className="flex w-full items-center gap-3 rounded-2xl border border-primary/30 bg-primary/8 p-3.5 text-start transition hover:bg-primary/14">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                  <Disc3 className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-foreground">{lang === "ar" ? "حفظ في الملف الشخصي" : "Save to profile"}</span>
                  <span className="block text-xs text-muted-foreground">{lang === "ar" ? "يُحفظ كمسودة خاصة حتى تقوم بنشره" : "Saved privately until you publish it"}</span>
                </span>
              </button>
              <button onClick={() => setConfirmChoice("delete")} className="flex w-full items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/8 p-3.5 text-start transition hover:bg-destructive/14">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-destructive text-destructive-foreground">
                  <Trash2 className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-destructive">{lang === "ar" ? "حذف الغرفة نهائياً" : "Delete room"}</span>
                  <span className="block text-xs text-muted-foreground">{lang === "ar" ? "إنهاء وحذف الغرفة والتسجيل" : "End and remove the room and replay"}</span>
                </span>
              </button>
              <button onClick={() => setEnding(false)} className="h-10 w-full rounded-xl text-sm font-semibold text-muted-foreground hover:bg-muted">
                {lang === "ar" ? "متابعة البث" : "Keep room live"}
              </button>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <div className="mx-auto mb-4 flex min-h-10 max-w-5xl items-center justify-between gap-3">
        <BackButton iconOnly to="/" />
        <span className="inline-flex items-center gap-2 text-[0.68rem] font-black uppercase tracking-[0.18em] text-muted-foreground"><Radio className="h-4 w-4 text-primary" />{isPrivateCall ? tx("Private call") : tx("Voice room")}</span>
        {isHost && live ? (
          <button disabled={saving} onClick={endRoom} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-destructive px-4 text-xs font-bold text-destructive-foreground shadow-xs transition hover:brightness-110 disabled:opacity-60">
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PhoneOff className="h-3.5 w-3.5" />} {isPrivateCall ? tx("End call") : tx("End room")}
          </button>
        ) : <span className="w-9" aria-hidden="true" />}
      </div>
      {remote.map((entry) => <RemoteAudio key={entry.userId} stream={entry.stream} />)}

      <div className="mx-auto max-w-5xl overflow-hidden rounded-[2rem] border border-border/80 bg-card shadow-xl shadow-primary/5">
        <div className="relative h-56 w-full overflow-hidden bg-[var(--sports-header-surface)] sm:h-64">
          <img src={roomCover(room.data)} alt="" className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--sports-header-surface)] via-[var(--sports-header-surface)]/55 to-transparent" />
          <div aria-hidden="true" className="absolute -end-16 -top-24 h-56 w-56 rounded-full border-[36px] border-[var(--sports-header-chip)]" />
          <div aria-hidden="true" className="absolute -bottom-24 start-1/3 h-48 w-48 rounded-full bg-primary/15 blur-3xl" />
          <div className="absolute inset-x-0 top-0 flex items-center justify-between p-4 text-[var(--sports-header-foreground)]">
            {live ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-destructive px-3 py-1 text-[0.68rem] font-bold uppercase tracking-widest text-destructive-foreground shadow-xs">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-destructive-foreground" /> {tx("Live")} · {liveFor(room.data.started_at, lang)}
              </span>
            ) : (
              <span className="rounded-full bg-[var(--sports-header-chip)] px-3 py-1 text-[0.68rem] font-bold uppercase tracking-widest backdrop-blur-sm">{tx("Ended")}</span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sports-header-surface)]/75 px-3 py-1 text-xs font-semibold backdrop-blur-sm">
              {live && joined ? <><Users className="h-3.5 w-3.5" /><span className="tabular-nums">{roster.length}</span></> : <><Headphones className="h-3.5 w-3.5" /><span>{tx("Listen")}</span></>}
            </span>
          </div>
          <div className="absolute inset-x-0 bottom-0 p-5 text-[var(--sports-header-foreground)] sm:p-7">
            <p className="mb-2 text-[0.62rem] font-black uppercase tracking-[0.24em] opacity-70">MaScores Voice</p>
            <h1 className="max-w-3xl text-2xl font-black leading-tight tracking-tight sm:text-4xl">{room.data.title}</h1>
          </div>
        </div>

        <div className="border-b border-border/80 bg-muted/20 p-4 sm:px-7">
          <div className="flex items-center gap-3">
            {host.data?.avatar_url
              ? <img src={host.data.avatar_url} alt="" className="h-11 w-11 shrink-0 rounded-full border-2 border-primary/30 object-cover" />
              : <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-card text-sm font-bold">{(host.data?.display_name ?? "?").slice(0, 1).toUpperCase()}</span>}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 text-sm font-bold leading-snug"><span className="break-words">{host.data?.display_name ?? tx("Host")}</span><VoiceUserBadge userId={room.data.host_id} /></div>
              <div className="text-xs text-muted-foreground">{tx("Host")}</div>
            </div>
            {!isHost && (
              <button onClick={toggleFollow} className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-bold transition ${following.data ? "border border-border bg-card text-muted-foreground hover:text-foreground" : "bg-primary text-primary-foreground shadow-xs hover:brightness-110"}`}>
                {following.data ? <UserCheck className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
                {following.data ? tx("Following") : tx("Follow")}
              </button>
            )}
          </div>
          {isHost && !isPrivateCall && (live || room.data.invite_code) && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {!live && (
                <button onClick={deleteRoom} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-destructive px-3 text-xs font-bold text-destructive-foreground">
                  <Trash2 className="h-3.5 w-3.5" /> {tx("Delete room")}
                </button>
              )}
              {room.data.invite_code && !showCode && (
                <button onClick={() => setShowCode(true)} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-bold">
                  {lang === "ar" ? "إظهار رمز الدعوة" : "Show invite code"}
                </button>
              )}
              {room.data.invite_code && showCode && (<>
                <button
                  onClick={async () => { await navigator.clipboard.writeText(room.data!.invite_code!); setCopied(true); window.setTimeout(() => setCopied(false), 1500); }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-bold">
                  {copied ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />} {lang === "ar" ? "رمز الدعوة" : "Invite code"}: {room.data.invite_code}
                </button>
                <button
                  onClick={async () => { await navigator.clipboard.writeText(inviteLink(room.data!.invite_code!)); setCopiedLink(true); window.setTimeout(() => setCopiedLink(false), 1500); }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3 text-xs font-bold text-primary">
                  {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />} {copiedLink ? (lang === "ar" ? "تم نسخ الرابط" : "Link copied") : (lang === "ar" ? "نسخ رابط الدعوة" : "Copy invite link")}
                </button>
                <button onClick={() => setShowCode(false)} className="inline-flex h-9 items-center rounded-full border border-border bg-card px-3 text-xs font-semibold text-muted-foreground">
                  {lang === "ar" ? "إخفاء الرمز" : "Hide code"}
                </button>
              </>)}
            </div>
          )}
        </div>

        {room.data.description && <p className="border-b border-border p-4 text-sm text-muted-foreground">{room.data.description}</p>}

        <div className="p-4 sm:p-7">
          {!live && <p className="text-sm text-muted-foreground">{tx("This room has ended.")}</p>}
          {live && !joined && (
            <div className="relative overflow-hidden rounded-3xl border border-primary/20 bg-primary/5 p-6 text-center sm:p-8">
              <span className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/20"><Headphones className="h-7 w-7" /></span>
              <p className="text-sm font-semibold">{isPrivateCall ? (lang === "ar" ? "مكالمة صوتية خاصة بينكما فقط" : "A private audio call between just the two of you") : (lang === "ar" ? "انضم للاستماع إلى البث المباشر" : "Tune in to the live conversation")}</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                <button disabled={joining} onClick={() => join(false)} className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-6 text-sm font-bold text-primary-foreground shadow-sm transition hover:brightness-110 disabled:opacity-60">
                  {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radio className="h-4 w-4" />} {isPrivateCall ? tx("Answer call") : tx("Join to listen")}
                </button>
                {!isPrivateCall && <button disabled={joining} onClick={() => join(true)} className="inline-flex h-11 items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-bold transition hover:bg-muted disabled:opacity-60">
                  <EyeOff className="h-4 w-4" /> {tx("Listen anonymously")}
                </button>}
              </div>
            </div>
          )}

          {live && joined && (
            <>
              <div className="mb-4 flex flex-wrap items-center gap-2 text-xs font-semibold text-muted-foreground">
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.7rem] font-bold ${connected ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>
                  {connected ? <span className="h-1.5 w-1.5 rounded-full bg-primary" /> : <Loader2 className="h-3 w-3 animate-spin" />}
                  {connected ? tx("Connected") : tx("Connecting…")}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-muted/70 px-2.5 py-1 text-[0.7rem] tabular-nums">
                  <Users className="h-3 w-3" /> {roster.length} {tx("in the room")}
                </span>
                <span className="rounded-full bg-muted/70 px-2.5 py-1 text-[0.7rem] tabular-nums">{speakerCount} {tx("speaking")}</span>
                <span className="rounded-full bg-muted/70 px-2.5 py-1 text-[0.7rem] tabular-nums">{listenerCount} {tx("listening")}</span>
              </div>
              {micError && (
                <div className="mb-3 rounded-xl bg-destructive/10 p-3 text-xs font-semibold text-destructive">
                  {tx(micError)}
                  <button onClick={retryMic} className="mt-2 inline-flex h-8 items-center rounded-full bg-destructive px-3 text-[0.7rem] font-bold text-destructive-foreground">{tx("Retry microphone")}</button>
                </div>
              )}
              {actionError && <p className="mb-3 rounded-xl bg-destructive/10 p-3 text-xs font-semibold text-destructive">{actionError}</p>}

              <section className="rounded-3xl border border-border/80 bg-muted/20 p-4 sm:p-5">
                <div className="mb-4 flex items-center justify-between gap-3"><div><p className="text-[0.62rem] font-black uppercase tracking-[0.2em] text-primary">{tx("Live stage")}</p><h2 className="mt-1 text-lg font-black tracking-tight">{tx("Speakers")} <span className="text-sm font-semibold text-muted-foreground">({speakerCount})</span></h2></div><SpeakingBars className="h-5 text-primary" /></div>
              <NowSpeaking peers={roster.filter((peer) => peer.speaking)} />
              <div className="mt-4 grid grid-cols-3 gap-4 sm:grid-cols-5 sm:gap-5">
                {speakers.map((peer) => (
                  <PeerTile key={peer.userId} peer={peer} busy={!!pending[peer.userId]} reaction={reactions[peer.userId]} canManage={isHost && !peer.self} onDemote={() => manage(peer.userId, "demote")} onMute={() => manage(peer.userId, "mute")} onRemove={() => manage(peer.userId, "remove")} />
                ))}
                {speakers.length === 0 && <p className="col-span-full text-xs text-muted-foreground">{tx("No one is speaking yet.")}</p>}
              </div>
              </section>

              {isHost && hands.length > 0 && (
                <div className="mt-5 rounded-2xl border border-primary/40 bg-primary/5 p-3">
                  <h3 className="text-[0.7rem] font-bold uppercase tracking-widest text-primary">{tx("Raised hands")}</h3>
                  <div className="mt-2 space-y-2">
                    {hands.map((peer) => (
                      <div key={peer.userId} className="flex items-center gap-2">
                        <span className="text-sm font-semibold">{peer.name}</span>
                        <button onClick={() => manage(peer.userId, "promote")} className="ms-auto inline-flex h-8 items-center rounded-full bg-primary px-3 text-xs font-bold text-primary-foreground">{tx("Let them speak")}</button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <section className="mt-4 rounded-3xl border border-border/70 p-4 sm:p-5">
              <h2 className="text-[0.7rem] font-bold uppercase tracking-widest text-muted-foreground">{tx("Listeners")} ({listenerCount})</h2>
              <div className="mt-4 grid grid-cols-3 gap-4 sm:grid-cols-6 sm:gap-5">
                {listeners.map((peer) => (
                  <PeerTile key={peer.userId} peer={peer} busy={!!pending[peer.userId]} reaction={reactions[peer.userId]} small canManage={isHost && !peer.self} onPromote={() => manage(peer.userId, "promote")} onRemove={() => manage(peer.userId, "remove")} />
                ))}
                {listeners.length === 0 && <p className="col-span-full text-xs text-muted-foreground">{tx("No listeners yet.")}</p>}
              </div>
              </section>
            </>
          )}
        </div>
      </div>

      {/* Written messages sit under the speakers so listeners can join in silently. */}
      {!isPrivateCall && <div className="mt-4 pb-40 md:pb-6">
        {live && joined && <VoiceReactions onReact={(emoji) => void react(emoji)} />}
        <VoiceRoomChat roomId={id} />
      </div>}

      {live && joined && (
        <div className="fixed inset-x-0 bottom-[calc(1rem+var(--sa-bottom))] z-40 mx-auto flex max-w-md items-center justify-center gap-2 px-4 md:bottom-6">
          <div className="flex w-full flex-wrap items-center justify-center gap-2 rounded-3xl border border-border/80 bg-card p-2 shadow-xl">

            {role === "listener" ? (
              <button onClick={() => setHand(!hand)} className={`inline-flex h-11 min-w-[9rem] flex-1 items-center justify-center gap-2 rounded-2xl px-4 text-sm font-bold transition ${hand ? "bg-primary text-primary-foreground shadow-sm" : "bg-muted text-foreground hover:bg-muted/80"}`}>
                <Hand className="h-4 w-4" /> {hand ? tx("Hand raised") : tx("Raise hand")}
              </button>
            ) : (
              <button onClick={() => void toggleMute()} className={`inline-flex h-11 min-w-[9rem] flex-1 items-center justify-center gap-2 rounded-2xl px-4 text-sm font-bold transition ${muted ? "bg-muted text-foreground hover:bg-muted/80" : "bg-primary text-primary-foreground shadow-sm"}`}>
                 {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />} {muted ? tx(audioReady ? "Unmute" : "Start microphone") : tx("Mute")}
              </button>
            )}

            {!isHost && (
              <button onClick={leave} className="inline-flex h-11 items-center gap-2 rounded-2xl border border-border bg-background px-4 text-sm font-bold text-destructive transition hover:bg-destructive/10">
                <LogOut className="h-4 w-4" /> {isPrivateCall ? tx("End call") : tx("Leave")}
              </button>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}

function SpeakingBars({ className = "" }: { className?: string }) {
  return <span className={`inline-flex h-3 items-end gap-[2px] ${className}`} aria-hidden>{[0, 1, 2, 3].map((i) => <span key={i} className="w-[3px] origin-bottom rounded-full bg-current animate-[voicebar_0.9s_ease-in-out_infinite]" style={{ animationDelay: `${i * 0.15}s`, height: "100%" }} />)}</span>;
}

function NowSpeaking({ peers }: { peers: { userId: string; name: string; avatar: string | null; self?: boolean }[] }) {
  const tx = useTx();
  return (
    <div className={`mb-4 flex min-h-12 items-center gap-2 rounded-2xl border px-3 py-2 transition-colors ${peers.length ? "border-primary/50 bg-primary/10" : "border-border bg-muted/40"}`} aria-live="polite">
      {peers.length ? <>
        <div className="flex -space-x-2">{peers.slice(0, 4).map((p) => p.avatar ? <img key={p.userId} src={p.avatar} alt="" className="h-8 w-8 rounded-full border-2 border-card object-cover" /> : <span key={p.userId} className="inline-flex h-8 w-8 items-center justify-center rounded-full border-2 border-card bg-muted text-xs font-bold">{p.name.slice(0, 1).toUpperCase()}</span>)}</div>
        <div className="min-w-0 flex-1 truncate text-xs font-bold text-primary">{peers.map((p) => (p.self ? tx("You") : p.name)).join(", ")} <span className="font-semibold text-muted-foreground">{tx("is speaking")}</span></div>
        <SpeakingBars className="text-primary" />
      </> : <span className="text-xs font-semibold text-muted-foreground">{tx("No one is talking right now")}</span>}
    </div>
  );
}

function PeerTile({ peer, reaction, busy = false, small = false, canManage = false, onPromote, onDemote, onMute, onRemove }: {
  peer: { userId: string; name: string; avatar: string | null; role: VoiceRole; muted: boolean; speaking: boolean; hand: boolean; self?: boolean };
  reaction?: string; busy?: boolean; small?: boolean; canManage?: boolean; onPromote?: () => void; onDemote?: () => void; onMute?: () => void; onRemove?: () => void;
}) {
  const tx = useTx();
  const size = small ? "h-11 w-11" : "h-16 w-16";
  return (
    <div className="flex flex-col items-center gap-1.5 text-center">
      <div className={`relative rounded-full transition-transform duration-150 ${peer.speaking ? "scale-105 ring-[3px] ring-primary ring-offset-2 ring-offset-card" : ""}`}>
        {peer.speaking && <span className="pointer-events-none absolute -inset-1.5 animate-ping rounded-full border-2 border-primary/60" />}
        {peer.speaking && <span className="absolute -bottom-1 left-1/2 z-10 inline-flex -translate-x-1/2 items-center rounded-full bg-primary px-1.5 py-0.5 text-primary-foreground shadow"><SpeakingBars /></span>}
        {peer.avatar
          ? <img src={peer.avatar} alt="" className={`${size} rounded-full object-cover`} />
          : <span className={`${size} inline-flex items-center justify-center rounded-full bg-muted text-sm font-bold`}>{peer.name.slice(0, 1).toUpperCase()}</span>}
        {peer.role !== "listener" && peer.muted && !peer.speaking && (
          <span className="absolute -bottom-0.5 -end-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-background text-muted-foreground shadow"><MicOff className="h-3 w-3" /></span>
        )}
        {reaction && (
          <span key={reaction} className="absolute -top-2 -start-2 inline-flex h-7 w-7 animate-in zoom-in-50 items-center justify-center rounded-full bg-background text-base shadow-md" aria-label={reaction}>{reaction}</span>
        )}
        {peer.hand && <span className="absolute -top-1 -end-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow"><Hand className="h-3 w-3" /></span>}
      </div>
      <div className={`w-full truncate text-[0.65rem] font-semibold ${peer.speaking ? "text-primary" : ""}`}>{peer.self ? tx("You") : peer.name}</div>
      {peer.role === "host" && <div className="text-[0.6rem] font-bold uppercase tracking-wider text-primary">{tx("Host")}</div>}
      {canManage && <div className="flex flex-wrap justify-center gap-1">
        {onPromote && <button disabled={busy} onClick={onPromote} className="inline-flex items-center gap-1 text-[0.6rem] font-bold text-primary disabled:opacity-60">{busy && <Loader2 className="h-3 w-3 animate-spin" />}{tx("Add as speaker")}</button>}
        {onMute && peer.role === "speaker" && !peer.muted && <button onClick={onMute} aria-label={tx("Mute speaker")} className="text-muted-foreground"><MicOff className="h-3 w-3" /></button>}
        {onDemote && peer.role === "speaker" && <button onClick={onDemote} className="text-[0.6rem] font-bold text-destructive">{tx("Listener")}</button>}
        {onRemove && <button onClick={onRemove} aria-label={tx("Remove from room")} className="text-destructive"><UserMinus className="h-3 w-3" /></button>}
      </div>}
    </div>
  );
}

function RemoteAudio({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (node.srcObject !== stream) node.srcObject = stream;
    node.muted = false;
    node.volume = 1;
    window.dispatchEvent(new Event("mas-audio-mounted"));
    const play = () => { void node.play().catch(() => undefined); };
    play();
    // Mobile browsers block autoplay until the listener interacts with the page.
    window.addEventListener("voice-audio-unlock", play);
    document.addEventListener("click", play, { passive: true });
    document.addEventListener("touchstart", play, { passive: true });
    const timer = window.setInterval(() => { if (node.paused) play(); }, 1500);
    return () => {
      window.removeEventListener("voice-audio-unlock", play);
      document.removeEventListener("click", play);
      document.removeEventListener("touchstart", play);
      window.clearInterval(timer);
    };
  }, [stream]);
  return <audio ref={ref} autoPlay playsInline className="hidden" />;
}

