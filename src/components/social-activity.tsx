import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing, UserRound, Check, X, Settings, Heart, MessageCircle, Repeat2, UserPlus, BadgeCheck, Inbox, ArrowUpRight } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { useI18n } from '@/lib/i18n';
import { socialMessage, type SocialKind } from '@/lib/social';
import { Button } from './ui/button';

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

  const openNotification = (notification: NonNullable<typeof activity.data>['notifications'][number]) => {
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

  return <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="mx-auto max-w-3xl pb-10">
    <section className="relative isolate overflow-hidden rounded-[2rem] bg-[var(--sports-header-surface)] px-5 py-6 text-[var(--sports-header-foreground)] shadow-xl shadow-primary/10 sm:px-7 sm:py-7">
      <div aria-hidden="true" className="absolute -end-16 -top-24 -z-10 h-64 w-64 rounded-full border-[44px] border-[var(--sports-header-chip)]" />
      <div aria-hidden="true" className="absolute -bottom-20 start-1/3 -z-10 h-48 w-48 rounded-full bg-primary/20 blur-3xl" />
      <div className="flex items-start justify-between gap-4">
        <span className="inline-flex items-center gap-2 rounded-full bg-[var(--sports-header-chip)] px-3 py-1.5 text-[0.65rem] font-black uppercase tracking-[0.18em]"><BellRing className="h-3.5 w-3.5" />{label('Your inbox','صندوقك')}</span>
        <Link to="/settings" aria-label={label('Notification settings','إعدادات الإشعارات')} className="grid h-10 w-10 place-items-center rounded-2xl bg-[var(--sports-header-chip)] transition hover:bg-primary/25"><Settings className="h-4 w-4"/></Link>
      </div>
      <h1 className="mt-6 text-3xl font-black tracking-tight sm:text-4xl">{label('Notifications','الإشعارات')}</h1>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--sports-header-foreground)]/70">{label('Every follow, conversation and replay — neatly in one place.','كل متابعة ومحادثة وتسجيل — بترتيب وفي مكان واحد.')}</p>
      <div className="mt-6 flex gap-7 border-t border-[var(--sports-header-chip)] pt-4">
        <div><span className="block text-2xl font-black tabular-nums">{notifications.length}</span><span className="text-[0.65rem] font-semibold uppercase tracking-wider text-[var(--sports-header-foreground)]/60">{label('Updates','تحديث')}</span></div>
        <div><span className="block text-2xl font-black tabular-nums">{activity.data?.requests.length ?? 0}</span><span className="text-[0.65rem] font-semibold uppercase tracking-wider text-[var(--sports-header-foreground)]/60">{label('Requests','طلبات')}</span></div>
      </div>
    </section>

    {!user ? <div className="relative z-10 mx-4 -mt-3 rounded-3xl border border-border/80 bg-card py-14 text-center shadow-lg"><Bell className="mx-auto mb-3 h-8 w-8 text-primary"/><Button asChild><Link to="/auth">{label('Sign in','تسجيل الدخول')}</Link></Button></div> : <>
      <div className="relative z-10 mx-3 -mt-3 grid grid-cols-4 gap-1 rounded-2xl border border-border/80 bg-card p-1.5 shadow-lg sm:mx-6" data-no-gesture>
        {filters.map((item) => <button type="button" key={item.key} aria-pressed={filter === item.key} onClick={() => setFilter(item.key)} className={`h-10 rounded-xl px-1 text-[0.68rem] font-bold transition sm:text-xs ${filter === item.key ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>{label(item.en,item.ar)}</button>)}
      </div>

      {!!activity.data?.requests.length && <section className="mt-6 overflow-hidden rounded-3xl border border-primary/20 bg-card shadow-sm">
        <div className="flex items-center gap-3 border-b border-border/70 bg-primary/5 px-4 py-4 sm:px-5"><span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-primary-foreground"><UserPlus className="h-4 w-4"/></span><div className="min-w-0 flex-1"><h2 className="text-sm font-black">{label('Follow requests','طلبات المتابعة')}</h2><p className="text-xs text-muted-foreground">{label('Choose who can follow you','اختر من يمكنه متابعتك')}</p></div><span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-black text-primary">{activity.data.requests.length}</span></div>
        <div className="divide-y divide-border/70 px-4 sm:px-5">{activity.data.requests.map(r=>{const p=person(r.requester_id); return <div key={r.id} className="flex flex-wrap items-center gap-3 py-4"><Link to="/u/$username" params={{username:p?.username??r.requester_id}} className="flex min-w-0 flex-1 items-center gap-3"><span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-border bg-muted">{p?.avatar_url?<img src={p.avatar_url} alt="" className="h-full w-full object-cover"/>:<UserRound className="h-5 w-5 text-muted-foreground"/>}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{p?.display_name??p?.username??label('User','مستخدم')}</span><span className="text-xs text-muted-foreground">{label('Wants to follow you','يريد متابعتك')}</span></span></Link><div className="flex gap-2"><Button size="sm" className="rounded-xl" onClick={async()=>{const {error}=await supabase.rpc('respond_follow_request',{_request:r.id,_accept:true});if(error)toast.error(label('Could not update request','تعذر تحديث الطلب'));else {await qc.invalidateQueries({queryKey:['social-activity']});await qc.invalidateQueries({queryKey:['profile']});}}}><Check className="h-4 w-4"/>{label('Accept','قبول')}</Button><Button variant="outline" size="icon" className="h-9 w-9 rounded-xl text-destructive" aria-label={label('Decline','رفض')} onClick={async()=>{const {error}=await supabase.rpc('respond_follow_request',{_request:r.id,_accept:false});if(error)toast.error(label('Could not update request','تعذر تحديث الطلب'));else await qc.invalidateQueries({queryKey:['social-activity']});}}><X className="h-4 w-4"/></Button></div></div>;})}</div>
      </section>}

      <section className="mt-6">
        <div className="mb-3 flex items-end justify-between px-1"><div><p className="text-[0.62rem] font-black uppercase tracking-[0.2em] text-primary">{label('Activity feed','آخر النشاطات')}</p><h2 className="mt-1 text-xl font-black tracking-tight">{label('Latest updates','أحدث التحديثات')}</h2></div><span className="text-xs font-semibold text-muted-foreground">{filtered.length} {label('items','عناصر')}</span></div>
        {activity.isLoading && <div className="space-y-3">{[1,2,3].map(i=><div key={i} className="h-24 animate-pulse rounded-3xl bg-muted/60"/>)}</div>}
        {activity.isError && <Button onClick={()=>void activity.refetch()}>{label('Try again','حاول مجددًا')}</Button>}
        {!activity.isLoading && filtered.length > 0 && <div className="overflow-hidden rounded-3xl border border-border/80 bg-card shadow-sm"><div className="divide-y divide-border/70">{filtered.map(n=>{const p=person(n.actor_id);const Icon=KIND_ICONS[n.kind as keyof typeof KIND_ICONS]??Bell;return <button type="button" key={n.id} onClick={()=>openNotification(n)} className={`group relative flex w-full items-center gap-3 p-4 text-start transition hover:bg-primary/5 sm:gap-4 sm:p-5 ${!n.read_at?'bg-primary/5':''}`}>
          {!n.read_at&&<span className="absolute inset-y-5 start-0 w-1 rounded-full bg-primary"/>}
          <span className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-border/70 bg-muted shadow-xs">{p?.avatar_url&&n.kind!=='verification'?<img src={p.avatar_url} alt="" className="h-full w-full object-cover"/>:<UserRound className="h-5 w-5 text-muted-foreground"/>}<span className="absolute -bottom-1 -end-1 grid h-7 w-7 place-items-center rounded-xl border-2 border-card bg-primary text-primary-foreground shadow-sm"><Icon className="h-3.5 w-3.5"/></span></span>
          <span className="min-w-0 flex-1"><span className="flex items-center gap-2"><span className="truncate text-sm font-black">{n.kind==='verification'?label('MaScores team','فريق MaScores'):(p?.display_name??p?.username??label('User','مستخدم'))}</span>{!n.read_at&&<span className="h-2 w-2 shrink-0 rounded-full bg-primary"/>}</span>{n.kind==='verification'?<><span className="mt-1 block text-sm font-semibold">{n.verification_status==='rejected'?label('Verification request declined','تم رفض طلب التوثيق'):n.verification_badge==='golden'?label('Golden verification approved','تم قبول التوثيق الذهبي'):label('Verification approved','تم قبول التوثيق')}</span>{n.message&&<span className="mt-1 line-clamp-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">{n.message}</span>}</>:<span className="mt-1 block text-sm leading-snug text-muted-foreground">{socialMessage(n.kind as SocialKind,lang==='ar')}</span>}<time className="mt-2 block text-[0.68rem] font-medium text-muted-foreground">{new Date(n.created_at).toLocaleString(lang==='ar'?'ar':'en',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</time></span>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-border/70 text-muted-foreground transition group-hover:border-primary/30 group-hover:bg-primary group-hover:text-primary-foreground"><ArrowUpRight className="h-4 w-4 rtl:-rotate-90"/></span>
        </button>;})}</div></div>}
        {!activity.isLoading && filtered.length===0 && <div className="rounded-3xl border border-dashed border-border bg-card/60 py-16 text-center"><span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-primary/10 text-primary"><Inbox className="h-7 w-7"/></span><p className="text-lg font-black">{label('Nothing here yet','لا يوجد شيء هنا بعد')}</p><p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">{label('New follows and recording activity will appear here.','ستظهر المتابعات وتفاعلات التسجيلات الجديدة هنا.')}</p></div>}
      </section>
    </>}
  </div>;
}
