import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Loader2, Phone, PhoneOff, UserRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";

/** Creates or reuses the single invitation-only audio room for two people. */
export async function startPrivateCall(callerId: string, peerId: string) {
  if (callerId === peerId) throw new Error("Choose another person");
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
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const label = (en: string, ar: string) => lang === "ar" ? ar : en;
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
  if (!incoming.data) return null;
  const call = incoming.data;
  const name = call.caller?.display_name ?? call.caller?.username ?? label("MaScores user", "مستخدم MaScores");
  return <section className="mb-4 overflow-hidden rounded-3xl border border-primary/30 bg-primary/8 p-4 shadow-sm" aria-live="polite">
    <div className="flex items-center gap-3">
      <span className="relative grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-full bg-primary/15 text-primary">
        <UserRound className="h-6 w-6" />
        {call.caller?.avatar_url && <img src={call.caller.avatar_url} alt="" className="absolute inset-0 h-full w-full object-cover" />}
        <span className="absolute -bottom-1 -end-1 grid h-5 w-5 place-items-center rounded-full bg-primary text-primary-foreground ring-2 ring-background"><Phone className="h-3 w-3" /></span>
      </span>
      <div className="min-w-0 flex-1"><p className="truncate text-sm font-black">{name}</p><p className="mt-0.5 text-xs font-semibold text-primary">{label("Incoming private audio call", "مكالمة صوتية خاصة واردة")}</p></div>
    </div>
    <div className="mt-4 grid grid-cols-2 gap-2">
      <Button variant="outline" disabled={busy} onClick={async () => { setBusy(true); const { error } = await supabase.rpc("voice_end_private_call", { _room_id: call.id }); setBusy(false); if (error) toast.error(label("Could not decline", "تعذر الرفض")); else await qc.invalidateQueries({ queryKey: ["private-call-incoming"] }); }} className="rounded-2xl border-destructive/30 text-destructive"><PhoneOff className="h-4 w-4" />{label("Decline", "رفض")}</Button>
      <Button disabled={busy} onClick={() => void navigate({ to: "/voice/$id", params: { id: call.id } })} className="rounded-2xl">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Phone className="h-4 w-4" />}{label("Answer", "رد")}</Button>
    </div>
  </section>;
}
