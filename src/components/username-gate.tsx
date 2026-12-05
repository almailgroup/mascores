import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AtSign, ArrowRight, Check, Loader2, LockKeyhole, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { isUsernameTakenError, isValidUsername, needsUsername, normalizeUsername } from "@/lib/username";
import { BrandLogo } from "@/components/brand-logo";
import { BrandLoading } from "@/components/brand-loading";
import { Button } from "@/components/ui/button";

const UsernameGateActiveContext = createContext(false);

export function useUsernameGateActive(): boolean {
  return useContext(UsernameGateActiveContext);
}

type ProfileUsername = { username: string | null };

/** One account-level gate covers email, Google and Apple sign-up on every route. */
export function UsernameGate({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ["required-username", user?.id] as const;
  const profile = useQuery({
    queryKey,
    enabled: !!user,
    staleTime: 60_000,
    queryFn: async (): Promise<ProfileUsername | null> => {
      const { data, error } = await supabase.from("profiles").select("username").eq("id", user!.id).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const active = !!user && (profile.isPending || profile.isError || needsUsername(profile.data?.username));
  let content = children;
  if (user && profile.isPending) {
    content = <><div hidden inert>{children}</div><BrandLoading /></>;
  } else if (user && profile.isError) {
    content = <><div hidden inert>{children}</div><ProfileLoadError retrying={profile.isRefetching} onRetry={() => void profile.refetch()} /></>;
  } else if (user && needsUsername(profile.data?.username)) {
    content = (
      <>
        <div hidden inert>{children}</div>
        <UsernameDialog
          key={user.id}
          onSaved={(username) => {
            queryClient.setQueryData<ProfileUsername>(queryKey, { username });
            void queryClient.invalidateQueries({ queryKey: ["profile"] });
          }}
        />
      </>
    );
  }

  return <UsernameGateActiveContext.Provider value={active}>{content}</UsernameGateActiveContext.Provider>;
}

function ProfileLoadError({ retrying, onRetry }: { retrying: boolean; onRetry: () => void }) {
  const { lang } = useI18n();
  const ar = lang === "ar";
  return createPortal(
    <div data-no-gesture className="fixed inset-0 z-[130] grid place-items-center overflow-y-auto bg-background px-5 py-8 text-foreground" role="alertdialog" aria-modal="true" aria-labelledby="username-load-error">
      <section className="w-full max-w-sm rounded-[2rem] border border-border bg-card p-7 text-center shadow-2xl">
        <BrandLogo showWordmark={false} className="mx-auto h-14 w-14 object-contain" />
        <h1 id="username-load-error" className="mt-6 text-xl font-bold">{ar ? "تعذر تحميل ملفك الشخصي" : "We couldn’t load your profile"}</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">{ar ? "تحقق من اتصالك بالإنترنت ثم حاول مرة أخرى." : "Check your connection and try again to choose your username."}</p>
        <Button className="mt-6 h-12 w-full rounded-2xl" disabled={retrying} onClick={onRetry}>
          {retrying ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          {ar ? "حاول مرة أخرى" : "Try again"}
        </Button>
      </section>
    </div>,
    document.body,
  );
}

function UsernameDialog({ onSaved }: { onSaved: (username: string) => void }) {
  const { user } = useAuth();
  const { lang } = useI18n();
  const ar = lang === "ar";
  const [username, setUsername] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const valid = isValidUsername(username);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    inputRef.current?.focus({ preventScroll: true });
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!user || saving) return;
    const clean = normalizeUsername(username);
    if (!isValidUsername(clean)) {
      setError(ar ? "استخدم ٣–٢٠ حرفًا أو رقمًا أو نقطة أو شرطة سفلية، وابدأ وانتهِ بحرف أو رقم." : "Use 3–20 letters, numbers, dots or underscores, starting and ending with a letter or number.");
      return;
    }
    setSaving(true);
    setError(null);
    const { data, error: saveError } = await supabase.from("profiles").upsert(
      { id: user.id, username: clean },
      { onConflict: "id" },
    ).select("username").single();
    setSaving(false);
    if (saveError) {
      if (isUsernameTakenError(saveError)) {
        setError(ar ? "اسم المستخدم مستخدم بالفعل. جرّب اسمًا آخر." : "That username is already taken. Try another one.");
      } else if (saveError.message.startsWith("USERNAME_COOLDOWN")) {
        setError(ar ? "يمكنك تغيير اسم المستخدم مرة كل ١٠ أيام." : "You can change your username once every 10 days.");
      } else if (saveError.message.startsWith("USERNAME_INVALID") || saveError.message.startsWith("USERNAME_REQUIRED")) {
        setError(ar ? "اختر اسم مستخدم صالحًا من ٣ إلى ٢٠ حرفًا." : "Choose a valid username between 3 and 20 characters.");
      } else {
        setError(ar ? "تعذر حفظ اسم المستخدم. تحقق من اتصالك وحاول مرة أخرى." : "Couldn’t save your username. Check your connection and try again.");
      }
      return;
    }
    if (data?.username) onSaved(data.username);
  };

  return createPortal(
    <div data-no-gesture className="fixed inset-0 z-[130] overflow-y-auto bg-background/95 text-foreground backdrop-blur-xl">
      <div className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-primary/10" />
      <div className="relative mx-auto flex min-h-full w-full max-w-md items-center px-5 py-[max(2rem,var(--sa-top))]">
        <section role="dialog" aria-modal="true" aria-labelledby="required-username-title" aria-describedby="required-username-description" className="w-full overflow-hidden rounded-[2rem] border border-border bg-card shadow-2xl">
          <div className="relative overflow-hidden bg-primary px-6 pb-7 pt-6 text-primary-foreground">
            <div className="pointer-events-none absolute -end-16 -top-20 h-52 w-52 rounded-full border-[28px] border-primary-foreground/10" />
            <div className="relative flex items-start justify-between gap-4">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-primary-foreground p-2 shadow-lg"><BrandLogo showWordmark={false} className="h-full w-full object-contain" /></span>
              <span className="grid h-11 w-11 place-items-center rounded-full border border-primary-foreground/20 bg-primary-foreground/10"><AtSign className="h-5 w-5" /></span>
            </div>
            <p className="relative mt-7 text-[0.65rem] font-bold uppercase tracking-[0.22em] text-primary-foreground/70">{ar ? "حسابك على MASCORES" : "YOUR MASCORES ID"}</p>
            <h1 id="required-username-title" className="relative mt-2 text-3xl font-black tracking-tight">{ar ? "اختر اسم المستخدم" : "Choose your username"}</h1>
            <p id="required-username-description" className="relative mt-3 text-sm leading-6 text-primary-foreground/80">
              {ar ? "هذا هو الاسم الذي سيجدك به أصدقاؤك. اختر اسمًا فريدًا لحسابك." : "This is how friends find you. Pick a unique name for your account."}
            </p>
          </div>

          <form onSubmit={submit} className="p-6" noValidate>
            <label htmlFor="required-username" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{ar ? "اسم المستخدم" : "Username"}</label>
            <div className={`mt-2 flex h-14 items-center gap-2 rounded-2xl border bg-background px-4 transition focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15 ${error ? "border-destructive" : "border-border"}`} dir="ltr">
              <AtSign className="h-5 w-5 shrink-0 text-primary" />
              <input
                ref={inputRef}
                id="required-username"
                value={username}
                onChange={(event) => { setUsername(normalizeUsername(event.target.value)); setError(null); }}
                placeholder="username"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={20}
                disabled={saving}
                aria-invalid={!!error}
                aria-describedby="required-username-hint"
                className="min-w-0 flex-1 bg-transparent text-base font-semibold outline-none placeholder:font-normal placeholder:text-muted-foreground"
              />
              {valid && <Check className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />}
            </div>
            <div className="mt-2 flex items-center justify-between gap-3 text-[0.7rem] text-muted-foreground">
              <p id="required-username-hint">{ar ? "٣–٢٠ حرفًا · أحرف وأرقام و . و _" : "3–20 characters · letters, numbers, . and _"}</p>
              <span className="shrink-0 tabular-nums" dir="ltr">{username.length}/20</span>
            </div>

            <div className="mt-4 flex items-center gap-2 rounded-xl bg-muted/60 px-3 py-2.5 text-xs text-muted-foreground">
              <LockKeyhole className="h-4 w-4 shrink-0 text-primary" />
              <span>{ar ? "مطلوب للمتابعة · يمكنك تغييره كل ١٠ أيام" : "Required to continue · you can change it every 10 days"}</span>
            </div>

            {error && <p role="alert" className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs leading-5 text-destructive">{error}</p>}

            <Button type="submit" disabled={saving || !valid} className="mt-6 h-13 w-full rounded-2xl text-sm font-bold">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4 rtl:rotate-180" />}
              {saving ? (ar ? "جارٍ الحفظ…" : "Saving…") : (ar ? "احفظ وتابع" : "Save and continue")}
            </Button>
          </form>
        </section>
      </div>
    </div>,
    document.body,
  );
}
