import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ImagePlus, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/db";
import { PrivatePhotos, uploadPrivatePhotos } from "@/components/private-photos";
import { btnPrimary, inputCls } from "./ui";

type Note = { id: string; body: string; photo_paths: string[]; done: boolean; created_at: string };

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
  const row = (note: Note) => (
    <div key={note.id} className={`rounded-2xl border border-border bg-card p-3 ${note.done ? "opacity-70" : ""}`}>
      <div className="flex items-start gap-3">
        <button type="button" role="checkbox" aria-checked={note.done} aria-label={note.done ? "Mark as not done" : "Mark as done"} onClick={() => void toggle(note)}
          className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 ${note.done ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>
          {note.done && <Check className="h-4 w-4" />}
        </button>
        <textarea defaultValue={note.body} rows={Math.min(8, Math.max(1, note.body.split("\n").length))} onBlur={(e) => void saveText(note, e.target.value)}
          className={`min-w-0 flex-1 resize-none bg-transparent text-base outline-hidden ${note.done ? "line-through" : ""}`} aria-label="Note text" />
        <button type="button" aria-label="Delete note" onClick={() => void remove(note)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-destructive hover:bg-destructive/10"><Trash2 className="h-4 w-4" /></button>
      </div>
      <PrivatePhotos bucket="admin-notes" paths={note.photo_paths} className="mt-2 ps-10" />
      <div className="mt-1 ps-10 text-[0.65rem] text-muted-foreground">{new Date(note.created_at).toLocaleString()}</div>
    </div>
  );

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <p className="text-sm text-muted-foreground">Private notes only you can see. Tick a note when it is done.</p>
      <div className="rounded-2xl border border-border bg-card p-3">
        <textarea className={inputCls} rows={3} placeholder="Write a note…" value={body} onChange={(e) => setBody(e.target.value)} />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-border px-4 text-xs font-semibold">
            <ImagePlus className="h-4 w-4 text-primary" /> {files.length ? `${files.length} photo${files.length === 1 ? "" : "s"}` : "Attach photos"}
            <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { setFiles(Array.from(e.target.files ?? []).slice(0, 8)); e.currentTarget.value = ""; }} />
          </label>
          {files.length > 0 && <button type="button" className="text-xs font-semibold text-muted-foreground" onClick={() => setFiles([])}>Remove</button>}
          <button className={`${btnPrimary} ms-auto`} disabled={busy || (!body.trim() && files.length === 0)} onClick={() => void add()}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Add note
          </button>
        </div>
      </div>
      {notes.isLoading && <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
      {!notes.isLoading && open.length === 0 && done.length === 0 && <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">No notes yet.</p>}
      <div className="space-y-2">{open.map(row)}</div>
      {done.length > 0 && (
        <div>
          <button type="button" className="text-xs font-bold text-primary" onClick={() => setShowDone((v) => !v)}>{showDone ? "Hide" : "Show"} done ({done.length})</button>
          {showDone && <div className="mt-2 space-y-2">{done.map(row)}</div>}
        </div>
      )}
    </div>
  );
}
