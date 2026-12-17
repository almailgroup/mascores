import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Clock, Headphones, Loader2, Lock, Mic, MicOff, Pause, PhoneOff, Play, Radio, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/db";
import { Empty, Face, PanelHead, Pill, SearchField, Segmented, Spinner, actionBtn, actionDanger, card, useConfirm, when } from "./kit";

type Identity = { id: string; username: string | null; display_name: string | null; avatar_url: string | null };
type Room = { id: string; title: string; host_id: string; visibility: string; status: string; started_at: string; ended_at: string | null; match_id: string | null; room_kind: string | null };
type Recording = { id: string; room_id: string | null; host_id: string; title: string; audio_url: string; duration_seconds: number; created_at: string; is_public: boolean };

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const lasted = (from: string, to: string | null) => {
  const minutes = Math.max(1, Math.round(((to ? new Date(to).getTime() : Date.now()) - new Date(from).getTime()) / 60000));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};
const fullTime = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Recordings are private files, so the player asks for a short-lived link the first time it is played. */
async function playableUrl(audioUrl: string): Promise<string> {
  const marker = "/voice-recordings/";
  const index = audioUrl.indexOf(marker);
  if (index < 0) return audioUrl;
  const path = decodeURIComponent(audioUrl.slice(index + marker.length).split("?")[0] ?? "");
  const { data, error } = await supabase.storage.from("voice-recordings").createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}

/** Plays a recording right where it is, like a voice message. Only one plays at a time. */
let stopCurrent: (() => void) | null = null;
function VoiceNote({ recording }: { recording: Pick<Recording, "audio_url" | "duration_seconds"> }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "playing" | "paused">("idle");
  const [position, setPosition] = useState(0);
  const [length, setLength] = useState(recording.duration_seconds || 0);
  useEffect(() => () => { audio.current?.pause(); audio.current = null; }, []);

  const toggle = async () => {
    if (state === "playing") { audio.current?.pause(); setState("paused"); return; }
    try {
      if (!audio.current) {
        setState("loading");
        const element = new Audio(await playableUrl(recording.audio_url));
        element.ontimeupdate = () => setPosition(element.currentTime);
        element.onloadedmetadata = () => { if (Number.isFinite(element.duration)) setLength(element.duration); };
        element.onended = () => { setState("idle"); setPosition(0); };
        element.onpause = () => setState((current) => (current === "playing" ? "paused" : current));
        audio.current = element;
      }
      stopCurrent?.();
      stopCurrent = () => audio.current?.pause();
      await audio.current.play();
      setState("playing");
    } catch { setState("idle"); toast.error("This recording could not be played"); }
  };
  const seek = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!audio.current || !length) return;
    const box = event.currentTarget.getBoundingClientRect();
    audio.current.currentTime = Math.min(length, Math.max(0, ((event.clientX - box.left) / box.width) * length));
  };
  const progress = length ? Math.min(100, (position / length) * 100) : 0;
  return (
    <div className="mt-3 flex items-center gap-3 rounded-2xl bg-primary/10 p-2 pe-3">
      <button type="button" aria-label={state === "playing" ? "Pause recording" : "Play recording"} onClick={() => void toggle()} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-sm transition active:scale-95">
        {state === "loading" ? <Loader2 className="h-4 w-4 animate-spin" /> : state === "playing" ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 translate-x-px" />}
      </button>
      <div role="slider" aria-label="Recording position" aria-valuemin={0} aria-valuemax={Math.round(length)} aria-valuenow={Math.round(position)} tabIndex={0} onClick={seek} className="relative h-8 min-w-0 flex-1 cursor-pointer">
        <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-primary/20" />
        <div className="absolute start-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-primary" style={{ width: `${progress}%` }} />
        <div className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary shadow" style={{ left: `${progress}%` }} />
      </div>
      <span className="shrink-0 text-xs font-semibold tabular-nums text-primary">{clock(state === "idle" ? length : position)}</span>
    </div>
  );
}

