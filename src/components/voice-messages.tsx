import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ImagePlus, Loader2, MessageCircle, Mic, Phone, Search, Send, Square, Trash2, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { conversationPeer, directMessageSchema, latestConversations, type DirectMessage } from "@/lib/direct-message";
import { BlockUserButton } from "@/components/block-user-button";
import { SocialReport } from "@/components/social-report";
import { PrivateCallAlerts, startPrivateCall } from "@/components/private-calls";
import { useBlockedUsers } from "@/lib/blocks";

const MEDIA_BUCKET = "voice-message-media";

function PrivateMedia({ message }: { message: DirectMessage }) {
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
  return <div className="min-w-56"><audio src={media.data} controls preload="metadata" className="h-11 w-full max-w-72" />{message.attachment_duration_seconds && <p className="mt-1 text-[10px] opacity-70">{Math.floor(message.attachment_duration_seconds / 60)}:{String(message.attachment_duration_seconds % 60).padStart(2, "0")}</p>}</div>;
}

export function VoiceMessages({ initialPeer }: { initialPeer?: string }) {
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
  const [sending, setSending] = useState(false);
  const [calling, setCalling] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const end = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const recordingStream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const discardRecording = useRef(false);
  const recordStartedAt = useRef(0);

  useEffect(() => { if (initialPeer && initialPeer !== user?.id) setPeer(initialPeer); }, [initialPeer, user?.id]);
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
    let query = supabase.from("voice_direct_messages").select("id,sender_id,recipient_id,body,created_at,read_at,attachment_path,attachment_kind,attachment_duration_seconds").order("created_at", { ascending: false }).limit(200);
    if (peer) query = query.or(`and(sender_id.eq.${user.id},recipient_id.eq.${peer}),and(sender_id.eq.${peer},recipient_id.eq.${user.id})`);
    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []) as DirectMessage[];
  } });
  const identities = useQuery({ queryKey: ["dm-identities", messages.data?.map((row) => row.id), peer], enabled: !!user, queryFn: async () => {
    if (!user) return [];
    const ids = [...new Set([...(messages.data ?? []).map((row) => conversationPeer(row, user.id)), ...(peer ? [peer] : [])])];
    if (!ids.length) return [];
    const { data, error } = await supabase.rpc("social_identity", { _ids: ids });
    if (error) throw error;
    return data ?? [];
  } });

  useEffect(() => {
    if (!user) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => void qc.invalidateQueries({ queryKey: ["voice-dm", user.id] }), 100); };
    const channel = supabase.channel(`voice-dm-${user.id}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "voice_direct_messages", filter: `recipient_id=eq.${user.id}` }, refresh)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "voice_direct_messages", filter: `sender_id=eq.${user.id}` }, refresh)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "voice_direct_messages", filter: `sender_id=eq.${user.id}` }, refresh).subscribe();
    return () => { clearTimeout(timer); void supabase.removeChannel(channel); };
  }, [user?.id, qc]);

  useEffect(() => {
    if (!peer || !user || !messages.data) return;
    end.current?.scrollIntoView({ block: "nearest" });
    const unread = messages.data.filter((row) => row.recipient_id === user.id && !row.read_at);
    if (unread.length) void supabase.from("voice_direct_messages").update({ read_at: new Date().toISOString() }).in("id", unread.map((row) => row.id)).then(({ error }) => {
      if (!error) { void qc.invalidateQueries({ queryKey: ["voice-dm", user.id] }); void qc.invalidateQueries({ queryKey: ["voice-dm-unread", user.id] }); }
    });
  }, [messages.data, peer, user?.id, qc]);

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
  const avatar = (url: string | null | undefined, size = "h-12 w-12") => <span className={`relative grid ${size} shrink-0 place-items-center overflow-hidden rounded-full bg-muted`}><UserRound className="h-6 w-6 text-muted-foreground" />{url && <img src={url} alt="" onError={(event) => { event.currentTarget.hidden = true; }} className="absolute inset-0 h-full w-full object-cover" />}</span>;

  const sendMedia = async (file: File, kind: "image" | "audio", duration?: number) => {
    if (!peer || blocked || sending) return;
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
    if (!peer || blocked || calling) return;
    setCalling(true);
    try { const roomId = await startPrivateCall(user.id, peer); await navigate({ to: "/voice/$id", params: { id: roomId } }); }
    catch { toast.error(label("Could not start the private call", "تعذر بدء المكالمة الخاصة")); }
    finally { setCalling(false); }
  };

  return <section className="min-w-0" data-no-gesture>
    <PrivateCallAlerts />
    {peer ? <>
      <div className="flex items-center gap-2 border-b border-border py-3">
        <Button variant="ghost" size="icon" aria-label={label("Back to messages", "العودة للمحادثات")} onClick={() => { setPeer(null); setBody(""); }}><ArrowLeft className="h-5 w-5 rtl:rotate-180" /></Button>
        {avatar(person?.avatar_url)}
        <div className="min-w-0 flex-1"><p className="truncate font-bold">{person?.display_name ?? person?.username ?? label("Conversation", "محادثة")}</p>{person?.username && <Link to="/u/$username" params={{ username: person.username }} className="text-xs text-muted-foreground">@{person.username}</Link>}</div>
        <Button variant="outline" size="icon" disabled={blocked || calling} onClick={() => void call()} aria-label={label("Start private audio call", "بدء مكالمة صوتية خاصة")} className="h-10 w-10 shrink-0 rounded-full border-primary/30 text-primary">{calling ? <Loader2 className="h-4 w-4 animate-spin" /> : <Phone className="h-4 w-4" />}</Button>
        <SocialReport targetUserId={peer} compact /><BlockUserButton targetUserId={peer} name={person?.display_name ?? person?.username ?? ""} className="h-8 w-8 shrink-0" />
      </div>
      <div className="flex h-[48dvh] min-h-52 flex-col gap-3 overflow-y-auto overscroll-contain py-5">
        {messages.isLoading && <Loader2 className="mx-auto animate-spin" />}
        {!blocked && [...(messages.data ?? [])].reverse().map((row) => <div key={row.id} className={`max-w-[88%] break-words rounded-3xl px-3.5 py-2.5 shadow-xs ${row.sender_id === user.id ? "ms-auto rounded-br-md bg-primary text-primary-foreground" : "me-auto rounded-bl-md border border-border/70 bg-card text-foreground"}`}>
          <PrivateMedia message={row} />
          {row.body && <p className={`whitespace-pre-wrap px-1 text-sm ${row.attachment_path ? "mt-2" : ""}`}>{row.body}</p>}
          <p className="mt-1 px-1 text-end text-[10px] opacity-70">{new Date(row.created_at).toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" })}{row.sender_id === user.id && row.read_at ? ` · ${label("Seen", "مقروءة")}` : ""}</p>
        </div>)}
        {blocked && <p className="text-center text-sm text-muted-foreground">{label("This account is blocked", "هذا الحساب محظور")}</p>}<div ref={end} />
      </div>
      {recording ? <div className="sticky bottom-24 z-10 flex items-center gap-3 rounded-3xl border border-destructive/30 bg-card p-3 shadow-lg">
        <span className="relative flex h-3 w-3"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-destructive opacity-60" /><span className="relative inline-flex h-3 w-3 rounded-full bg-destructive" /></span>
        <div className="min-w-0 flex-1"><p className="text-sm font-bold">{label("Recording voice note", "جارٍ تسجيل رسالة صوتية")}</p><p className="text-xs tabular-nums text-muted-foreground">{Math.floor(recordSeconds / 60)}:{String(recordSeconds % 60).padStart(2, "0")} / 5:00</p></div>
        <Button type="button" variant="ghost" size="icon" onClick={() => stopRecording(true)} aria-label={label("Discard recording", "حذف التسجيل")}><Trash2 className="h-5 w-5 text-destructive" /></Button>
        <Button type="button" size="icon" onClick={() => { if (recordSeconds >= 300) stopRecording(); else stopRecording(); }} aria-label={label("Send voice note", "إرسال الرسالة الصوتية")} className="rounded-full"><Square className="h-4 w-4 fill-current" /></Button>
      </div> : <form className="sticky bottom-24 z-10 flex items-end gap-1.5 rounded-3xl border border-border/80 bg-card/95 p-2 shadow-lg backdrop-blur-xl" onSubmit={async (event) => {
        event.preventDefault(); if (sending || blocked) return;
        const parsed = directMessageSchema.safeParse({ recipientId: peer, body }); if (!parsed.success) return;
        setSending(true);
        try {
          const { error } = await supabase.from("voice_direct_messages").insert({ sender_id: user.id, recipient_id: parsed.data.recipientId, body: parsed.data.body });
          if (error) throw error;
          setBody(""); await qc.invalidateQueries({ queryKey: ["voice-dm", user.id] });
        } catch { toast.error(label("Message not sent. This conversation may be unavailable.", "لم تُرسل الرسالة. قد تكون هذه المحادثة غير متاحة.")); }
        finally { setSending(false); }
      }}>
        <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void sendMedia(file, "image"); event.currentTarget.value = ""; }} />
        <Button type="button" variant="ghost" size="icon" disabled={sending || blocked} onClick={() => fileInput.current?.click()} aria-label={label("Send a photo", "إرسال صورة")} className="mb-0.5 shrink-0 rounded-full text-muted-foreground"><ImagePlus className="h-5 w-5" /></Button>
        <Button type="button" variant="ghost" size="icon" disabled={sending || blocked} onClick={() => void beginRecording()} aria-label={label("Record a voice note", "تسجيل رسالة صوتية")} className="mb-0.5 shrink-0 rounded-full text-primary"><Mic className="h-5 w-5" /></Button>
        <textarea aria-label={label("Message", "رسالة")} placeholder={label("Message…", "رسالة…")} disabled={blocked} maxLength={2000} rows={1} value={body} onChange={(event) => setBody(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} className="max-h-28 min-w-0 flex-1 resize-none self-center rounded-2xl bg-transparent px-2 py-2 text-base outline-none" />
        <Button type="submit" size="icon" disabled={sending || blocked || !body.trim()} aria-label={label("Send message", "إرسال الرسالة")} className="mb-0.5 shrink-0 rounded-full">{sending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}</Button>
      </form>}
    </> : <>
      <div className="my-4 flex items-center gap-3 rounded-2xl border border-border/80 bg-card px-4 py-1 shadow-xs"><Search className="h-5 w-5 text-muted-foreground" /><input aria-label={label("Find someone to message", "ابحث عن شخص لمراسلته")} placeholder={label("Search people", "ابحث عن الأشخاص")} value={search} onChange={(event) => setSearch(event.target.value)} autoCorrect="off" autoCapitalize="none" spellCheck={false} className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none" />{search && <button type="button" onClick={() => setSearch("")} aria-label={label("Clear search", "مسح البحث")}><X className="h-4 w-4 text-muted-foreground" /></button>}</div>
      {!term && <div className="overflow-hidden rounded-3xl border border-border/80 bg-card shadow-xs"><div className="border-b border-border/70 px-4 py-3 text-xs font-black uppercase tracking-widest text-muted-foreground">{label("Recent conversations", "المحادثات الأخيرة")}</div><div className="divide-y divide-border/70">{latestConversations(messages.data ?? [], user.id).map((row) => {
        const id = conversationPeer(row, user.id); const who = identities.data?.find((p) => p.id === id);
        const preview = row.body || (row.attachment_kind === "image" ? label("Photo", "صورة") : row.attachment_kind === "audio" ? label("Voice message", "رسالة صوتية") : "");
        return <button type="button" key={id} onClick={() => setPeer(id)} className="flex w-full items-center gap-3 px-4 py-4 text-start transition hover:bg-muted/40">{avatar(who?.avatar_url)}<span className="min-w-0 flex-1"><span className="block truncate font-bold">{who?.display_name ?? who?.username ?? label("Conversation", "محادثة")}</span><span className="mt-0.5 block truncate text-xs text-muted-foreground">{preview}</span></span>{row.recipient_id === user.id && !row.read_at && <span className="h-2.5 w-2.5 rounded-full bg-primary ring-4 ring-primary/10" />}</button>;
      })}</div>{latestConversations(messages.data ?? [], user.id).length === 0 && !messages.isLoading && <div className="px-5 py-12 text-center"><MessageCircle className="mx-auto mb-3 h-8 w-8 text-muted-foreground" /><p className="text-sm font-semibold">{label("No conversations yet", "لا توجد محادثات بعد")}</p><p className="mt-1 text-xs text-muted-foreground">{label("Search for a person above to send your first message.", "ابحث عن شخص أعلاه لإرسال أول رسالة.")}</p></div>}</div>}
      {term && <div className="overflow-hidden rounded-3xl border border-border/80 bg-card shadow-xs"><h2 className="border-b border-border/70 px-4 py-3 text-xs font-black uppercase tracking-widest text-muted-foreground">{label("People", "الأشخاص")}</h2>{people.isLoading ? <Loader2 className="mx-auto my-8 h-5 w-5 animate-spin" /> : <div className="divide-y divide-border/70">{people.data?.filter((p) => !isBlocked(p.id)).map((p) => <button type="button" key={p.id} onClick={() => { setPeer(p.id); setSearch(""); setTerm(""); }} className="flex w-full items-center gap-3 px-4 py-3 text-start hover:bg-muted/40">{avatar(p.avatar_url)}<span className="min-w-0 flex-1"><span className="block truncate font-semibold">{p.display_name ?? p.username}</span><span className="block text-xs text-muted-foreground">@{p.username}</span></span><Send className="h-4 w-4 text-primary" /></button>)}</div>}</div>}
    </>}
    {(messages.isError || people.isError) && <Button variant="outline" className="mt-3" onClick={() => { void messages.refetch(); void people.refetch(); }}>{label("Try again", "حاول مجددًا")}</Button>}
  </section>;
}
