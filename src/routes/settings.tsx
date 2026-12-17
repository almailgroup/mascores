import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/components/theme-provider";
import { AppShell, BackButton } from "@/components/app-shell";
import { uploadMedia } from "@/components/admin/upload";
import { CURRENCIES, useCurrency } from "@/lib/currency";
import { useHeightUnit } from "@/lib/units";
import { getTimeFormat, setTimeFormat, adoptProfileTimeFormat, subscribeTimeFormat, type TimeFormat } from "@/lib/time-format";
import { isOwnerEmail } from "@/lib/owner.functions";
import { deleteMyAccount } from "@/lib/account.functions";
import { clearPushToken } from "@/lib/native-push";
import { useServerFn } from "@tanstack/react-start";
import { ImagePlus, MessageSquareText, Send, Save, LogOut, Loader2, LogIn, Camera, Trash2, BellRing, ChevronDown, ChevronRight, User, ShieldCheck, LifeBuoy, Info, Ticket as TicketIcon, Settings as SettingsIcon } from "lucide-react";
import { PrivatePhotos, uploadPrivatePhotos } from "@/components/private-photos";
import { ImageCropper } from "@/components/image-cropper";
import { ConfirmDelete } from "@/components/confirm-delete";
import type { AlertSoundMap } from "@/lib/alert-sounds";
import { Button } from '@/components/ui/button';
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AccountPrivacy } from "@/components/account-privacy";
import { BlockedAccounts } from "@/components/blocked-accounts";
import { SocialActivityButton } from "@/components/social-activity";
import { NotificationSoundPreview } from "@/components/notification-sound-preview";
import { canPreviewNotificationSounds } from "@/lib/sound-preview-access";
import { formatKickoff } from "@/lib/db";
import { isUsernameTakenError, isValidUsername, normalizeUsername } from "@/lib/username";


