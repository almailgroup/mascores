import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Camera, Check, Image as ImageIcon, Loader2, MessageCircle, Mic, MoreHorizontal, NotebookPen, Pencil, Phone, Search, Send, SendHorizontal, Square, Trash2, Undo2, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  canEditDirectMessage,
  canStartPrivateCall,
  canUnsendDirectMessage,
  conversationPeer,
  directMessageSchema,
  editDirectMessageSchema,
  latestConversations,
  isForwardedNote,
  visibleDirectMessages,
  type DirectMessage,
} from "@/lib/direct-message";
import { SwipeDeleteRow } from "@/components/swipe-delete-row";
import { VoiceMessagePlayer } from "@/components/voice-message-player";
import { startPrivateCall } from "@/components/private-calls";
import { useBlockedUsers } from "@/lib/blocks";
import { useKeyboardViewport } from "@/hooks/use-keyboard-viewport";

const MEDIA_BUCKET = "voice-message-media";

function PrivateMedia({ message, mine }: { message: DirectMessage; mine: boolean }) {
  const { lang } = useI18n();
  const media = useQuery({
    queryKey: ["private-message-media", message.attachment_path],
    enabled: !!message.attachment_path,
    staleTime: 4 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrl(message.attachment_path!, 300);
      if (error) throw error;
      return data.signedUrl;
    },
  });
  if (!message.attachment_path) return null;
  if (media.isLoading) return <div className="grid h-24 w-full min-w-48 place-items-center rounded-2xl bg-background/15"><Loader2 className="h-5 w-5 animate-spin" /></div>;
  if (!media.data) return <p className="text-xs opacity-80">{lang === "ar" ? "المرفق غير متاح" : "Attachment unavailable"}</p>;
  if (message.attachment_kind === "image") return <img src={media.data} alt={lang === "ar" ? "صورة خاصة" : "Private photo"} className="max-h-80 w-full rounded-2xl object-cover" />;
  return <VoiceMessagePlayer id={message.id} src={media.data} durationHint={message.attachment_duration_seconds} mine={mine} />;
}

