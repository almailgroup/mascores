import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { Loader2, Lock, Phone, PhoneOff, UserRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { notifyIncomingCallNative, startCallRingtone } from "@/lib/call-ringtone";

/** Creates or reuses the single invitation-only audio room for two people. */
export async function startPrivateCall(callerId: string, peerId: string) {
  if (callerId === peerId) throw new Error("Choose another person");
  const { data: followRows, error: followError } = await supabase
    .from("profile_follows")
    .select("follower_id,following_id")
    .or(`and(follower_id.eq.${callerId},following_id.eq.${peerId}),and(follower_id.eq.${peerId},following_id.eq.${callerId})`);
  if (followError) throw followError;
  const iFollow = (followRows ?? []).some((r) => r.follower_id === callerId && r.following_id === peerId);
  const followsMe = (followRows ?? []).some((r) => r.follower_id === peerId && r.following_id === callerId);
  if (!iFollow || !followsMe) throw new Error("MUTUAL_FOLLOW_REQUIRED");
  const pair = `and(host_id.eq.${callerId},direct_peer_id.eq.${peerId}),and(host_id.eq.${peerId},direct_peer_id.eq.${callerId})`;
  const { data: existing, error: lookupError } = await supabase
    .from("voice_rooms")
    .select("id")
    .eq("room_kind", "private_call")
    .eq("status", "live")
    .or(pair)
    .limit(1)
    .maybeSingle();
  if (lookupError) throw lookupError;
  if (existing) return existing.id;

  const { data: room, error } = await supabase
    .from("voice_rooms")
    .insert({ host_id: callerId, direct_peer_id: peerId, room_kind: "private_call", visibility: "private", title: "Private audio call" })
    .select("id")
    .single();
  if (error) throw error;
  const { error: participantError } = await supabase.from("voice_room_participants").insert({ room_id: room.id, user_id: callerId, role: "host", is_muted: true });
  if (participantError) {
    await supabase.from("voice_rooms").delete().eq("id", room.id);
    throw participantError;
  }
  return room.id;
}

export function PrivateCallAlerts() {
  const { user } = useAuth();
  const { lang } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [mounted, setMounted] = useState(false);
  const notifiedCallId = useRef<string | null>(null);
  const label = (en: string, ar: string) => lang === "ar" ? ar : en;

  useEffect(() => { setMounted(true); }, []);

  // Instant realtime wake-up whenever someone calls you or hangs up.
  useEffect(() => {
    if (!user) return;
    const refresh = () => void qc.invalidateQueries({ queryKey: ["private-call-incoming", user.id] });
    const channel = supabase
      .channel(`private-call-ring-${user.id}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "voice_rooms", filter: `direct_peer_id=eq.${user.id}` }, refresh)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "voice_rooms", filter: `direct_peer_id=eq.${user.id}` }, refresh)
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [user, qc]);

  const incoming = useQuery({
    queryKey: ["private-call-incoming", user?.id],
    enabled: !!user,
    refetchInterval: 4000,
    queryFn: async () => {
      if (!user) return null;
      const { data, error } = await supabase.from("voice_rooms").select("id,host_id,started_at").eq("room_kind", "private_call").eq("direct_peer_id", user.id).eq("status", "live").order("started_at", { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const { data: people } = await supabase.rpc("social_identity", { _ids: [data.host_id] });
      return { ...data, caller: people?.[0] ?? null };
    },
  });

  const call = incoming.data;
  const alreadyInCall = !!call && location.pathname === `/voice/${call.id}`;
  const ringing = Boolean(call && !alreadyInCall);
  const callerName = call?.caller?.display_name ?? call?.caller?.username ?? label("MaScores user", "مستخدم MaScores");

  useEffect(() => {
    if (!ringing || !call) return;
    if (notifiedCallId.current !== call.id) {
      notifiedCallId.current = call.id;
      notifyIncomingCallNative(call.id, callerName, lang);
    }
    return startCallRingtone("incoming");
  }, [ringing, call?.id, callerName, lang]);

  if (!mounted || !ringing || !call) return null;

  const decline = async () => {
    if (busy) return;
    setBusy(true);
    const { error } = await supabase.rpc("voice_end_private_call", { _room_id: call.id });
    setBusy(false);
    if (error) toast.error(label("Could not decline", "تعذر الرفض"));
    else await qc.invalidateQueries({ queryKey: ["private-call-incoming"] });
  };

  const answer = () => {
    if (busy) return;
    void navigate({ to: "/voice/$id", params: { id: call.id }, search: { answer: "1" } });
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label("Incoming private audio call", "مكالمة صوتية خاصة واردة")}
      dir={lang === "ar" ? "rtl" : "ltr"}
      data-no-gesture
      className="fixed inset-0 z-[200] flex items-center justify-center bg-[var(--sports-header-surface)]/92 p-5 text-[var(--sports-header-foreground)] backdrop-blur-2xl"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 [background:radial-gradient(circle_at_50%_30%,color-mix(in_oklab,var(--primary)_32%,transparent),transparent_62%)]" />
      <div className="relative flex w-full max-w-sm flex-col items-center rounded-[2.25rem] border border-[var(--sports-header-chip)] bg-[var(--sports-header-surface)]/80 px-6 pb-8 pt-7 text-center shadow-2xl">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sports-header-chip)] px-3.5 py-1 text-[0.68rem] font-bold uppercase tracking-[0.18em] opacity-90">
          <Lock className="h-3 w-3 text-primary" />
          {label("Private call", "مكالمة خاصة")}
        </span>

        <div className="relative mt-8 flex h-32 w-32 items-center justify-center">
          <span aria-hidden="true" className="absolute inset-0 animate-ping rounded-full bg-primary/30" />
          <span aria-hidden="true" className="absolute -inset-3 animate-pulse rounded-full border border-primary/40" />
          <span className="relative grid h-28 w-28 place-items-center overflow-hidden rounded-full border-2 border-primary bg-[var(--sports-header-chip)] shadow-xl">
            <UserRound className="h-12 w-12 opacity-75" />
            {call.caller?.avatar_url && <img src={call.caller.avatar_url} alt="" className="absolute inset-0 h-full w-full object-cover" />}
          </span>
        </div>

        <h2 className="mt-6 max-w-full truncate text-2xl font-black tracking-tight">{callerName}</h2>
        {call.caller?.username && <p className="mt-0.5 text-xs opacity-65">@{call.caller.username}</p>}
        <p className="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-primary">
          <span className="h-2 w-2 animate-pulse rounded-full bg-primary" />
          {label("Incoming private audio call…", "مكالمة صوتية خاصة واردة…")}
        </p>

        <div className="mt-10 flex w-full items-center justify-around gap-6">
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void decline()}
              aria-label={label("Decline", "رفض")}
              className="grid h-16 w-16 place-items-center rounded-full bg-destructive text-destructive-foreground shadow-lg transition active:scale-95 disabled:opacity-60"
            >
              <PhoneOff className="h-7 w-7" />
            </button>
            <span className="text-xs font-semibold opacity-80">{label("Decline", "رفض")}</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={answer}
              aria-label={label("Answer", "رد")}
              className="grid h-16 w-16 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/40 transition active:scale-95 disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-7 w-7 animate-spin" /> : <Phone className="h-7 w-7" />}
            </button>
            <span className="text-xs font-semibold opacity-80">{label("Answer", "رد")}</span>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