export const Route = createFileRoute("/settings")({
  head: () => ({ meta: [{ title: "Settings — MaScores" }, { name: "robots", content: "noindex" }, { name: "description", content: "Manage your MaScores account and preferences." }, { property: "og:title", content: "Settings — MaScores" }, { property: "og:description", content: "Manage your MaScores account and preferences." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: SettingsPage,
});

function SettingsPage() {
  const { user, loading: authLoading } = useAuth();
  const owner = useQuery({ queryKey: ["settings-owner", user?.id], enabled: !!user, queryFn: async () => {
    if (!user) return false;
    const { data, error } = await supabase.rpc("is_main_admin", { _uid: user.id });
    return !error && data === true;
  }});
  const hasGrants = useQuery({ queryKey: ["settings-admin-grants", user?.id], enabled: !!user && !isOwnerEmail(user?.email), queryFn: async () => {
    if (!user) return false;
    const { count } = await supabase.from("admin_grants").select("id", { count: "exact", head: true }).eq("user_id", user.id);
    return (count ?? 0) > 0;
  }});
  const navigate = useNavigate();
  const { t, lang, setLang } = useI18n();
  const { theme, setTheme } = useTheme();
  const { currency, setCurrency } = useCurrency();
  const removeAccount = useServerFn(deleteMyAccount);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [username, setUsername] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [hideFollows, setHideFollows] = useState(false);
  const { heightUnit, setHeightUnit } = useHeightUnit();
  const [timeFormat, setTimeFormatState] = useState<TimeFormat>(getTimeFormat());
  useEffect(() => subscribeTimeFormat(() => setTimeFormatState(getTimeFormat())), []);
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [openProfile, setOpenProfile] = useState(false);
  const [openNotifs, setOpenNotifs] = useState(false);
  const [openTickets, setOpenTickets] = useState(false);
  const [openSettings, setOpenSettings] = useState(false);
  const [alertPrefs, setAlertPrefs] = useState<{ goals: boolean; cards: boolean; kickoff: boolean; final: boolean; voice: boolean; social: boolean; social_follow: boolean; social_request: boolean; social_like: boolean; social_comment: boolean; social_repost: boolean; sound: string; sounds: AlertSoundMap }>({ goals: true, cards: true, kickoff: true, final: true, voice: true, social: true, social_follow: true, social_request: true, social_like: true, social_comment: true, social_repost: true, sound: "stadium", sounds: {} });

  useEffect(() => {
    if (authLoading) return;
    if (!user) return;
    (async () => {
      const { data: prof } = await supabase.from("profiles").select("display_name,language,avatar_url,height_unit,time_format,username,is_public,hide_follows,notification_preferences").eq("id", user.id).maybeSingle();
      setDisplayName(prof?.display_name ?? "");
      setAvatarUrl(prof?.avatar_url ?? null);
      setUsername(prof?.username ?? "");
      setIsPublic(prof?.is_public ?? true);
      setHideFollows(!!prof?.hide_follows);
      if (prof?.notification_preferences && typeof prof.notification_preferences === "object" && !Array.isArray(prof.notification_preferences)) setAlertPrefs((prev) => ({ ...prev, ...(prof.notification_preferences as typeof prev) }));
      if (prof?.height_unit === "ft" || prof?.height_unit === "cm") setHeightUnit(prof.height_unit);
      adoptProfileTimeFormat(prof?.time_format); setTimeFormatState(getTimeFormat());
    })();
  }, [user, authLoading]);

  const save = async () => {
    if (!user) return;
    setSaving(true);
    const clean = normalizeUsername(username);
    if (!isValidUsername(clean)) {
      setSaving(false);
      setNotice(lang === "ar" ? "استخدم ٣–٢٠ حرفًا أو رقمًا أو نقطة أو شرطة سفلية، وابدأ وانتهِ بحرف أو رقم." : "Use 3–20 letters, numbers, dots or underscores, starting and ending with a letter or number.");
      setTimeout(() => setNotice(null), 4000);
      return;
    }
    const { error } = await supabase.from("profiles").update({
      display_name: displayName, avatar_url: avatarUrl, username: clean || null,
    }).eq("id", user.id);
    setSaving(false);
    if (error) {
      const until = error.message.split(":").slice(1).join(":");
      const when = until ? new Date(until).toLocaleString(lang === "ar" ? "ar" : "en", { dateStyle: "medium", timeStyle: "short" }) : "";
      const msg = error.message.startsWith("USERNAME_COOLDOWN")
        ? (lang === "ar" ? `يمكنك تغيير اسم المستخدم مرة كل 10 أيام. التغيير التالي: ${when}` : `You can change your username once every 10 days. Next change: ${when}`)
        : error.message.startsWith("DISPLAY_COOLDOWN")
        ? (lang === "ar" ? `يمكنك تغيير الاسم الظاهر مرة كل يومين. التغيير التالي: ${when}` : `You can change your display name once every 2 days. Next change: ${when}`)
        : isUsernameTakenError(error)
        ? (lang === "ar" ? "اسم المستخدم مستخدم بالفعل. جرّب اسمًا آخر." : "That username is already taken. Try another one.")
        : (lang === "ar" ? "تعذر حفظ الملف الشخصي. حاول مرة أخرى." : "Couldn’t save your profile. Please try again.");
      setNotice(msg); setTimeout(() => setNotice(null), 4000); return;
    }
    setUsername(clean);
    setNotice(t("settings.saved"));
    setTimeout(() => setNotice(null), 1500);
  };

  /** Notification switches save at once, so phone alerts follow them without pressing Save. */
  const saveAlertPrefs = async (next: typeof alertPrefs) => {
    setAlertPrefs(next);
    if (!user) return;
    const { data: prof } = await supabase.from("profiles").select("notification_preferences").eq("id", user.id).maybeSingle();
    const saved = prof?.notification_preferences;
    await supabase.from("profiles").update({
      notification_preferences: { ...(saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {}), ...next },
    }).eq("id", user.id);
    window.dispatchEvent(new Event("mas:alerts-changed"));
  };

  const pickAvatar = async (file: File | undefined) => {
    if (!file || !user) return;
    setUploading(true);
    try {
      const url = await uploadMedia("avatars", file, user.id);
      if (!url) throw new Error('Photo upload failed');
      const {error}=await supabase.from("profiles").update({ avatar_url: url }).eq("id", user.id);
      if(error)throw error;
      setAvatarUrl(url);
    } finally { setUploading(false); }
  };

  if (authLoading) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <AppShell>
      <BackButton iconOnly className="mb-3" />
      <div className="flex items-center justify-between"><h1 className="text-3xl font-bold">{t("settings.title")}</h1>{user && <SocialActivityButton />}</div>
      {user && (owner.data || hasGrants.data) && (
        <Link to={isOwnerEmail(user.email) ? "/secretadminsafha" : "/admin"} className="mt-3 flex items-center justify-between gap-2 rounded-2xl border border-primary/40 bg-primary/10 px-4 py-3 text-sm font-semibold text-primary">
          <span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4" /> {lang === "ar" ? "قسم الإدارة" : "Admin section"}</span>
          <ChevronRight className="h-4 w-4" />
        </Link>
      )}
      {user && <p className="mt-1 text-sm text-muted-foreground">{user.email}</p>}

      <section className="mt-6 rounded-3xl border border-border bg-card p-6">
        <button type="button" onClick={() => user && setOpenProfile((v) => !v)} className="flex w-full items-center justify-between gap-2 text-start">
          <div className="flex items-center gap-2 text-sm font-semibold"><User className="h-4 w-4 text-primary" /> {t("settings.profile")}</div>
          {user && <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${openProfile ? "rotate-180" : ""}`} />}
        </button>
        {user ? openProfile && (
          <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="relative h-20 w-20 shrink-0">
              <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border border-border bg-muted text-xl font-bold">
                {avatarUrl ? <img src={avatarUrl} alt="" className="h-full w-full object-cover" /> : (displayName || user.email || "?").slice(0, 1).toUpperCase()}
              </div>
              <button type="button" onClick={() => fileRef.current?.click()}
                className="absolute -bottom-1 -right-1 inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-background shadow">
                {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
              </button>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) setAvatarFile(file); e.target.value = ""; }} />
            </div>
            <div className="flex-1 space-y-3">
              <div>
                <label className="text-xs font-medium uppercase tracking-widest text-muted-foreground">{t("settings.displayName")}</label>
                <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm outline-none focus:border-primary" />
              </div>
              <div>
                <label className="text-xs font-medium uppercase tracking-widest text-muted-foreground">Username</label>
                <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="username"
                  className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm outline-none focus:border-primary" />
                <p className="mt-1 text-[0.65rem] text-muted-foreground">People can find you by this name. Letters, numbers, dots and underscores.</p>
              </div>
              <AccountPrivacy userId={user.id} isPublic={isPublic} onChange={setIsPublic} />
              <label className="flex items-center justify-between gap-3 py-2 text-sm">
                <span>{lang === "ar" ? "إخفاء المتابعين والمتابَعين" : "Hide followers and following"}</span>
                <input type="checkbox" className="h-5 w-5 accent-primary" checked={hideFollows} onChange={async (e) => {
                  const next = e.target.checked; setHideFollows(next);
                  const { error } = await supabase.from("profiles").update({ hide_follows: next }).eq("id", user.id);
                  if (error) setHideFollows(!next);
                }} />
              </label>
              <BlockedAccounts />
              <p className="text-[0.65rem] text-muted-foreground">{lang === "ar" ? "يمكن تغيير اسم المستخدم مرة كل 10 أيام والاسم الظاهر مرة كل يومين." : "Username can change once every 10 days, display name once every 2 days."}</p>
              {notice && <button type="button" onClick={() => setNotice(null)} className="w-full rounded-2xl border border-primary/25 bg-primary/10 px-4 py-2.5 text-start text-sm font-semibold text-primary shadow-xs backdrop-blur">{notice}</button>}
              <div className="flex flex-wrap items-center gap-4 pt-1">
                <button onClick={save} disabled={saving} className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow disabled:opacity-60">
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} {t("settings.save")}
                </button>
                {username && (
                  <Link to="/u/$username" params={{ username }} className="inline-block text-xs font-semibold text-primary">
                    {lang === "ar" ? "عرض وتعديل ملفي" : "View and edit my profile"}
                  </Link>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{t("settings.signInHint")}</p>
            <Button asChild className="rounded-full">
              <Link to="/auth"><LogIn className="h-4 w-4" /> {lang === "ar" ? "تسجيل الدخول / إنشاء حساب" : "Sign in / Log in"}</Link>
            </Button>
          </div>
        )}
      </section>

            {user && <section className="mt-4 rounded-3xl border border-border bg-card p-6">
        <button type="button" onClick={() => setOpenTickets((v) => !v)} className="flex w-full items-center justify-between gap-2 text-start">
          <div className="flex items-center gap-2 text-sm font-semibold"><TicketIcon className="h-4 w-4 text-primary" /> {lang === "ar" ? "سجل التذاكر" : "Ticket history"}</div>
          <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${openTickets ? "rotate-180" : ""}`} />
        </button>
        {openTickets && <TicketHistory open={openTickets} />}
      </section>}

{user && <section className="mt-4 rounded-3xl border border-border bg-card p-6">
        <button type="button" onClick={() => setOpenNotifs((v) => !v)} className="flex w-full items-center justify-between gap-2 text-start">
          <div className="flex items-center gap-2 text-sm font-semibold"><BellRing className="h-4 w-4 text-primary" /> {t("settings.notifications")}</div>
          <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${openNotifs ? "rotate-180" : ""}`} />
        </button>
        {openNotifs && <>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {([['goals','Goals and penalties','الأهداف وركلات الجزاء'],['cards','Cards','البطاقات'],['kickoff','Kick-off and reminders','انطلاق المباراة والتذكيرات'],['final','Full-time results','نتائج نهاية المباراة'],['voice','Voice rooms — someone you follow goes live','غرف صوتية — شخص تتابعه يبدأ بثًا']] as const).map(([key,label,labelAr]) => <label key={key} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-3 py-2 text-sm"><span>{lang === "ar" ? labelAr : label}</span><input type="checkbox" checked={alertPrefs[key]} onChange={(event) => void saveAlertPrefs({ ...alertPrefs, [key]: event.target.checked })} /></label>)}
        </div>
        <div className="mt-5 border-t border-border pt-4"><h3 className="mb-3 text-sm font-semibold">{lang === 'ar' ? 'تنبيهات النشاط' : 'Activity alerts'}</h3>
          {([['social','All social phone alerts','جميع تنبيهات النشاط'],['social_follow','New followers','متابعون جدد'],['social_request','Follow requests','طلبات المتابعة'],['social_like','Recording likes','إعجابات التسجيلات'],['social_comment','Comments','التعليقات'],['social_repost','Reposts','إعادة النشر']] as const).map(([key,en,ar]) => <label key={key} className="flex items-center justify-between gap-3 border-b border-border py-3 text-sm"><span>{lang === 'ar' ? ar : en}</span><input type="checkbox" role="switch" checked={alertPrefs[key]} onChange={e => void saveAlertPrefs({...alertPrefs,[key]:e.target.checked})} /></label>)}
        </div>
        <p className="mt-2 text-[0.7rem] text-muted-foreground">{lang === "ar" ? "تصل تنبيهات الهاتف حتى لو كان التطبيق مغلقًا، أما التنبيهات داخل التطبيق فتظهر أثناء فتحه." : "Phone alerts arrive even when the app is closed. In-app alerts appear while the app is open."}</p>
        </>}
      </section>}
      {canPreviewNotificationSounds(user?.email, owner.data === true) && <NotificationSoundPreview />}
      {avatarFile && <ImageCropper file={avatarFile} aspect={1} onCancel={() => setAvatarFile(null)} onDone={async (file) => { await pickAvatar(file); setAvatarFile(null); }} />}

      <section className="mt-4 rounded-3xl border border-border bg-card p-6">
        <button type="button" onClick={() => setOpenSettings((v) => !v)} className="flex w-full items-center justify-between gap-2 text-start">
          <div className="flex items-center gap-2 text-sm font-semibold"><SettingsIcon className="h-4 w-4 text-primary" /> {t("settings.title")}</div>
          <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${openSettings ? "rotate-180" : ""}`} />
        </button>
        {openSettings && <div className="mt-4 grid gap-4">
          <div className="rounded-2xl border border-border bg-background p-4">
            <div className="mb-3 text-sm font-semibold">{t("settings.language")}</div>
            <div className="grid grid-cols-2 gap-2">
              {(["en", "ar"] as const).map((l) => (
                <Button key={l} type="button" variant="ghost" onClick={async () => {
                  setLang(l);
                  if (user) {
                    const { error } = await supabase.from("profiles").update({ language: l }).eq("id", user.id);
                    if (error) setNotice(l === "ar" ? "تم حفظ اللغة على هذا الجهاز. تعذّر مزامنتها مع حسابك." : "Language saved on this device. Account sync failed.");
                  }
                }}
                  className={`rounded-xl border px-3 py-2 text-sm ${lang === l ? "border-primary bg-primary/10 text-primary" : "border-border bg-background hover:bg-accent"}`}>
                  {l === "en" ? "English" : "العربية"}
                </Button>
              ))}
            </div>
          </div>
          <div className="rounded-2xl border border-border bg-background p-4">
            <div className="mb-3 text-sm font-semibold">{t("settings.theme")}</div>
            <div className="grid grid-cols-2 gap-2">
              {(["light", "dark"] as const).map((th) => (
                <button key={th} type="button" onClick={() => { setTheme(th); if (user) void supabase.from("profiles").update({ theme: th }).eq("id", user.id); }}
                  className={`rounded-xl border px-3 py-2 text-sm capitalize ${theme === th ? "border-primary bg-primary/10 text-primary" : "border-border bg-background hover:bg-accent"}`}>
                  {t(`settings.theme.${th}`)}
                </button>
              ))}
            </div>
          </div>
          <div className="rounded-2xl border border-border bg-background p-4">
            <div className="mb-3 text-sm font-semibold">{t("settings.heightUnit")}</div>
            <div className="grid max-w-xs grid-cols-2 gap-2">
              {(["cm", "ft"] as const).map((u) => (
                <button key={u} type="button" onClick={() => { setHeightUnit(u); if (user) void supabase.from("profiles").update({ height_unit: u }).eq("id", user.id); }}
                  className={`rounded-xl border px-3 py-2 text-sm ${heightUnit === u ? "border-primary bg-primary/10 text-primary" : "border-border bg-background hover:bg-accent"}`}>
                  {u === "cm" ? "cm" : "ft / in"}
                </button>
              ))}
            </div>
          </div>
          <div className="rounded-2xl border border-border bg-background p-4">
            <div className="mb-3 text-sm font-semibold">{lang === "ar" ? "صيغة الوقت" : "Time format"}</div>
            <div className="grid max-w-xs grid-cols-2 gap-2">
              {(["12", "24"] as const).map((f) => (
                <Button key={f} type="button" variant="ghost" onClick={async () => {
                  setTimeFormat(f);
                  setTimeFormatState(f);
                  if (user) { const { error } = await supabase.from("profiles").update({ time_format: f }).eq("id", user.id); if (error) setNotice(lang === "ar" ? "تم حفظ الوقت على جهازك؛ تعذرت مزامنة الحساب." : "Time saved on this device; account sync failed."); }
                  void queryClient.invalidateQueries();
                }}
                  className={`rounded-xl border px-3 py-2 text-sm ${timeFormat === f ? "border-primary bg-primary/10 text-primary" : "border-border bg-background hover:bg-accent"}`}>
                  {f === "12" ? "12 h" : "24 h"}
                </Button>
              ))}
            </div>
          </div>
          <div className="rounded-2xl border border-border bg-background p-4">
            <div className="mb-1 text-sm font-semibold">{t("settings.currency")}</div>
            <p className="mb-3 text-xs text-muted-foreground">{t("settings.currencyHint")}</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-7">
              {CURRENCIES.map((c) => (
                <button key={c} type="button" onClick={() => setCurrency(c)}
                  className={`rounded-xl border px-2 py-2 text-sm font-semibold ${currency === c ? "border-primary bg-primary/10 text-primary" : "border-border bg-background hover:bg-accent"}`}>
                  {c}
                </button>
              ))}
            </div>
          </div>
        </div>}
      </section>

      
      <section className="mt-4 grid gap-4 sm:grid-cols-2">
        <Link to="/privacypolicy" className="flex items-center justify-between gap-3 rounded-3xl border border-border bg-card p-5 text-sm font-semibold hover:bg-accent">
          <span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-primary" /> {lang === "ar" ? "سياسة الخصوصية" : "Privacy policy"}</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180" />
        </Link>
        <Link to="/about" className="flex items-center justify-between gap-3 rounded-3xl border border-border bg-card p-5 text-sm font-semibold hover:bg-accent">
          <span className="flex items-center gap-2"><Info className="h-4 w-4 text-primary" /> {lang === "ar" ? "عن ماسكورز" : "About"}</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180" />
        </Link>
        <Link to="/support" className="flex items-center justify-between gap-3 rounded-3xl border border-border bg-card p-5 text-sm font-semibold hover:bg-accent">
          <span className="flex items-center gap-2"><LifeBuoy className="h-4 w-4 text-primary" /> {lang === "ar" ? "الدعم" : "Support"}</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180" />
        </Link>
      </section>

      <FeedbackBox />

      {user && <section className="mt-5 flex flex-wrap items-center gap-4">
          <button onClick={async () => { try { await clearPushToken(); await supabase.auth.signOut(); navigate({ to: "/" }); } catch { setNotice(lang === "ar" ? "تعذر تسجيل الخروج. حاول مرة أخرى." : "Could not sign out. Please try again."); } }} className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-card px-4 text-xs font-medium hover:bg-accent">
            <LogOut className="h-3.5 w-3.5" /> {t("settings.signOut")}
          </button>
          <Button variant="link" size="sm" disabled={deleting} onClick={() => setConfirmDelete(true)}
            className="px-0 text-xs text-destructive">
            {deleting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />} {t("settings.deleteAccount")}
          </Button>
        <ConfirmDelete
          open={confirmDelete}
          lower
          title={t("settings.deleteAccount")}
          description={t("settings.deleteAccountConfirm")}
          confirmWord="DELETE"
          actionLabel={t("settings.deleteAccount")}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async () => {
            setDeleting(true);
            try {
              await removeAccount({});
              await supabase.auth.signOut();
              navigate({ to: "/" });
            } finally { setDeleting(false); setConfirmDelete(false); }
          }}
        />
      </section>}
    </AppShell>
  );
}
/** Sends the owner feedback about the app straight to his inbox. */
function FeedbackBox() {
  const { user } = useAuth();
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const [history, setHistory] = useState<{ id: string; message: string; admin_reply: string | null; created_at: string; photo_paths: string[] }[]>([]);
  const [photos, setPhotos] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const owner = "info@mascores.live";
  const [showEmail, setShowEmail] = useState(false);
  const loadHistory = async () => {
    if (!user) return;
    const { data } = await supabase.from("app_feedback").select("id,message,admin_reply,created_at,photo_paths").eq("user_id", user.id).not("message", "like", "APPEAL:%").order("created_at", { ascending: false }).limit(20);
    setHistory(data ?? []);
  };
  useEffect(() => { void loadHistory(); }, [user?.id]);
  return (
    <section id="feedback" className="mt-10 scroll-mt-24 overflow-hidden rounded-3xl border border-border bg-card">
      <div className="flex items-center gap-3 border-b border-border bg-primary/5 p-5">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"><MessageSquareText className="h-5 w-5" /></div>
        <div className="min-w-0">
          <h2 className="text-base font-bold">Feedback</h2>
          <p className="text-xs text-muted-foreground">Tell us what you like, what is missing, or what went wrong.</p>
        </div>
      </div>
      <div className="p-5">
        <textarea
          value={message}
          onChange={(e) => { setMessage(e.target.value); setSent(false); }}
          rows={4}
          placeholder="Write your message…"
          className="w-full rounded-2xl border border-border bg-muted/40 p-3.5 text-base outline-hidden transition focus:border-primary focus:bg-background"
        />
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          {user ? (
            <div className="flex min-w-0 items-center gap-2">
              <label className="inline-flex h-11 min-w-0 cursor-pointer items-center gap-2 rounded-full border border-border px-4 text-xs font-semibold">
                <ImagePlus className="h-4 w-4 shrink-0 text-primary" /> <span className="truncate">{photos.length > 0 ? `${photos.length} photo${photos.length === 1 ? "" : "s"}` : "Add photos"}</span>
                <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { setPhotos(Array.from(e.target.files ?? []).slice(0, 4)); setPhotoError(""); e.currentTarget.value = ""; }} />
              </label>
              {photos.length > 0 && <button type="button" onClick={() => setPhotos([])} className="text-xs font-semibold text-muted-foreground">Remove</button>}
            </div>
          ) : <p className="text-[0.7rem] text-muted-foreground">Sign in to attach photos and see replies.</p>}
          <button
            disabled={!message.trim() || sending}
            onClick={async () => {
              setSending(true); setPhotoError("");
              try {
                const { data } = await supabase.auth.getUser();
                let paths: string[] = [];
                if (data.user && photos.length > 0) {
                  try { paths = await uploadPrivatePhotos("feedback-photos", data.user.id, photos); }
                  catch { setPhotoError("The photos could not be uploaded. Try again or send without them."); return; }
                }
                await supabase.from("app_feedback").insert({ message, user_id: data.user?.id ?? null, email: data.user?.email ?? null, photo_paths: paths } as never);
                setSent(true); setMessage(""); setPhotos([]); void loadHistory();
              } finally { setSending(false); }
            }}
            className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground transition active:scale-[0.97] disabled:opacity-50"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send
          </button>
        </div>
        {photoError && <p className="mt-2 text-xs text-destructive">{photoError}</p>}
        {sent && <p className="mt-3 rounded-2xl bg-success/15 p-3 text-xs font-semibold text-success">Thank you — your message was sent. The reply will appear below and as a pop-up.</p>}
        <div className="mt-3 text-[0.7rem] text-muted-foreground">
          <button type="button" onClick={() => setShowEmail((v) => !v)} className="font-semibold text-primary">Email instead</button>
          {showEmail && <a href={`mailto:${owner}`} className="ms-2 font-bold text-primary underline">{owner}</a>}
        </div>
      </div>
      {user && (
        <div className="border-t border-border p-5">
          <h3 className="mb-3 text-sm font-bold">My requests</h3>
          {history.length === 0 && <p className="rounded-2xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">Messages you send appear here with the reply.</p>}
          <div className="space-y-3">
            {history.map((item) => (
              <div key={item.id} className="rounded-2xl border border-border p-3">
                <div className="mb-2 flex items-center justify-between gap-2 text-[0.68rem] text-muted-foreground">
                  <span>{new Date(item.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</span>
                  <span className={`rounded-full px-2 py-0.5 font-bold ${item.admin_reply ? "bg-success/15 text-success" : "bg-warning/15 text-warning"}`}>{item.admin_reply ? "Answered" : "Waiting for a reply"}</span>
                </div>
                <p className="whitespace-pre-wrap rounded-2xl rounded-ee-md bg-muted/60 p-3 text-sm">{item.message}</p>
                <PrivatePhotos bucket="feedback-photos" paths={item.photo_paths} className="mt-2" />
                {item.admin_reply && (
                  <div className="mt-2 rounded-2xl rounded-ss-md bg-primary/10 p-3">
                    <div className="mb-1 text-[0.6rem] font-black uppercase tracking-widest text-primary">MaScores reply</div>
                    <p className="whitespace-pre-wrap text-sm">{item.admin_reply}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/** Collapsible ticket history shown in Settings — compact rows linking to the full Tickets page. */
function TicketHistory({ open }: { open: boolean }) {
  const { user } = useAuth();
  const { lang } = useI18n();
  const label = (en: string, ar: string) => (lang === "ar" ? ar : en);
  const mine = useQuery({
    enabled: open && !!user,
    queryKey: ["settings-tickets", user?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("tickets")
        .select("id, code, status, offer:offer_id(name, event_home, event_away, event_competition, event_venue, event_kickoff_at), match:match_id(kickoff_at, venue, home:home_team_id(name), away:away_team_id(name), competition:competition_id(name))")
        .eq("user_id", user!.id)
        .neq("status", "pool")
        .order("created_at", { ascending: false })
        .limit(50);
      return (data ?? []) as unknown as {
        id: string; code: string; status: string;
        offer: { name: string; event_home: string | null; event_away: string | null; event_competition: string | null; event_venue: string | null; event_kickoff_at: string | null } | null;
        match: { kickoff_at: string | null; venue: string | null; home: { name: string } | null; away: { name: string } | null; competition: { name: string } | null } | null;
      }[];
    },
  });
  if (mine.isLoading) return <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if ((mine.data ?? []).length === 0) return <p className="mt-4 text-sm text-muted-foreground">{label("You have no tickets yet. Get passes from the Tickets tab.", "لا توجد تذاكر بعد. احصل على تذاكرك من قسم التذاكر.")}</p>;
  return (
    <div className="mt-4 space-y-2">
      {mine.data!.map((tk) => {
        const info = tk.offer && (tk.offer.event_home || tk.offer.event_away)
          ? { home: tk.offer.event_home || "TBD", away: tk.offer.event_away || "TBD", comp: tk.offer.event_competition, venue: tk.offer.event_venue, kickoff: tk.offer.event_kickoff_at }
          : { home: tk.match?.home?.name || "TBD", away: tk.match?.away?.name || "TBD", comp: tk.match?.competition?.name ?? null, venue: tk.match?.venue ?? null, kickoff: tk.match?.kickoff_at ?? null };
        const used = tk.status === "used";
        const expired = !used && !!info.kickoff && new Date(info.kickoff).getTime() < Date.now();
        const when = info.kickoff ? formatKickoff(info.kickoff, lang === "ar" ? "ar" : "en") : "";
        return (
          <div key={tk.id} className={`flex items-center gap-3 rounded-2xl border p-3 ${used || expired ? "border-border bg-muted/40" : "border-primary/40 bg-card"}`}>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><TicketIcon className="h-4 w-4" /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold">{info.home} <span className="text-muted-foreground">vs</span> {info.away}</span>
              <span className="mt-0.5 block truncate text-[0.7rem] text-muted-foreground">{[info.comp, when, info.venue].filter(Boolean).join(" · ")}</span>
            </span>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[0.6rem] font-bold ${used || expired ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary"}`}>
              {used ? label("Scanned", "مستخدمة") : expired ? label("Expired", "منتهية") : label("Valid", "صالحة")}
            </span>
          </div>
        );
      })}
      <Link to="/tickets" className="mt-1 flex items-center justify-center gap-1 rounded-2xl border border-border px-3 py-2 text-xs font-semibold text-primary">
        {label("Open Tickets", "فتح التذاكر")} <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" />
      </Link>
    </div>
  );
}
