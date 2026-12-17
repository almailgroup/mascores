import { Languages } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";

/** One tap flips English/Arabic, saved on the device and synced to the account. */
export function LanguageToggle({ className = "" }: { className?: string }) {
  const { lang, setLang } = useI18n();
  const { user } = useAuth();
  const next = lang === "ar" ? "en" : "ar";
  return (
    <button
      type="button"
      data-no-translate
      aria-label={next === "ar" ? "التبديل إلى العربية" : "Switch to English"}
      onClick={() => {
        setLang(next);
        if (user) void supabase.from("profiles").update({ language: next }).eq("id", user.id).then(() => undefined);
      }}
      className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-bold transition hover:bg-accent active:scale-[0.97] ${className}`}
    >
      <Languages className="h-4 w-4 text-primary" />
      <span>{next === "ar" ? "العربية" : "English"}</span>
    </button>
  );
}
