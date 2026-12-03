import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Settings, Check, X, UserRound, Heart, MessageCircle, Repeat2, UserPlus, BadgeCheck, Inbox } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { useI18n } from '@/lib/i18n';
import { socialMessage, type SocialKind } from '@/lib/social';
import { Button } from './ui/button';
import { BackButton } from './app-shell';

export function useSocialActivity() {
  const { user } = useAuth(); const qc = useQueryClient();
  useEffect(() => {
    if (!user) return;
    const channel = supabase.channel(`social-${user.id}-${Math.random().toString(36).slice(2)}`).on('postgres_changes',{event:'*',schema:'public',table:'social_notifications',filter:`recipient_id=eq.${user.id}`},() => { void qc.invalidateQueries({queryKey:['social-activity']}); }).on('postgres_changes',{event:'*',schema:'public',table:'follow_requests',filter:`target_id=eq.${user.id}`},() => { void qc.invalidateQueries({queryKey:['social-activity']}); }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  },[user?.id,qc]);
  return useQuery({queryKey:['social-activity',user?.id],enabled:!!user,queryFn:async () => {
    if (!user) return { notifications:[],requests:[],people:[] };
    const [activity,requests] = await Promise.all([supabase.from('social_notifications').select('*').eq('recipient_id',user.id).order('created_at',{ascending:false}).limit(100),supabase.from('follow_requests').select('*').eq('target_id',user.id).order('created_at',{ascending:false})]);
    if(activity.error || requests.error) throw activity.error ?? requests.error;
    const ids = [...new Set([...(activity.data??[]).map(n=>n.actor_id),...(requests.data??[]).map(r=>r.requester_id)])];
    const {data:people} = ids.length ? await supabase.rpc('social_identity',{_ids:ids}) : {data:[]};
    return {notifications:activity.data??[],requests:requests.data??[],people:people??[]};
  }});
}

export function SocialActivityButton() {
  const activity = useSocialActivity(); const {lang} = useI18n();
  const unread = activity.data?.notifications.filter(n=>!n.read_at).length ?? 0;
  return <Button asChild size="icon" variant="ghost" className="relative" aria-label={lang==='ar'?'الإشعارات':'Notifications'}><Link to="/notifications"><Bell/>{unread>0 && <span className="absolute right-0 top-0 min-w-4 rounded-full bg-destructive px-1 text-center text-[10px] font-bold text-destructive-foreground">{unread>99?'99+':unread}</span>}</Link></Button>;
}

const KIND_ICONS = { follow: UserPlus, request: UserPlus, like: Heart, comment: MessageCircle, repost: Repeat2, verification: BadgeCheck } as const;
type ActivityFilter = 'all' | 'people' | 'recordings' | 'system';
type ActivityRow = NonNullable<ReturnType<typeof useSocialActivity>['data']>['notifications'][number];

export function SocialActivity() {
  const activity = useSocialActivity(); const {user} = useAuth(); const qc=useQueryClient(); const {lang}=useI18n(); const navigate=useNavigate();
  const [filter, setFilter] = useState<ActivityFilter>('all');
  const label=(en:string,ar:string)=>lang==='ar'?ar:en;
  const person=(id:string)=>activity.data?.people.find(p=>p.id===id);
  const marking = useRef(false);
  useEffect(() => {
    const ids = activity.data?.notifications.filter(n => !n.read_at).map(n => n.id) ?? [];
    if (!user || !ids.length || marking.current) return;
    marking.current = true;
    void Promise.resolve(supabase.from('social_notifications').update({ read_at: new Date().toISOString() }).eq('recipient_id', user.id).in('id', ids)).then(async ({ error }) => {
      marking.current = false;
      if (error) toast.error(label('Could not mark notifications read', 'تعذر تحديث الإشعارات'));
      else await qc.invalidateQueries({ queryKey: ['social-activity', user.id] });
    }).finally(() => { marking.current = false; });
  }, [activity.data, user?.id, qc]);

  const openNotification = (notification: ActivityRow) => {
    const actor = person(notification.actor_id);
    if (notification.recording_id) { void navigate({to:'/voice/recordings',search:{recording:notification.recording_id}}); return; }
    if (notification.kind === 'verification') { void navigate({to:'/verify'}); return; }
    if (actor?.username) { void navigate({to:'/u/$username',params:{username:actor.username}}); return; }
    void navigate({to:'/voice/search'});
  };
  const notifications = activity.data?.notifications ?? [];
  const filtered = notifications.filter((notification) => {
    if (filter === 'people') return notification.kind === 'follow' || notification.kind === 'request';
    if (filter === 'recordings') return Boolean(notification.recording_id) || ['like','comment','repost'].includes(notification.kind);
    if (filter === 'system') return notification.kind === 'verification';
    return true;
  });
  const filters: { key: ActivityFilter; en: string; ar: string }[] = [
    { key: 'all', en: 'All', ar: 'الكل' },
    { key: 'people', en: 'Follows', ar: 'المتابعات' },
    { key: 'recordings', en: 'Recordings', ar: 'التسجيلات' },
    { key: 'system', en: 'Updates', ar: 'التحديثات' },
  ];

  const relTime = (iso: string) => {
    const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
    if (mins < 1) return label('now', 'الآن');
    if (mins < 60) return `${mins}${label('m', 'د')}`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}${label('h', 'س')}`;
    const days = Math.floor(hrs / 24);
    if (days < 7) return `${days}${label('d', 'ي')}`;
    return new Date(iso).toLocaleDateString(lang === 'ar' ? 'ar' : 'en', { day: 'numeric', month: 'short' });
  };

  const groupLabel = (iso: string) => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const d = new Date(iso);
    const itemDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diffDays = Math.round((startOfToday - itemDay) / 86400000);
    if (diffDays <= 0) return label('Today', 'اليوم');
    if (diffDays === 1) return label('Yesterday', 'أمس');
    if (diffDays < 7) return label('This week', 'هذا الأسبوع');
    return label('Earlier', 'أقدم');
  };

  // Rows arrive newest first, so grouping walks them once and keeps that order.
  const groups = useMemo(() => {
    const out: { key: string; label: string; items: ActivityRow[] }[] = [];
    for (const item of filtered) {
      const label = groupLabel(item.created_at);
      const last = out[out.length - 1];
      if (last && last.key === label) last.items.push(item);
      else out.push({ key: label, label, items: [item] });
    }
    return out;
  }, [filtered]);

  const acceptRequest = async (requestId: string) => {
    const { error } = await supabase.rpc('respond_follow_request', { _request: requestId, _accept: true });
    if (error) { toast.error(label('Could not update request', 'تعذر تحديث الطلب')); return; }
    await qc.invalidateQueries({ queryKey: ['social-activity'] });
    await qc.invalidateQueries({ queryKey: ['profile'] });
  };
  const declineRequest = async (requestId: string) => {
    const { error } = await supabase.rpc('respond_follow_request', { _request: requestId, _accept: false });
    if (error) { toast.error(label('Could not update request', 'تعذر تحديث الطلب')); return; }
    await qc.invalidateQueries({ queryKey: ['social-activity'] });
  };

  const rowText = (n: ActivityRow) => {
    if (n.kind === 'verification') {
      const status = n.verification_status === 'rejected'
        ? label('declined your verification request', 'رفض طلب التوثيق الخاص بك')
        : n.verification_badge === 'golden'
          ? label('approved your golden verification', 'قبل التوثيق الذهبي الخاص بك')
          : label('approved your verification', 'قبل التوثيق الخاص بك');
      return <><span className="font-bold">{label('MaScores', 'MaScores')}</span><span className="text-muted-foreground"> {status}</span></>;
    }
    const p = person(n.actor_id);
    return <><span className="font-bold">{p?.display_name ?? p?.username ?? label('Someone', 'شخص ما')}</span><span className="text-muted-foreground"> {socialMessage(n.kind as SocialKind, lang === 'ar')}</span></>;
  };

  return <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="mx-auto max-w-2xl pb-10">
    <div className="flex items-center gap-2 pb-2">
      <BackButton iconOnly />
      <h1 className="min-w-0 flex-1 truncate text-xl font-black tracking-tight">{label('Notifications', 'الإشعارات')}</h1>
      <Link to="/settings" aria-label={label('Notification settings', 'إعدادات الإشعارات')} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"><Settings className="h-[18px] w-[18px]" /></Link>
    </div>

    {!user ? <div className="py-16 text-center">
      <span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-primary/10 text-primary"><Bell className="h-6 w-6" /></span>
      <p className="text-base font-bold">{label('Sign in to see your notifications', 'سجّل الدخول لعرض إشعاراتك')}</p>
      <Button asChild className="mt-4 rounded-full"><Link to="/auth">{label('Sign in', 'تسجيل الدخول')}</Link></Button>
    </div> : <>
      <div className="flex gap-1 rounded-full bg-muted/70 p-1" data-no-gesture>
        {filters.map((item) => <button type="button" key={item.key} aria-pressed={filter === item.key} onClick={() => setFilter(item.key)} className={`h-8 flex-1 rounded-full px-2 text-[0.7rem] font-bold transition sm:text-xs ${filter === item.key ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>{label(item.en, item.ar)}</button>)}
      </div>

      {!!activity.data?.requests.length && <section className="mt-5">
        <h2 className="px-1 pb-1 text-[0.7rem] font-black uppercase tracking-wider text-muted-foreground">{label('Follow requests', 'طلبات المتابعة')}</h2>
        <div className="divide-y divide-border/60">{activity.data.requests.map((r) => {
          const p = person(r.requester_id);
          return <div key={r.id} className="flex items-center gap-3 py-3">
            <Link to="/u/$username" params={{ username: p?.username ?? r.requester_id }} className="flex min-w-0 flex-1 items-center gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full border border-border bg-muted">{p?.avatar_url ? <img src={p.avatar_url} alt="" className="h-full w-full object-cover" /> : <UserRound className="h-5 w-5 text-muted-foreground" />}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold">{p?.display_name ?? p?.username ?? label('User', 'مستخدم')}</span>
                <span className="block truncate text-xs text-muted-foreground">{label('Wants to follow you', 'يريد متابعتك')}</span>
              </span>
            </Link>
            <div className="flex shrink-0 items-center gap-2">
              <Button size="sm" className="h-8 rounded-full px-4 text-xs" onClick={() => void acceptRequest(r.id)}>{label('Accept', 'قبول')}</Button>
              <Button variant="outline" size="sm" className="h-8 rounded-full px-3 text-xs text-destructive" onClick={() => void declineRequest(r.id)}>{label('Decline', 'رفض')}</Button>
            </div>
          </div>;
        })}</div>
      </section>}

      {activity.isLoading && <div className="mt-5 space-y-4">{[1, 2, 3, 4].map((i) => <div key={i} className="flex items-center gap-3"><span className="h-11 w-11 shrink-0 animate-pulse rounded-full bg-muted" /><span className="flex-1 space-y-2"><span className="block h-3 w-2/3 animate-pulse rounded-full bg-muted" /><span className="block h-3 w-1/3 animate-pulse rounded-full bg-muted/70" /></span></div>)}</div>}
      {activity.isError && <div className="py-12 text-center"><Button variant="outline" className="rounded-full" onClick={() => void activity.refetch()}>{label('Try again', 'حاول مجددًا')}</Button></div>}

      {!activity.isLoading && !activity.isError && groups.length > 0 && groups.map((group) => <section key={group.key} className="mt-5">
        <h2 className="px-1 pb-1 text-[0.7rem] font-black uppercase tracking-wider text-muted-foreground">{group.label}</h2>
        <div className="divide-y divide-border/60">{group.items.map((n) => {
          const p = person(n.actor_id);
          const Icon = KIND_ICONS[n.kind as keyof typeof KIND_ICONS] ?? Bell;
          return <button type="button" key={n.id} onClick={() => openNotification(n)} className="flex w-full items-center gap-3 py-3 text-start transition active:bg-muted/60">
            <span className="relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full border border-border/70 bg-muted">
              {p?.avatar_url && n.kind !== 'verification' ? <img src={p.avatar_url} alt="" className="h-full w-full object-cover" /> : <UserRound className="h-5 w-5 text-muted-foreground" />}
              <span className="absolute -bottom-0.5 -end-0.5 grid h-[18px] w-[18px] place-items-center rounded-full border-2 border-background bg-primary text-primary-foreground"><Icon className="h-2.5 w-2.5" /></span>
            </span>
            <span className="min-w-0 flex-1 text-sm leading-snug">
              <span className="block truncate">{rowText(n)}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{relTime(n.created_at)}</span>
            </span>
            {!n.read_at && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />}
          </button>;
        })}</div>
      </section>)}

      {!activity.isLoading && !activity.isError && groups.length === 0 && <div className="py-16 text-center">
        <span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-primary/10 text-primary"><Inbox className="h-6 w-6" /></span>
        <p className="text-base font-bold">{label('Nothing here yet', 'لا يوجد شيء هنا بعد')}</p>
        <p className="mx-auto mt-1 max-w-xs text-sm text-muted-foreground">{label('New follows and recording activity will appear here.', 'ستظهر المتابعات وتفاعلات التسجيلات الجديدة هنا.')}</p>
      </div>}
    </>}
  </div>;
}