export function VoiceMessages({ initialPeer, onConversationChange }: { initialPeer?: string; onConversationChange?: (open: boolean) => void }) {
  const { user } = useAuth();
  const { lang } = useI18n();
  const navigate = useNavigate();
  const label = (en: string, ar: string) => lang === "ar" ? ar : en;
  const qc = useQueryClient();
  const { isBlocked } = useBlockedUsers();
  const [peer, setPeer] = useState<string | null>(initialPeer && initialPeer !== user?.id ? initialPeer : null);
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [body, setBody] = useState("");
  const [editing, setEditing] = useState<DirectMessage | null>(null);
  const [actionTarget, setActionTarget] = useState<DirectMessage | null>(null);
  const [deleteChatTarget, setDeleteChatTarget] = useState<{ id: string; name: string } | null>(null);
  const [deletingChat, setDeletingChat] = useState(false);
  const [swipedId, setSwipedId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [calling, setCalling] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const recordingStream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const discardRecording = useRef(false);
  const recordStartedAt = useRef(0);
  // Sized to what is left above the keyboard, so the header stays put and the typing bar sits on the keyboard.
  const viewport = useKeyboardViewport(Boolean(peer));

  useEffect(() => { if (initialPeer && initialPeer !== user?.id) setPeer(initialPeer); }, [initialPeer, user?.id]);
  useEffect(() => { onConversationChange?.(Boolean(peer)); }, [peer, onConversationChange]);
  useEffect(() => () => { onConversationChange?.(false); }, [onConversationChange]);
  useEffect(() => { const timer = setTimeout(() => setTerm(search.trim()), 250); return () => clearTimeout(timer); }, [search]);
  useEffect(() => () => {
    discardRecording.current = true;
    if (recorder.current?.state === "recording") recorder.current.stop();
    recordingStream.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const people = useQuery({ queryKey: ["dm-people", term], enabled: !!user && term.length > 0, queryFn: async () => {
    const { data, error } = await supabase.rpc("voice_people", { _q: term, _admin: false });
    if (error) throw error;
    return (data ?? []).filter((person) => person.id !== user?.id);
  } });
  const messages = useQuery({ queryKey: ["voice-dm", user?.id, peer], enabled: !!user, queryFn: async () => {
    if (!user) return [] as DirectMessage[];
    let query = supabase.from("voice_direct_messages").select("id,sender_id,recipient_id,body,created_at,read_at,edited_at,attachment_path,attachment_kind,attachment_duration_seconds,message_origin").order("created_at", { ascending: false }).limit(200);
    if (peer) query = query.or(`and(sender_id.eq.${user.id},recipient_id.eq.${peer}),and(sender_id.eq.${peer},recipient_id.eq.${user.id})`);
    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []) as DirectMessage[];
  } });
  const deletions = useQuery({ queryKey: ["voice-dm-deletions", user?.id], enabled: !!user, queryFn: async () => {
    if (!user) return {} as Record<string, string>;
    const { data, error } = await supabase.from("voice_dm_deletions").select("peer_id,deleted_at").eq("user_id", user.id);
    if (error) throw error;
    const map: Record<string, string> = {};
    for (const row of data ?? []) map[row.peer_id] = row.deleted_at;
    return map;
  } });
  const visibleMessages = useMemo(
    () => (user ? visibleDirectMessages(messages.data ?? [], user.id, deletions.data) : []),
    [messages.data, user, deletions.data],
  );
  const identities = useQuery({ queryKey: ["dm-identities", messages.data?.map((row) => row.id), peer], enabled: !!user, queryFn: async () => {
    if (!user) return [];
    const ids = [...new Set([...(messages.data ?? []).map((row) => conversationPeer(row, user.id)), ...(peer ? [peer] : [])])];
    if (!ids.length) return [];
    const { data, error } = await supabase.rpc("social_identity", { _ids: ids });
    if (error) throw error;
    return data ?? [];
  } });
  const mutualFollow = useQuery({
    queryKey: ["mutual-follow", user?.id, peer],
    enabled: !!user && !!peer,
    queryFn: async () => {
      if (!user || !peer) return { iFollowPeer: false, peerFollowsMe: false };
      const { data, error } = await supabase
        .from("profile_follows")
        .select("follower_id,following_id")
        .or(`and(follower_id.eq.${user.id},following_id.eq.${peer}),and(follower_id.eq.${peer},following_id.eq.${user.id})`);
      if (error) throw error;
      const rows = data ?? [];
      return {
        iFollowPeer: rows.some((r) => r.follower_id === user.id && r.following_id === peer),
        peerFollowsMe: rows.some((r) => r.follower_id === peer && r.following_id === user.id),
      };
    },
  });

  useEffect(() => {
    if (!user) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => void qc.invalidateQueries({ queryKey: ["voice-dm", user.id] }), 100); };
    const channel = supabase.channel(`voice-dm-${user.id}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "voice_direct_messages", filter: `recipient_id=eq.${user.id}` }, refresh)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "voice_direct_messages", filter: `sender_id=eq.${user.id}` }, refresh)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "voice_direct_messages", filter: `sender_id=eq.${user.id}` }, refresh)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "voice_direct_messages", filter: `recipient_id=eq.${user.id}` }, refresh)
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "voice_direct_messages", filter: `sender_id=eq.${user.id}` }, refresh)
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "voice_direct_messages", filter: `recipient_id=eq.${user.id}` }, refresh)
      .subscribe();
    return () => { clearTimeout(timer); void supabase.removeChannel(channel); };
  }, [user?.id, qc]);

  useEffect(() => {
    if (!peer || !user || !messages.data) return;
    const unread = visibleMessages.filter((row) => row.recipient_id === user.id && !row.read_at);
    if (unread.length) void supabase.from("voice_direct_messages").update({ read_at: new Date().toISOString() }).in("id", unread.map((row) => row.id)).then(({ error }) => {
      if (!error) { void qc.invalidateQueries({ queryKey: ["voice-dm", user.id] }); void qc.invalidateQueries({ queryKey: ["voice-dm-unread", user.id] }); }
    });
  }, [visibleMessages, messages.data, peer, user?.id, qc]);

  // A conversation owns its scrolling: the page behind stays put and the view stays pinned to the newest message.
  useEffect(() => {
    if (!peer || typeof document === "undefined") return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [peer]);

  useEffect(() => { stickToBottom.current = true; }, [peer]);

  useEffect(() => {
    if (!peer) return;
    const list = listRef.current;
    if (list && stickToBottom.current) list.scrollTop = list.scrollHeight;
  }, [visibleMessages, messages.data, peer]);

  useEffect(() => {
    const list = listRef.current;
    if (peer && list && stickToBottom.current) list.scrollTop = list.scrollHeight;
  }, [viewport?.height, peer]);

  const trackBottom = () => {
    const list = listRef.current;
    if (!list) return;
    stickToBottom.current = list.scrollHeight - list.scrollTop - list.clientHeight < 120;
  };

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => {
      const seconds = Math.min(300, Math.floor((Date.now() - recordStartedAt.current) / 1000));
      setRecordSeconds(seconds);
      if (seconds >= 300) stopRecording();
    }, 250);
    return () => window.clearInterval(timer);
  }, [recording]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!user) return <div className="py-16 text-center"><MessageCircle className="mx-auto mb-4 h-10 w-10 text-muted-foreground" /><h2 className="mb-4 text-lg font-bold">{label("Your conversations", "محادثاتك")}</h2><Button asChild><Link to="/auth">{label("Sign in to message", "سجل الدخول للمراسلة")}</Link></Button></div>;

  const person = identities.data?.find((row) => row.id === peer) ?? people.data?.find((row) => row.id === peer);
  const blocked = isBlocked(peer ?? undefined);
  const callAllowed = canStartPrivateCall({
    callerId: user.id,
    peerId: peer,
    blocked,
    iFollowPeer: mutualFollow.data?.iFollowPeer ?? false,
    peerFollowsMe: mutualFollow.data?.peerFollowsMe ?? false,
  });
  const avatar = (url: string | null | undefined, size = "h-12 w-12") => <span className={`relative grid ${size} shrink-0 place-items-center overflow-hidden rounded-full bg-muted`}><UserRound className="h-6 w-6 text-muted-foreground" />{url && <img src={url} alt="" onError={(event) => { event.currentTarget.hidden = true; }} className="absolute inset-0 h-full w-full object-cover" />}</span>;

  const sendMedia = async (file: File, kind: "image" | "audio", duration?: number) => {
    if (!peer || blocked) return;
    if (file.size > 25 * 1024 * 1024) { toast.error(label("Files must be smaller than 25 MB", "يجب أن يكون الملف أصغر من ٢٥ ميغابايت")); return; }
    setSending(true);
    try {
      const extension = kind === "image" ? (file.type.split("/")[1]?.replace("jpeg", "jpg") ?? "jpg") : file.type.includes("mp4") ? "m4a" : "webm";
      const path = `${user.id}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from(MEDIA_BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false });
      if (uploadError) throw uploadError;
      const { error } = await supabase.from("voice_direct_messages").insert({ sender_id: user.id, recipient_id: peer, body: "", attachment_path: path, attachment_kind: kind, attachment_duration_seconds: duration ?? null });
      if (error) { await supabase.storage.from(MEDIA_BUCKET).remove([path]); throw error; }
      await qc.invalidateQueries({ queryKey: ["voice-dm", user.id] });
    } catch { toast.error(label("Could not send the attachment", "تعذر إرسال المرفق")); }
    finally { setSending(false); }
  };

  /** Photos picked together go out one after another, in the order chosen. */
  const sendPhotos = async (files: File[]) => {
    for (const file of files) await sendMedia(file, "image");
  };

  const stopRecording = (discard = false) => {
    discardRecording.current = discard;
    if (recorder.current?.state === "recording") recorder.current.stop();
    setRecording(false);
  };

  const beginRecording = async () => {
    if (!peer || blocked || sending || recording) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { toast.error(label("Voice notes are not supported here", "الرسائل الصوتية غير مدعومة هنا")); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      recordingStream.current = stream;
      chunks.current = [];
      discardRecording.current = false;
      const mime = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "video/webm"].find((type) => MediaRecorder.isTypeSupported(type));
      const mediaRecorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recorder.current = mediaRecorder;
      mediaRecorder.ondataavailable = (event) => { if (event.data.size) chunks.current.push(event.data); };
      mediaRecorder.onstop = () => {
        const seconds = Math.max(1, Math.min(300, Math.round((Date.now() - recordStartedAt.current) / 1000)));
        const blob = new Blob(chunks.current, { type: mediaRecorder.mimeType || "audio/webm" });
        stream.getTracks().forEach((track) => track.stop());
        recordingStream.current = null;
        if (!discardRecording.current && blob.size > 500 && peer) void sendMedia(new File([blob], `voice-note.${mediaRecorder.mimeType.includes("mp4") ? "m4a" : "webm"}`, { type: blob.type }), "audio", seconds);
        chunks.current = [];
      };
      recordStartedAt.current = Date.now();
      setRecordSeconds(0);
      setRecording(true);
      mediaRecorder.start(500);
    } catch { toast.error(label("Allow microphone access to record a voice note", "اسمح بالوصول للميكروفون لتسجيل رسالة صوتية")); }
  };

  const call = async () => {
    if (!peer || !callAllowed || calling) return;
    setCalling(true);
    try { const roomId = await startPrivateCall(user.id, peer); await navigate({ to: "/voice/$id", params: { id: roomId } }); }
    catch (err) {
      const msg = err instanceof Error && err.message === "MUTUAL_FOLLOW_REQUIRED"
        ? label("You both need to follow each other to start a call", "يجب أن يتابع كل منكما الآخر لبدء مكالمة")
        : label("Could not start the private call", "تعذر بدء المكالمة الخاصة");
      toast.error(msg);
    }
    finally { setCalling(false); }
  };

  const beginEdit = (row: DirectMessage) => {
    if (!canEditDirectMessage(row, user.id)) return;
    setActionTarget(null);
    setEditing(row);
    setBody(row.body);
    window.setTimeout(() => composerRef.current?.focus(), 20);
  };

  const cancelEdit = () => {
    setEditing(null);
    setBody("");
  };

  const unsendMessage = async (row: DirectMessage) => {
    if (!canUnsendDirectMessage(row, user.id)) return;
    setActionTarget(null);
    if (editing?.id === row.id) cancelEdit();
    const prev = qc.getQueryData<DirectMessage[]>(["voice-dm", user.id, peer]);
    qc.setQueryData<DirectMessage[]>(["voice-dm", user.id, peer], (cur) => (cur ?? []).filter((m) => m.id !== row.id));
    const { error } = await supabase.from("voice_direct_messages").delete().eq("id", row.id).eq("sender_id", user.id);
    if (error) {
      qc.setQueryData(["voice-dm", user.id, peer], prev);
      toast.error(label("Could not unsend the message", "تعذر إلغاء إرسال الرسالة"));
      return;
    }
    if (row.attachment_path) void supabase.storage.from(MEDIA_BUCKET).remove([row.attachment_path]);
    void qc.invalidateQueries({ queryKey: ["voice-dm", user.id] });
    void qc.invalidateQueries({ queryKey: ["voice-dm-unread", user.id] });
  };

  const confirmDeleteChat = async () => {
    if (!deleteChatTarget || deletingChat) return;
    setDeletingChat(true);
    const targetId = deleteChatTarget.id;
    const deletedAt = new Date().toISOString();
    try {
      const { error } = await supabase
        .from("voice_dm_deletions")
        .upsert({ user_id: user.id, peer_id: targetId, deleted_at: deletedAt }, { onConflict: "user_id,peer_id" });
      if (error) throw error;
      await supabase.from("voice_direct_messages").update({ read_at: deletedAt }).eq("sender_id", targetId).eq("recipient_id", user.id).is("read_at", null);
      qc.setQueryData<Record<string, string>>(["voice-dm-deletions", user.id], (cur) => ({ ...(cur ?? {}), [targetId]: deletedAt }));
      setDeleteChatTarget(null);
      void qc.invalidateQueries({ queryKey: ["voice-dm", user.id] });
      void qc.invalidateQueries({ queryKey: ["voice-dm-unread", user.id] });
      toast.success(label("Chat deleted", "تم حذف المحادثة"));
    } catch {
      toast.error(label("Could not delete this chat", "تعذر حذف هذه المحادثة"));
    } finally {
      setDeletingChat(false);
    }
  };

  const conversations = latestConversations(messages.data ?? [], user.id, deletions.data);
  const shortWhen = (iso: string) => {
    const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    if (minutes < 1) return label("now", "الآن");
    if (minutes < 60) return label(`${minutes}m`, `${minutes} د`);
    const hours = Math.round(minutes / 60);
    if (hours < 24) return label(`${hours}h`, `${hours} س`);
    const days = Math.round(hours / 24);
    return days < 7 ? label(`${days}d`, `${days} ي`) : label(`${Math.round(days / 7)}w`, `${Math.round(days / 7)} أ`);
  };

  return <section className="min-w-0">
    {peer && typeof document !== "undefined" && createPortal(
      <div dir={lang === "ar" ? "rtl" : "ltr"} data-no-gesture data-no-pull-refresh className="fixed inset-0 z-[100]">
        {/* Painted far past the screen edge, so nothing dark shows behind or around the keyboard. */}
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[200lvh] bg-background" />
        <div className="absolute inset-x-0 mx-auto flex w-full max-w-3xl flex-col bg-background" style={viewport ? { top: `${viewport.top}px`, height: `${viewport.height}px` } : { top: 0, height: "100%" }}>
          <header className="flex shrink-0 items-center gap-1.5 border-b border-border/60 bg-background px-1.5 pb-2" style={{ paddingTop: "max(0.5rem, var(--sa-top))" }}>
            <Button variant="ghost" size="icon" aria-label={label("Back to messages", "العودة للمحادثات")} className="h-10 w-10 shrink-0 rounded-full" onClick={() => { setPeer(null); cancelEdit(); }}><ArrowLeft className="h-6 w-6 rtl:rotate-180" /></Button>
            {person?.username ? (
              <Link to="/u/$username" params={{ username: person.username }} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl py-0.5 transition hover:opacity-80">
                {avatar(person?.avatar_url, "h-10 w-10")}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[0.95rem] font-bold leading-tight">{person?.display_name ?? person.username}</p>
                  <p className="truncate text-xs leading-tight text-muted-foreground">@{person.username}</p>
                </div>
              </Link>
            ) : (
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                {avatar(person?.avatar_url, "h-10 w-10")}
                <div className="min-w-0 flex-1"><p className="truncate text-[0.95rem] font-bold">{person?.display_name ?? label("Conversation", "محادثة")}</p></div>
              </div>
            )}
            {callAllowed && <Button variant="outline" size="icon" disabled={calling} onClick={() => void call()} aria-label={label("Start private audio call", "بدء مكالمة صوتية خاصة")} className="h-10 w-10 shrink-0 rounded-full border-0 bg-transparent text-foreground shadow-none">{calling ? <Loader2 className="h-5 w-5 animate-spin" /> : <Phone className="h-[1.35rem] w-[1.35rem]" />}</Button>}
          </header>
          <div ref={listRef} onScroll={trackBottom} className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto overscroll-contain px-3 py-3">
        {messages.isLoading && <Loader2 className="mx-auto animate-spin" />}
        {!blocked && [...visibleMessages].reverse().map((row) => {
          const mine = row.sender_id === user.id;
          const fromNotes = isForwardedNote(row);
          return <div key={row.id} className={`group flex items-end gap-1.5 ${mine ? "justify-end" : "justify-start"}`}>
            {mine && (
              <button
                type="button"
                onClick={() => setActionTarget(row)}
                aria-label={label("Message options", "خيارات الرسالة")}
                className="mb-1 grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            )}
            <div
              onClick={mine ? () => setActionTarget(row) : undefined}
              className={`max-w-[80%] min-w-0 break-words px-3.5 py-2 ${fromNotes ? `rounded-2xl border border-primary/25 border-s-4 border-s-primary bg-primary/5 text-foreground ${mine ? "cursor-pointer" : ""}` : `rounded-[1.35rem] ${mine ? "cursor-pointer rounded-ee-md bg-primary text-primary-foreground" : "rounded-es-md bg-muted text-foreground"}`} ${editing?.id === row.id ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : ""}`}
            >
              {fromNotes && <div className="mb-3 flex items-center gap-2 border-b border-primary/15 pb-2.5 text-xs font-semibold text-primary"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-primary/10"><NotebookPen className="h-4 w-4" /></span>{label("From notes", "من الملاحظات")}</div>}
              <PrivateMedia message={row} mine={mine} />
              {row.body && <p className={`whitespace-pre-wrap text-[0.95rem] leading-snug ${row.attachment_path ? "mt-2" : ""}`}>{row.body}</p>}
              <p className="mt-0.5 text-end text-[10px] opacity-70">
                {row.edited_at ? `${label("Edited", "معدّلة")} · ` : ""}
                {new Date(row.created_at).toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" })}
                {mine && row.read_at ? ` · ${label("Seen", "مقروءة")}` : ""}
              </p>
            </div>
          </div>;
        })}
        {blocked && <p className="text-center text-sm text-muted-foreground">{label("This account is blocked", "هذا الحساب محظور")}</p>}
          </div>
          <div className="shrink-0 bg-background px-3 pt-1.5" style={{ paddingBottom: viewport?.keyboardOpen ? "0.5rem" : "max(0.5rem, var(--sa-bottom))" }}>
        {editing && (
          <div className="mb-2 flex items-center gap-2 rounded-2xl border border-primary/30 bg-primary/10 px-3.5 py-2 text-xs">
            <Pencil className="h-3.5 w-3.5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="font-bold text-primary">{label("Editing message", "تعديل الرسالة")}</p>
              <p className="truncate text-muted-foreground">{editing.body}</p>
            </div>
            <button type="button" onClick={cancelEdit} aria-label={label("Cancel edit", "إلغاء التعديل")} className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-background/60">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        {recording ? <div className="flex min-h-12 items-center gap-3 rounded-[1.6rem] bg-muted py-1.5 pe-1.5 ps-4">
          <span className="relative flex h-3 w-3"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-destructive opacity-60" /><span className="relative inline-flex h-3 w-3 rounded-full bg-destructive" /></span>
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{label("Recording voice note", "جارٍ تسجيل رسالة صوتية")}</p><p className="text-xs tabular-nums text-muted-foreground">{Math.floor(recordSeconds / 60)}:{String(recordSeconds % 60).padStart(2, "0")} / 5:00</p></div>
          <Button type="button" variant="ghost" size="icon" onClick={() => stopRecording(true)} aria-label={label("Discard recording", "حذف التسجيل")} className="h-9 w-9 shrink-0 rounded-full"><Trash2 className="h-5 w-5 text-destructive" /></Button>
          <Button type="button" size="icon" onClick={() => stopRecording()} aria-label={label("Send voice note", "إرسال الرسالة الصوتية")} className="h-9 w-9 shrink-0 rounded-full"><Square className="h-3.5 w-3.5 fill-current" /></Button>
        </div> : <form className="flex min-h-12 items-end gap-1 rounded-[1.6rem] bg-muted p-1.5" onSubmit={async (event) => {
          event.preventDefault(); if (sending || blocked) return;
          if (editing) {
            const parsed = editDirectMessageSchema.safeParse({ body }); if (!parsed.success) return;
            if (parsed.data.body === editing.body) { cancelEdit(); return; }
            setSending(true);
            try {
              const { error } = await supabase.from("voice_direct_messages").update({ body: parsed.data.body }).eq("id", editing.id).eq("sender_id", user.id);
              if (error) throw error;
              cancelEdit();
              await qc.invalidateQueries({ queryKey: ["voice-dm", user.id] });
            } catch { toast.error(label("Could not edit the message", "تعذر تعديل الرسالة")); }
            finally { setSending(false); }
            return;
          }
          const parsed = directMessageSchema.safeParse({ recipientId: peer, body }); if (!parsed.success) return;
          setSending(true);
          try {
            const { error } = await supabase.from("voice_direct_messages").insert({ sender_id: user.id, recipient_id: parsed.data.recipientId, body: parsed.data.body });
            if (error) throw error;
            setBody(""); await qc.invalidateQueries({ queryKey: ["voice-dm", user.id] });
          } catch { toast.error(label("Message not sent. This conversation may be unavailable.", "لم تُرسل الرسالة. قد تكون هذه المحادثة غير متاحة.")); }
          finally { setSending(false); }
        }}>
          {!editing && <>
            <input ref={fileInput} type="file" accept="image/*" multiple className="hidden" onChange={(event) => { const files = [...(event.target.files ?? [])].slice(0, 10); event.currentTarget.value = ""; void sendPhotos(files); }} />
            <Button type="button" size="icon" onClick={() => toast(label("Camera is not available yet", "الكاميرا غير متاحة بعد"))} aria-label={label("Camera", "الكاميرا")} className="h-9 w-9 shrink-0 rounded-full"><Camera className="h-[1.15rem] w-[1.15rem]" /></Button>
          </>}
          <textarea ref={composerRef} aria-label={editing ? label("Edit message", "تعديل الرسالة") : label("Message", "رسالة")} placeholder={editing ? label("Edit message…", "عدّل الرسالة…") : label("Message…", "رسالة…")} disabled={blocked} maxLength={2000} rows={1} value={body} onChange={(event) => setBody(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} className="max-h-28 min-w-0 flex-1 resize-none self-center bg-transparent px-2 py-1.5 text-base leading-6 outline-hidden placeholder:text-muted-foreground" />
          {!editing && !body.trim() && <>
            <Button type="button" variant="ghost" size="icon" disabled={sending || blocked} onClick={() => void beginRecording()} aria-label={label("Record a voice note", "تسجيل رسالة صوتية")} className="h-9 w-9 shrink-0 rounded-full text-foreground hover:bg-background/60"><Mic className="h-[1.35rem] w-[1.35rem]" /></Button>
            <Button type="button" variant="ghost" size="icon" disabled={sending || blocked} onClick={() => fileInput.current?.click()} aria-label={label("Send photos", "إرسال صور")} className="h-9 w-9 shrink-0 rounded-full text-foreground hover:bg-background/60">{sending ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImageIcon className="h-[1.35rem] w-[1.35rem]" />}</Button>
          </>}
          {(editing || body.trim()) && <button type="submit" disabled={sending || blocked || !body.trim()} aria-label={editing ? label("Save edit", "حفظ التعديل") : label("Send message", "إرسال الرسالة")} className="glass-send grid h-9 w-12 shrink-0 place-items-center rounded-full transition active:scale-90 disabled:opacity-50">{sending ? <Loader2 className="h-5 w-5 animate-spin" /> : editing ? <Check className="h-5 w-5" /> : <SendHorizontal className="h-5 w-5 rtl:-scale-x-100" />}</button>}
        </form>}
          </div>
        </div>
      </div>,
      document.body,
    )}
    {!peer && <>
      <div className="my-3 flex h-10 items-center gap-2 rounded-xl bg-muted px-3"><Search className="h-4 w-4 shrink-0 text-muted-foreground" /><input aria-label={label("Find someone to message", "ابحث عن شخص لمراسلته")} placeholder={label("Search people", "ابحث عن الأشخاص")} value={search} onChange={(event) => setSearch(event.target.value)} autoCorrect="off" autoCapitalize="none" spellCheck={false} className="h-10 min-w-0 flex-1 bg-transparent text-base outline-hidden placeholder:text-muted-foreground" />{search && <button type="button" onClick={() => setSearch("")} aria-label={label("Clear search", "مسح البحث")} className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-muted-foreground/40 text-background"><X className="h-3 w-3" /></button>}</div>
      {!term && <div><div className="flex items-center justify-between gap-3 px-1 pb-1.5 pt-1"><span className="text-[0.95rem] font-bold">{label("Recent conversations", "المحادثات الأخيرة")}</span>{conversations.length > 0 && <span className="shrink-0 text-[11px] text-muted-foreground">{label("Swipe to delete", "اسحب للحذف")}</span>}</div><div className="-mx-4">{conversations.map((message) => {
        const id = conversationPeer(message, user.id); const who = identities.data?.find((p) => p.id === id);
        const displayName = who?.display_name ?? who?.username ?? label("Conversation", "محادثة");
        const contentPreview = message.body || (message.attachment_kind === "image" ? label("Photo", "صورة") : message.attachment_kind === "audio" ? label("Voice message", "رسالة صوتية") : "");
        const preview = isForwardedNote(message) ? `${label("From notes", "من الملاحظات")} · ${contentPreview}` : contentPreview;
        const unread = message.recipient_id === user.id && !message.read_at;
        return <SwipeDeleteRow key={id} surfaceClassName="bg-background" rtl={lang === "ar"} open={swipedId === id} onOpenChange={(next) => setSwipedId(next ? id : null)} onDelete={() => { setSwipedId(null); setDeleteChatTarget({ id, name: displayName }); }} deleteLabel={label("Delete", "حذف")}>
          <button type="button" onClick={() => setPeer(id)} className="flex w-full min-w-0 items-center gap-3 px-4 py-2 text-start transition-colors duration-200 hover:bg-muted/40">
            {avatar(who?.avatar_url, "h-14 w-14")}
            <span className="min-w-0 flex-1">
              <span className={`block truncate text-[0.95rem] ${unread ? "font-bold" : "font-medium"}`}>{displayName}</span>
              <span className={`mt-0.5 flex min-w-0 items-center gap-1 text-[0.82rem] ${unread ? "font-semibold text-foreground" : "text-muted-foreground"}`}><span className="truncate">{preview}</span><span className="shrink-0 font-normal text-muted-foreground">· {shortWhen(message.created_at)}</span></span>
            </span>
            {unread && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-primary" />}
          </button>
        </SwipeDeleteRow>;
      })}</div>{conversations.length === 0 && !messages.isLoading && <div className="px-5 py-12 text-center"><MessageCircle className="mx-auto mb-3 h-8 w-8 text-muted-foreground" /><p className="text-sm font-semibold">{label("No conversations yet", "لا توجد محادثات بعد")}</p><p className="mt-1 text-xs text-muted-foreground">{label("Search for a person above to send your first message.", "ابحث عن شخص أعلاه لإرسال أول رسالة.")}</p></div>}</div>}
      {term && <div><h2 className="px-1 pb-1.5 pt-1 text-[0.95rem] font-bold">{label("People", "الأشخاص")}</h2>{people.isLoading ? <Loader2 className="mx-auto my-8 h-5 w-5 animate-spin" /> : <div className="-mx-4">{people.data?.filter((p) => !isBlocked(p.id)).map((p) => <button type="button" key={p.id} onClick={() => { setPeer(p.id); setSearch(""); setTerm(""); }} className="flex w-full min-w-0 items-center gap-3 px-4 py-2 text-start hover:bg-muted/40">{avatar(p.avatar_url, "h-14 w-14")}<span className="min-w-0 flex-1"><span className="block truncate text-[0.95rem] font-semibold">{p.display_name ?? p.username}</span><span className="block truncate text-[0.82rem] text-muted-foreground">@{p.username}</span></span><Send className="h-4 w-4 shrink-0 text-primary" /></button>)}</div>}</div>}
    </>}
    {(messages.isError || people.isError) && <Button variant="outline" className="mt-3" onClick={() => { void messages.refetch(); void people.refetch(); }}>{label("Try again", "حاول مجددًا")}</Button>}

    {actionTarget && typeof document !== "undefined" && createPortal(
      <div
        dir={lang === "ar" ? "rtl" : "ltr"}
        className="fixed inset-0 z-[160] flex items-end justify-center bg-foreground/45 p-3 backdrop-blur-xs sm:items-center"
        onClick={() => setActionTarget(null)}
      >
        <div
          className="w-full max-w-sm overflow-hidden rounded-3xl border border-border bg-card p-2 pb-[max(0.5rem,var(--sa-bottom))] shadow-2xl"
          onClick={(event) => event.stopPropagation()}
        >
          {actionTarget.body && <p className="line-clamp-2 border-b border-border/70 px-3.5 py-2.5 text-xs text-muted-foreground">{actionTarget.body}</p>}
          {canEditDirectMessage(actionTarget, user.id) && (
            <button
              type="button"
              onClick={() => beginEdit(actionTarget)}
              className="flex w-full items-center gap-3 rounded-2xl px-3.5 py-3 text-sm font-semibold transition hover:bg-muted"
            >
              <Pencil className="h-4 w-4 text-primary" />
              <span>{label("Edit message", "تعديل الرسالة")}</span>
            </button>
          )}
          {canUnsendDirectMessage(actionTarget, user.id) && (
            <button
              type="button"
              onClick={() => void unsendMessage(actionTarget)}
              className="flex w-full items-center gap-3 rounded-2xl px-3.5 py-3 text-sm font-semibold text-destructive transition hover:bg-destructive/10"
            >
              <Undo2 className="h-4 w-4" />
              <span>{label("Unsend message", "إلغاء إرسال الرسالة")}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActionTarget(null)}
            className="mt-1 w-full rounded-2xl bg-muted/60 py-2.5 text-sm font-semibold text-muted-foreground transition hover:bg-muted"
          >
            {label("Cancel", "إلغاء")}
          </button>
        </div>
      </div>,
      document.body,
    )}

    <Dialog open={!!deleteChatTarget} onOpenChange={(open) => { if (!deletingChat && !open) setDeleteChatTarget(null); }}>
      <DialogContent dir={lang === "ar" ? "rtl" : "ltr"} className="z-[160] w-[calc(100%-2rem)] max-w-sm rounded-3xl border-border/80 bg-card p-6 shadow-2xl" overlayClassName="z-[159] bg-foreground/50 backdrop-blur-xs">
        <DialogHeader>
          <DialogTitle>{label("Delete chat?", "حذف المحادثة؟")}</DialogTitle>
          <DialogDescription>
            {label(
              `Remove your conversation with ${deleteChatTarget?.name ?? ""} from Messages. New messages will start it fresh.`,
              `سيتم إزالة محادثتك مع ${deleteChatTarget?.name ?? ""} من الرسائل. الرسائل الجديدة ستبدأها من جديد.`,
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="mt-2 grid grid-cols-2 gap-2.5">
          <Button type="button" variant="outline" disabled={deletingChat} onClick={() => setDeleteChatTarget(null)} className="rounded-2xl">
            {label("Cancel", "إلغاء")}
          </Button>
          <Button type="button" variant="destructive" disabled={deletingChat} onClick={() => void confirmDeleteChat()} className="rounded-2xl">
            {deletingChat ? <Loader2 className="h-4 w-4 animate-spin" /> : label("Delete", "حذف")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  </section>;
}
