import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Loader2, Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { uploadPrivatePhotos } from "@/components/private-photos";

/** The box where a message to MaScores is typed and sent. Replies are read on the Feedback page, not here. */
export function FeedbackComposer() {
  const { user } = useAuth();
  const { lang } = useI18n();
  const say = (en: string, ar: string) => (lang === "ar" ? ar : en);
  const qc = useQueryClient();
  const [message, setMessage] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");
  const [sent, setSent] = useState(false);

  const send = async () => {
    if (!message.trim() || sending) return;
    setSending(true); setProblem(""); setSent(false);
    try {
      let paths: string[] = [];
      if (user && photos.length > 0) {
        try { paths = await uploadPrivatePhotos("feedback-photos", user.id, photos); }
        catch { setProblem(say("The photos could not be uploaded. Try again or send without them.", "تعذر رفع الصور. حاول مرة أخرى أو أرسل بدونها.")); return; }
      }
      const { error } = await supabase.from("app_feedback").insert({ message: message.trim(), user_id: user?.id ?? null, email: user?.email ?? null, photo_paths: paths } as never);
      if (error) { setProblem(say("Your message could not be sent. Try again.", "تعذر إرسال رسالتك. حاول مرة أخرى.")); return; }
      setMessage(""); setPhotos([]); setSent(true);
      await qc.invalidateQueries({ queryKey: ["my-feedback"] });
    } finally { setSending(false); }
  };

  return (
    <div>
      <textarea value={message} onChange={(e) => { setMessage(e.target.value); setSent(false); }} rows={4} maxLength={4000}
        aria-label={say("Your message", "رسالتك")} placeholder={say("Tell us what you like, what is missing or what went wrong…", "أخبرنا بما يعجبك أو ما ينقص أو ما لم يعمل…")}
        className="w-full rounded-2xl border border-border bg-muted/40 p-3.5 text-base outline-hidden transition focus:border-primary focus:bg-background" />
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        {user ? (
          <div className="flex min-w-0 items-center gap-2">
            <label className="inline-flex h-11 min-w-0 cursor-pointer items-center gap-2 rounded-full border border-border px-4 text-xs font-semibold">
              <ImagePlus className="h-4 w-4 shrink-0 text-primary" /> <span className="truncate">{photos.length > 0 ? `${photos.length} ${say(photos.length === 1 ? "photo" : "photos", "صور")}` : say("Add photos", "أضف صوراً")}</span>
              <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { setPhotos(Array.from(e.target.files ?? []).slice(0, 4)); setProblem(""); e.currentTarget.value = ""; }} />
            </label>
            {photos.length > 0 && <button type="button" onClick={() => setPhotos([])} className="shrink-0 text-xs font-semibold text-muted-foreground">{say("Remove", "إزالة")}</button>}
          </div>
        ) : <p className="text-[0.7rem] text-muted-foreground">{say("Sign in to attach photos and see replies.", "سجّل الدخول لإرفاق الصور ورؤية الردود.")}</p>}
        <button type="button" disabled={!message.trim() || sending} onClick={() => void send()} className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground transition active:scale-[0.97] disabled:opacity-50">
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4 rtl:-scale-x-100" />} {say("Send", "إرسال")}
        </button>
      </div>
      {problem && <p className="mt-2 text-xs font-semibold text-destructive">{problem}</p>}
      {sent && <p role="status" className="mt-3 rounded-2xl bg-success/15 p-3 text-xs font-semibold text-success">{say("Thank you — your message was sent.", "شكراً — تم إرسال رسالتك.")}</p>}
    </div>
  );
}
