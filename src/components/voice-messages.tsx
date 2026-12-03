import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Loader2, MessageCircle, Search, Send, UserRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { conversationPeer, directMessageSchema, latestConversations } from "@/lib/direct-message";
import { toast } from "sonner";
import { BlockUserButton } from "@/components/block-user-button";
import { SocialReport } from "@/components/social-report";
import { useBlockedUsers } from "@/lib/blocks";

export function VoiceMessages({ initialPeer }: { initialPeer?: string }) {
  const { user } = useAuth();
  const { lang } = useI18n();
  const label = (en: string, ar: string) => lang === "ar" ? ar : en;
  const qc = useQueryClient();
  const { isBlocked } = useBlockedUsers();
  const [peer, setPeer] = useState<string | null>(initialPeer && initialPeer !== user?.id ? initialPeer : null);
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (initialPeer && initialPeer !== user?.id) setPeer(initialPeer); }, [initialPeer, user?.id]);
  useEffect(() => { const timer = setTimeout(() => setTerm(search.trim()), 250); return () => clearTimeout(timer); }, [search]);
  const people = useQuery({ queryKey: ["dm-people", term], enabled: !!user, queryFn: async () => {
    const { data, error } = await supabase.rpc("voice_people", { _q: term, _admin: false });
    if (error) throw error;
    return (data ?? []).filter(person => person.id !== user?.id);
  }});
  const messages = useQuery({ queryKey: ["voice-dm", user?.id, peer], enabled: !!user, queryFn: async () => {
    if (!user) return [];
    let query = supabase.from("voice_direct_messages").select("id,sender_id,recipient_id,body,created_at,read_at").order("created_at", { ascending: false }).limit(200);
    if (peer) query = query.or(`and(sender_id.eq.${user.id},recipient_id.eq.${peer}),and(sender_id.eq.${peer},recipient_id.eq.${user.id})`);
    const { data, error } = await query;
    if (error) throw error;
    return data ?? [];
  }});
  const identities = useQuery({ queryKey: ["dm-identities", messages.data?.map(row => row.id), peer], enabled: !!user, queryFn: async () => {
    if (!user) return [];
    const ids = [...new Set([...(messages.data ?? []).map(row => conversationPeer(row, user.id)), ...(peer ? [peer] : [])])];
    if (!ids.length) return [];
    const { data, error } = await supabase.rpc("social_identity", { _ids: ids });
    if (error) throw error;
    return data ?? [];
  }});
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
    const unread = messages.data.filter(row => row.recipient_id === user.id && !row.read_at);
    if (unread.length) void supabase.from("voice_direct_messages").update({ read_at: new Date().toISOString() }).in("id", unread.map(row => row.id)).then(({ error }) => { if (!error) { void qc.invalidateQueries({ queryKey: ["voice-dm", user.id] }); void qc.invalidateQueries({ queryKey: ["voice-dm-unread", user.id] }); } });
  }, [messages.data, peer, user?.id, qc]);
  if (!user) return <div className="py-16 text-center"><MessageCircle className="mx-auto mb-4 h-10 w-10 text-muted-foreground" /><h2 className="mb-4 text-lg font-bold">{label("Your conversations", "محادثاتك")}</h2><Button asChild><Link to="/auth">{label("Sign in to message", "سجل الدخول للمراسلة")}</Link></Button></div>;
  const person = identities.data?.find(row => row.id === peer) ?? people.data?.find(row => row.id === peer);
  const blocked = isBlocked(peer ?? undefined);
  const avatar = (url: string | null | undefined) => <span className="relative grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-full bg-muted"><UserRound className="h-6 w-6 text-muted-foreground" />{url && <img src={url} alt="" onError={event => { event.currentTarget.hidden = true; }} className="absolute inset-0 h-full w-full object-cover" />}</span>;
  return <section className="min-w-0" data-no-gesture>
    {peer ? <>
      <div className="flex items-center gap-2 border-b border-border py-3"><Button variant="ghost" size="icon" aria-label={label("Back to messages", "العودة للمحادثات")} onClick={() => { setPeer(null); setBody(""); }}><ArrowLeft className="h-5 w-5 rtl:rotate-180" /></Button>{avatar(person?.avatar_url)}<div className="min-w-0 flex-1"><p className="truncate font-bold">{person?.display_name ?? person?.username ?? label("Conversation", "محادثة")}</p>{person?.username && <Link to="/u/$username" params={{ username: person.username }} className="text-xs text-muted-foreground">@{person.username}</Link>}</div><SocialReport targetUserId={peer} compact /><BlockUserButton targetUserId={peer} name={person?.display_name ?? person?.username ?? ""} className="h-8 w-8 shrink-0" /></div>
      <div className="flex h-[45dvh] min-h-48 flex-col gap-3 overflow-y-auto overscroll-contain py-5">
        {messages.isLoading && <Loader2 className="mx-auto animate-spin" />}
        {!blocked && [...(messages.data ?? [])].reverse().map(row => <div key={row.id} className={`max-w-[85%] break-words rounded-2xl px-4 py-2.5 ${row.sender_id === user.id ? "ms-auto bg-primary text-primary-foreground" : "me-auto bg-muted text-foreground"}`}><p className="whitespace-pre-wrap text-sm">{row.body}</p><p className="mt-1 text-end text-[10px] opacity-70">{new Date(row.created_at).toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" })}{row.sender_id === user.id && row.read_at ? ` · ${label("Seen", "مقروءة")}` : ""}</p></div>)}{blocked && <p className="text-center text-sm text-muted-foreground">{label("This account is blocked", "هذا الحساب محظور")}</p>}<div ref={end} />
      </div>
      <form className="sticky bottom-24 z-10 flex items-end gap-2 border-t border-border bg-background py-3" onSubmit={async event => {
        event.preventDefault(); if (sending || blocked) return;
        const parsed = directMessageSchema.safeParse({ recipientId: peer, body }); if (!parsed.success) return;
        setSending(true);
        try {
          const { error } = await supabase.from("voice_direct_messages").insert({ sender_id: user.id, recipient_id: parsed.data.recipientId, body: parsed.data.body });
          if (error) throw error;
          setBody(""); await qc.invalidateQueries({ queryKey: ["voice-dm", user.id] });
        } catch { toast.error(label("Message not sent. This conversation may be unavailable.", "لم تُرسل الرسالة. قد تكون هذه المحادثة غير متاحة.")); }
        finally { setSending(false); }
      }}><textarea aria-label={label("Message", "رسالة")} placeholder={label("Message…", "رسالة…")} disabled={blocked} maxLength={2000} rows={2} value={body} onChange={event => setBody(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} className="min-w-0 flex-1 resize-none rounded-2xl border border-border bg-muted/40 p-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring" /><Button type="submit" size="icon" disabled={sending || blocked || !body.trim()} aria-label={label("Send message", "إرسال الرسالة")} className="mb-1 shrink-0 rounded-full">{sending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}</Button></form>
    </> : <>
      <div className="my-4 flex items-center gap-3 rounded-lg bg-muted px-4 py-3"><Search className="h-5 w-5 text-muted-foreground" /><input aria-label={label("Find someone to message", "ابحث عن شخص لمراسلته")} placeholder={label("Find someone to message", "ابحث عن شخص لمراسلته")} value={search} onChange={event => setSearch(event.target.value)} autoCorrect="off" autoCapitalize="none" spellCheck={false} className="min-w-0 flex-1 bg-transparent text-base outline-none" /></div>
      {!term && <div className="divide-y divide-border">{latestConversations(messages.data ?? [], user.id).map(row => {
        const id = conversationPeer(row, user.id); const who = identities.data?.find(p => p.id === id);
        return <Button key={id} variant="ghost" onClick={() => setPeer(id)} className="h-auto w-full justify-start gap-3 rounded-none px-0 py-4">{avatar(who?.avatar_url)}<span className="min-w-0 flex-1 text-start"><span className="block truncate font-bold">{who?.display_name ?? who?.username ?? label("Conversation", "محادثة")}</span><span className="block truncate text-xs text-muted-foreground">{row.body}</span></span>{row.recipient_id === user.id && !row.read_at && <span className="h-2 w-2 rounded-full bg-primary" />}</Button>;
      })}</div>}
      <h2 className="mb-2 mt-6 text-xs font-bold text-muted-foreground">{label(term ? "People" : "Start a conversation", term ? "الأشخاص" : "ابدأ محادثة")}</h2>
      {people.data?.filter(p => !isBlocked(p.id)).map(p => <Button variant="ghost" key={p.id} onClick={() => setPeer(p.id)} className="h-auto w-full justify-start gap-3 rounded-none px-0 py-3">{avatar(p.avatar_url)}<span className="min-w-0 text-start"><span className="block truncate font-semibold">{p.display_name ?? p.username}</span><span className="block text-xs text-muted-foreground">@{p.username}</span></span><Send className="ms-auto h-4 w-4 text-muted-foreground" /></Button>)}
    </>}
    {(messages.isError || people.isError) && <Button variant="outline" onClick={() => { void messages.refetch(); void people.refetch(); }}>{label("Try again", "حاول مجددًا")}</Button>}
  </section>;
}