/** Voice rooms and saved replays, with who hosted them, when, and playback in place. */
export function VoicePanel() {
  const qc = useQueryClient();
  const [view, setView] = useState<"rooms" | "replays">("rooms");
  const [search, setSearch] = useState("");
  const [ask, confirmDialog] = useConfirm();

  const data = useQuery({
    queryKey: ["admin", "voice-overview"],
    refetchInterval: 30_000,
    queryFn: async () => {
      const [rooms, recordings] = await Promise.all([
        supabase.from("voice_rooms").select("id,title,host_id,visibility,status,started_at,ended_at,match_id,room_kind").order("started_at", { ascending: false }).limit(200),
        supabase.from("voice_recordings").select("id,room_id,host_id,title,audio_url,duration_seconds,created_at,is_public").order("created_at", { ascending: false }).limit(200),
      ]);
      const roomRows = (rooms.data ?? []) as Room[];
      const recordingRows = (recordings.data ?? []) as Recording[];
      const ids = [...new Set([...roomRows, ...recordingRows].map((row) => row.host_id))];
      const identities = ids.length ? await supabase.rpc("social_identity", { _ids: ids }) : { data: [] };
      return { rooms: roomRows, recordings: recordingRows, people: new Map(((identities.data ?? []) as Identity[]).map((p) => [p.id, p])) };
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin", "voice-overview"] });
  const host = (id: string) => data.data?.people.get(id);
  const hostName = (id: string) => host(id)?.display_name ?? host(id)?.username ?? "Unknown host";
  const term = search.trim().toLowerCase();
  const matches = (title: string, hostId: string) => !term || title.toLowerCase().includes(term) || hostName(hostId).toLowerCase().includes(term) || (host(hostId)?.username ?? "").toLowerCase().includes(term);

  const endRoom = async (room: Room) => {
    if (!(await ask({ title: `End “${room.title}”?`, body: "Everyone in the room is disconnected.", action: "End room", danger: true }))) return;
    await supabase.rpc("voice_end_room", { _room_id: room.id });
    toast.success("Room ended");
    void refresh();
  };
  const deleteRoom = async (room: Room) => {
    if (!(await ask({ title: `Delete “${room.title}”?`, body: "The room is removed for good.", action: "Delete", danger: true }))) return;
    await supabase.rpc("voice_delete_room", { _room_id: room.id });
    void refresh();
  };
  const deleteRecording = async (recording: Recording) => {
    if (!(await ask({ title: `Delete the replay “${recording.title}”?`, body: "Nobody will be able to listen to it again.", action: "Delete", danger: true }))) return;
    await supabase.from("voice_recordings").delete().eq("id", recording.id);
    void refresh();
  };

  const rooms = (data.data?.rooms ?? []).filter((room) => matches(room.title, room.host_id));
  const recordings = (data.data?.recordings ?? []).filter((recording) => matches(recording.title, recording.host_id));
  const live = (data.data?.rooms ?? []).filter((room) => room.status === "live").length;
  const hostLine = (id: string) => (
    <div className="flex min-w-0 items-center gap-2.5">
      <Face src={host(id)?.avatar_url} name={hostName(id)} className="h-10 w-10" />
      <div className="min-w-0">
        <div className="truncate text-sm font-bold">{hostName(id)}</div>
        {host(id)?.username && <div className="truncate text-xs text-muted-foreground">@{host(id)?.username}</div>}
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-3xl">
      <PanelHead icon={Mic} title="Voice rooms" subtitle="Live rooms: tap Listen. Ended rooms play here only if the host recorded them." />
      <Segmented value={view} onChange={setView} options={[{ key: "rooms", label: "Rooms", icon: Radio, count: live }, { key: "replays", label: `Replays · ${data.data?.recordings.length ?? 0}`, icon: Play }]} />
      <SearchField value={search} onChange={setSearch} placeholder="Search a room title or host" />
      {data.isLoading && <Spinner />}

      {view === "rooms" && (
        <div className="space-y-2.5">
          {rooms.map((room) => {
            const recording = data.data?.recordings.find((item) => item.room_id === room.id);
            const isLive = room.status === "live";
            return (
              <div key={room.id} className={`${card} ${isLive ? "border-destructive/40" : ""}`}>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                  {hostLine(room.host_id)}
                  {isLive ? <Pill tone="danger"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-destructive" /> Live now</Pill> : <Pill>Ended</Pill>}
                </div>
                <div className="mt-2.5 text-sm font-semibold">{room.title}</div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {fullTime(room.started_at)}</span>
                  <span>{isLive ? `Running ${lasted(room.started_at, null)}` : `Lasted ${lasted(room.started_at, room.ended_at)}`}</span>
                  <span className="inline-flex items-center gap-1 capitalize">{room.visibility === "public" ? <Users className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />} {room.room_kind === "direct" ? "Private call" : room.visibility}</span>
                  {room.match_id && <Link to="/matches/$id" params={{ id: room.match_id }} className="font-semibold text-primary">Match room</Link>}
                </div>
                {recording ? <VoiceNote recording={recording} /> : isLive ? (
                  <Link to="/voice/$id" params={{ id: room.id }} className="mt-3 flex h-12 items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-sm transition active:scale-[0.98]"><Headphones className="h-4 w-4" /> Listen to this room now</Link>
                ) : (
                  <div className="mt-3 flex items-center gap-2 rounded-2xl bg-muted/60 px-3 py-2.5 text-xs text-muted-foreground"><MicOff className="h-4 w-4 shrink-0" /> The host did not record this room, so there is nothing to play back.</div>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {isLive && <button onClick={() => void endRoom(room)} className={actionDanger}><PhoneOff className="h-4 w-4" /> End room</button>}
                  <button onClick={() => void deleteRoom(room)} className={`${actionDanger} ms-auto`} aria-label="Delete room"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
            );
          })}
          {!data.isLoading && rooms.length === 0 && <Empty icon={Radio} title="No voice rooms" hint="Rooms appear here as soon as someone starts one." />}
        </div>
      )}

      {view === "replays" && (
        <div className="space-y-2.5">
          {recordings.map((recording) => (
            <div key={recording.id} className={card}>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                {hostLine(recording.host_id)}
                <button onClick={() => void deleteRecording(recording)} aria-label="Delete replay" className="grid h-10 w-10 place-items-center rounded-xl text-destructive hover:bg-destructive/10"><Trash2 className="h-4 w-4" /></button>
              </div>
              <div className="mt-2.5 text-sm font-semibold">{recording.title}</div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {fullTime(recording.created_at)}</span>
                <span>{when(recording.created_at)}</span>
                <Pill tone={recording.is_public ? "primary" : "muted"}>{recording.is_public ? "Public" : "Private"}</Pill>
              </div>
              <VoiceNote recording={recording} />
            </div>
          ))}
          {!data.isLoading && recordings.length === 0 && <Empty icon={Play} title="No recordings yet" hint="A room can only be played back when its host records it. None has been recorded so far." />}
        </div>
      )}
      {confirmDialog}
    </div>
  );
}
