import { useLayoutEffect, useRef, useState, type TextareaHTMLAttributes } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ImagePlus, Loader2, Plus, StickyNote, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/db";
import { PrivatePhotos, uploadPrivatePhotos } from "@/components/private-photos";
import { Empty, PanelHead, Segmented, Spinner, actionPrimary, card, useConfirm, when } from "./kit";

type Note = { id: string; body: string; photo_paths: string[]; done: boolean; created_at: string };

/** A text box that is always as tall as its text, so a long note is read in full without scrolling inside it. */
function GrowingText(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const fit = () => { const el = ref.current; if (!el) return; el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; };
  useLayoutEffect(fit);
  return <textarea ref={ref} rows={1} {...props} onInput={(e) => { fit(); props.onInput?.(e); }} style={{ overflow: "hidden" }} />;
}

/** The main admin's private to-do notes: text, attached photos and a done tick. */
export function NotesPanel() {
  const qc = useQueryClient();
  const key = ["admin", "notes"];
  const notes = useQuery({
    queryKey: key,
    queryFn: async () => ((await supabase.from("admin_notes").select("id,body,photo_paths,done,created_at").order("done").order("created_at", { ascending: false })).data ?? []) as Note[],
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

  const open = (notes.data ?? []).filter((n) => !n.done);
  const done = (notes.data ?? []).filter((n) => n.done);
  const [ask, confirmDialog] = useConfirm();
  const askRemove = async (note: Note) => {
    if (!(await ask({ title: "Delete this note?", body: "Its photos are deleted too.", action: "Delete", danger: true }))) return;
    await remove(note);
  };
  const row = (note: Note) => (
    <div key={note.id} className={`${card} ${note.done ? "opacity-70" : ""}`}>
      <div className="flex items-start gap-3">
        <button type="button" role="checkbox" aria-checked={note.done} aria-label={note.done ? "Mark as not done" : "Mark as done"} onClick={() => void toggle(note)}
          className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 transition active:scale-90 ${note.done ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary"}`}>
          {note.done && <Check className="h-4 w-4" />}
        </button>
        <GrowingText defaultValue={note.body} onBlur={(e) => void saveText(note, e.target.value)}
          className={`min-w-0 flex-1 resize-none whitespace-pre-wrap break-words bg-transparent pt-1 text-base outline-hidden ${note.done ? "text-muted-foreground line-through" : ""}`} aria-label="Note text" />
        <button type="button" aria-label="Delete note" onClick={() => void askRemove(note)} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
      </div>
      <PrivatePhotos bucket="admin-notes" paths={note.photo_paths} className="mt-2 ps-11" />
      <div className="mt-1.5 ps-11 text-[0.65rem] text-muted-foreground">{when(note.created_at)}</div>
    </div>
  );
  const total = open.length + done.length;
  const list = showDone ? done : open;

  return (
    <div className="mx-auto max-w-2xl">
      <PanelHead icon={StickyNote} title="Notes" subtitle="Private to you. Tick a note when it is done." />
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
      {confirmDialog}
    </div>
  );
}
