import { useLayoutEffect, useRef, useState, type TextareaHTMLAttributes } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ImagePlus, Loader2, Pencil, Plus, Send, StickyNote, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/db";
import { PrivatePhotos, uploadPrivatePhotos } from "@/components/private-photos";
import { Empty, PanelHead, Pill, Segmented, Spinner, actionBtn, actionPrimary, card, useConfirm, when } from "./kit";

type Note = { id: string; body: string; photo_paths: string[]; done: boolean; created_at: string; forwarded_at: string | null; request_status: string | null; request_answered_at: string | null };

/** Saved notes preview six lines; expanding/editing always keeps the entire text. */
function GrowingText({ collapsible = false, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { collapsible?: boolean }) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [long, setLong] = useState(false);
  const fit = () => {
    const el = ref.current; if (!el) return;
    el.style.height = "auto";
    const height = el.scrollHeight;
    setLong(height > 144);
    el.style.height = `${collapsible && !expanded ? Math.min(height, 144) : height}px`;
  };
  useLayoutEffect(fit);
  const textarea = <textarea ref={ref} rows={1} {...props}
    className={collapsible ? "w-full resize-none whitespace-pre-wrap break-words bg-transparent pt-1 text-base outline-hidden" : props.className}
    onInput={(e) => { fit(); props.onInput?.(e); }}
    onFocus={(e) => { if (collapsible) setExpanded(true); props.onFocus?.(e); }}
    style={{ overflow: "hidden" }} />;
  if (!collapsible) return textarea;
  return <div className={props.className}>
    {textarea}
    {long && <button type="button" aria-expanded={expanded} aria-controls={props.id}
      className="mt-1 min-h-9 text-sm font-semibold text-primary"
      onClick={() => { ref.current?.blur(); setExpanded((value) => !value); }}>
      {expanded ? "Hide" : "See more"}
    </button>}
  </div>;
}

