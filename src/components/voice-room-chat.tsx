import { useCallback, useEffect, useRef, useState } from "react";
import { Send, Trash2, MessageCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useTx } from "@/lib/auto-translate";

type Message = { id: string; user_id: string; body: string; created_at: string };
type Author = { display_name: string | null; avatar_url: string | null; username: string | null };

/** Live written messages beside the voice, so listeners can join in without speaking. */
export function VoiceRoomChat({ roomId }: { roomId: string }) {
  const tx = useTx();
  const { user } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [authors, setAuthors] = useState<Record<string, Author>>({});
  const [body, setBody] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("voice_room_messages")
      .select("id,user_id,body,created_at")
      .eq("room_id", roomId)
      .order("created_at")
      .limit(200);
    const rows = (data ?? []) as Message[];
    setMessages(rows);
    const ids = [...new Set(rows.map((m) => m.user_id))];
    if (ids.length) {
      const { data: people } = await supabase.from("profiles").select("id,display_name,avatar_url,username").in("id", ids);
      setAuthors(Object.fromEntries((people ?? []).map((p) => [p.id, p as Author])));
    }
  }, [roomId]);

  useEffect(() => {
    void load();
    const channel = supabase
      .channel(`voice-chat-${roomId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "voice_room_messages", filter: `room_id=eq.${roomId}` }, () => void load())
      .subscribe();
    // Gentle polling keeps messages flowing even where live updates are blocked.
    const timer = window.setInterval(() => void load(), 5000);
    return () => { window.clearInterval(timer); void supabase.removeChannel(channel); };
  }, [roomId, load]);

  useEffect(() => {
    if (!user) return;
    void supabase.rpc("is_admin", { _uid: user.id }).then(({ data }) => setIsAdmin(!!data));
  }, [user]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages.length]);

  const send = async () => {
    const text = body.trim();
    if (!text || !user || sending) return;
    setSending(true);
    setError(null);
    const { error: sendError } = await supabase.from("voice_room_messages").insert({ room_id: roomId, user_id: user.id, body: text } as never);
    setSending(false);
    if (sendError) {
      setError(tx("Your message could not be sent. You may be restricted from posting."));
      return;
    }
    setBody("");
    await load();
  };

  return (
    <div className="mt-3 rounded-3xl border border-border/80 bg-card p-4 shadow-xs">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-[0.7rem] font-bold uppercase tracking-widest text-muted-foreground">
          <MessageCircle className="h-3.5 w-3.5 text-primary" /> {tx("Messages")}
        </span>
        {messages.length > 0 && <span className="rounded-full bg-muted px-2 py-0.5 text-[0.65rem] font-bold tabular-nums text-muted-foreground">{messages.length}</span>}
      </div>
      <div ref={listRef} className="max-h-64 space-y-2.5 overflow-y-auto pe-1">
        {messages.map((m) => {
          const author = authors[m.user_id];
          return (
            <div key={m.id} className="flex items-start gap-2.5 rounded-2xl bg-muted/35 px-3 py-2">
              <div className="h-7 w-7 shrink-0 overflow-hidden rounded-full border border-border bg-card text-center text-[0.65rem] font-bold leading-7">
                {author?.avatar_url ? <img src={author.avatar_url} alt="" className="h-full w-full object-cover" /> : (author?.display_name ?? "?").slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[0.65rem] font-bold text-muted-foreground">{author?.display_name ?? author?.username ?? tx("Fan")}</div>
                <div className="break-words text-sm leading-snug">{m.body}</div>
              </div>
              {(isAdmin || m.user_id === user?.id) && (
                <button
                  aria-label={tx("Delete message")}
                  className="shrink-0 rounded-full p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  onClick={async () => { await supabase.from("voice_room_messages").delete().eq("id", m.id); await load(); }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          );
        })}
        {messages.length === 0 && <p className="py-4 text-center text-xs text-muted-foreground">{tx("No messages yet.")}</p>}
      </div>
      {error && <p className="mt-2 text-xs font-semibold text-destructive">{error}</p>}
      {user ? (
        <form className="mt-3 flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <input value={body} onChange={(e) => setBody(e.target.value)} placeholder={tx("Write a message") ?? ""}
            className="min-w-0 flex-1 rounded-full border border-border bg-background px-4 py-2.5 text-base outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm" />
          <button type="submit" disabled={sending || !body.trim()} aria-label={tx("Send")} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs transition hover:brightness-110 disabled:opacity-50">
            <Send className="h-4 w-4" />
          </button>
        </form>
      ) : (
        <p className="mt-3 text-xs text-muted-foreground">{tx("Sign in to write a message.")}</p>
      )}
    </div>
  );
}