/** Each person's own private to-do notes: text, attached photos and a done tick. Helpers can forward a note to the main admin. */
export function NotesPanel({ canForward = false }: { canForward?: boolean }) {
  const qc = useQueryClient();
  const key = ["admin", "notes"];
  const notes = useQuery({
    queryKey: key,
    queryFn: async () => ((await supabase.from("admin_notes").select("id,body,photo_paths,done,created_at,forwarded_at,request_status,request_answered_at").order("done").order("created_at", { ascending: false })).data ?? []) as Note[],
  });
  const replies = useInfiniteQuery({
    queryKey: ["admin", "note-replies"],
    enabled: canForward,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await supabase.from("admin_messages").select("id,note_id,reply_text,replied_at").eq("message_kind", "note").not("reply_text", "is", null).order("replied_at", { ascending: false }).order("id", { ascending: false }).range(pageParam, pageParam + 29);
      if (error) throw error;
      return data ?? [];
    },
    getNextPageParam: (last, pages) => last.length ? pages.reduce((total, page) => total + page.length, 0) : undefined,
  });
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: key });

  const add = async () => {
    if (!body.trim() && files.length === 0) return;
    setBusy(true);
    try {
      const { data: me } = await supabase.auth.getUser();
      if (!me.user) throw new Error("Sign in again.");
      const paths = files.length ? await uploadPrivatePhotos("admin-notes", me.user.id, files) : [];
      const { error } = await supabase.from("admin_notes").insert({ body: body.trim(), photo_paths: paths, created_by: me.user.id } as never);
      if (error) throw new Error(error.message);
      setBody(""); setFiles([]);
      await refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save the note"); }
    finally { setBusy(false); }
  };
  const toggle = async (note: Note) => {
    qc.setQueryData<Note[]>(key, (cur) => (cur ?? []).map((n) => (n.id === note.id ? { ...n, done: !n.done } : n)));
    const { error } = await supabase.from("admin_notes").update({ done: !note.done } as never).eq("id", note.id);
    if (error) toast.error("Could not update the note");
    await refresh();
  };
  const remove = async (note: Note) => {
    if (note.photo_paths.length) await supabase.storage.from("admin-notes").remove(note.photo_paths);
    const { error } = await supabase.from("admin_notes").delete().eq("id", note.id);
    if (error) toast.error("Could not delete the note");
    await refresh();
  };
  const saveText = async (note: Note, text: string) => {
    if (text.trim() === note.body) return;
    const { error } = await supabase.from("admin_notes").update({ body: text.trim() } as never).eq("id", note.id);
    if (error) toast.error("Could not save the note");
    await refresh();
  };

  const [working, setWorking] = useState<string | null>(null);
  /** Attach more photos to a note that is already saved. */
  const addPhotos = async (note: Note, picked: File[]) => {
    if (picked.length === 0) return;
    setWorking(note.id);
    try {
      const { data: me } = await supabase.auth.getUser();
      if (!me.user) throw new Error("Sign in again.");
      const paths = await uploadPrivatePhotos("admin-notes", me.user.id, picked.slice(0, 8));
      const { error } = await supabase.from("admin_notes").update({ photo_paths: [...note.photo_paths, ...paths] } as never).eq("id", note.id);
      if (error) { await supabase.storage.from("admin-notes").remove(paths); throw new Error(error.message); }
      toast.success("Photo added");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not add the photo"); }
    finally { setWorking(null); await refresh(); }
  };
  /** Sends a private snapshot to Admin messages, never to Voice. */
  const forward = async (note: Note) => {
    setWorking(note.id);
    const copied: string[] = [];
    try {
      const { data: me } = await supabase.auth.getUser();
      if (!me.user) throw new Error("Sign in again.");
      for (const path of note.photo_paths.slice(0, 8)) {
        const { data: blob, error: readError } = await supabase.storage.from("admin-notes").download(path);
        if (readError || !blob) throw new Error("Could not read a photo");
        const ext = (path.split(".").pop() ?? "jpg").toLowerCase();
        const target = `${me.user.id}/forwarded/${crypto.randomUUID()}.${ext}`;
        const { error: writeError } = await supabase.storage.from("admin-notes").upload(target, blob, { contentType: blob.type || "image/jpeg" });
        if (writeError) throw new Error("Could not send a photo");
        copied.push(target);
      }
      const { error } = await supabase.rpc("forward_admin_note" as never, { _note: note.id, _photo_paths: copied } as never);
      if (error) throw new Error(error.message);
      toast.success("Sent to Admin messages");
    } catch (e) {
      if (copied.length) await supabase.storage.from("admin-notes").remove(copied);
      toast.error(e instanceof Error ? e.message : "Could not forward the note");
    } finally { setWorking(null); await refresh(); }
  };

  const open = (notes.data ?? []).filter((n) => !n.done);
  const done = (notes.data ?? []).filter((n) => n.done);
  const [ask, confirmDialog] = useConfirm();
  const askRemove = async (note: Note) => {
    if (!(await ask({ title: "Delete this note?", body: "Its photos are deleted too.", action: "Delete", danger: true }))) return;
    await remove(note);
  };
  const askForward = async (note: Note) => {
    if (!(await ask({ title: note.forwarded_at ? "Send this note again?" : "Forward to the main admin?", body: "He gets it in Admin messages in the admin portal, not Voice. Your other notes stay private.", action: "Forward" }))) return;
    await forward(note);
  };
  const row = (note: Note) => (
    <div key={note.id} className={`${card} ${note.done ? "opacity-70" : ""}`}>
      <div className="flex items-start gap-3">
        <button type="button" role="checkbox" aria-checked={note.done} aria-label={note.done ? "Mark as not done" : "Mark as done"} onClick={() => void toggle(note)}
          className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 transition active:scale-90 ${note.done ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary"}`}>
          {note.done && <Check className="h-4 w-4" />}
        </button>
        <GrowingText collapsible key={note.body} id={`note-${note.id}`} defaultValue={note.body} placeholder="Write here…" onBlur={(e) => void saveText(note, e.target.value)}
          className={`min-w-0 flex-1 resize-none whitespace-pre-wrap break-words bg-transparent pt-1 text-base outline-hidden ${note.done ? "text-muted-foreground line-through" : ""}`} aria-label="Note text" />
        <button type="button" aria-label="Delete note" onClick={() => void askRemove(note)} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
      </div>
      {replies.data?.pages.flat().filter((reply) => reply.note_id === note.id).map((reply) => <div key={reply.id} className="mt-3 rounded-xl border border-primary/20 bg-primary/5 p-3">
        <p className="text-xs font-bold text-primary">Main admin reply</p>
        <p className="mt-1 whitespace-pre-wrap break-words text-sm">{reply.reply_text}</p>
        <p className="mt-1 text-xs text-muted-foreground">{when(reply.replied_at)}</p>
      </div>)}
      <PrivatePhotos bucket="admin-notes" paths={note.photo_paths} className="mt-2 ps-11" />
      <div className="mt-2 flex flex-wrap items-center gap-2 ps-11">
        <button type="button" className={actionBtn} onClick={() => document.getElementById(`note-${note.id}`)?.focus()}><Pencil className="h-3.5 w-3.5" /> Edit text</button>
        <label className={`${actionBtn} cursor-pointer ${working === note.id ? "pointer-events-none opacity-50" : ""}`}>
          {working === note.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5 text-primary" />} Add photo
          <input type="file" accept="image/*" multiple className="hidden" disabled={working === note.id} onChange={(e) => { const picked = Array.from(e.target.files ?? []); e.currentTarget.value = ""; void addPhotos(note, picked); }} />
        </label>
        {canForward && <button type="button" className={actionBtn} disabled={working === note.id} onClick={() => void askForward(note)}><Send className="h-3.5 w-3.5 text-primary" /> Forward to main admin</button>}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-2 ps-11 text-[0.65rem] text-muted-foreground">
        <span>{when(note.created_at)}</span>
        {note.forwarded_at && <Pill tone="primary">Forwarded · {when(note.forwarded_at)}</Pill>}
        {note.request_status === "completed" && <Pill tone="success"><Check className="h-3 w-3" />{`Request complete · ${when(note.request_answered_at)}`}</Pill>}
        {note.request_status === "declined" && <Pill tone="danger"><X className="h-3 w-3" />{`Declined · ${when(note.request_answered_at)}`}</Pill>}
        {note.forwarded_at && !note.request_status && <Pill tone="warning">Waiting for the main admin</Pill>}
      </div>
    </div>
  );
  const total = open.length + done.length;
  const list = showDone ? done : open;

  return (
    <div className="mx-auto max-w-2xl">
      <PanelHead icon={StickyNote} title="Notes" subtitle={canForward ? "Private to you. Forward a note to send it to the main admin — his answer shows on the note." : "Private to you. Tick a note when it is done."} />
      <div className="mb-4 rounded-3xl border border-primary/25 bg-primary/5 p-3">
        <GrowingText className="min-h-20 w-full resize-none bg-transparent p-1.5 text-base outline-hidden placeholder:text-muted-foreground" placeholder="Write a note…" value={body} onChange={(e) => setBody(e.target.value)} />
        <div className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-border bg-card px-3 text-xs font-semibold">
              <ImagePlus className="h-4 w-4 text-primary" /> {files.length ? `${files.length} photo${files.length === 1 ? "" : "s"}` : "Photos"}
              <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { setFiles(Array.from(e.target.files ?? []).slice(0, 8)); e.currentTarget.value = ""; }} />
            </label>
            {files.length > 0 && <button type="button" className="text-xs font-semibold text-muted-foreground" onClick={() => setFiles([])}>Remove</button>}
          </div>
          <button className={actionPrimary} disabled={busy || (!body.trim() && files.length === 0)} onClick={() => void add()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Add note
          </button>
        </div>
      </div>
      {total > 0 && (
        <div className="mb-4">
          <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-muted-foreground"><span>{done.length} of {total} done</span><span>{Math.round((done.length / total) * 100)}%</span></div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(done.length / total) * 100}%` }} /></div>
        </div>
      )}
      <Segmented value={showDone ? "done" : "todo"} onChange={(value) => setShowDone(value === "done")} options={[{ key: "todo", label: `To do · ${open.length}` }, { key: "done", label: `Done · ${done.length}` }]} />
      {notes.isLoading && <Spinner />}
      <div className="space-y-2.5">{list.map(row)}</div>
      {!notes.isLoading && list.length === 0 && <Empty icon={StickyNote} title={showDone ? "Nothing done yet" : total ? "Everything is done" : "No notes yet"} hint={showDone ? undefined : "Write your first note above."} />}
      {canForward && replies.hasNextPage && <button type="button" className={`${actionBtn} mt-3 w-full`} disabled={replies.isFetchingNextPage} onClick={() => void replies.fetchNextPage()}>Load more replies</button>}
      {confirmDialog}
    </div>
  );
}
