import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, UserRound, Check, X, Settings, Heart, MessageCircle, Repeat2, UserPlus, BadgeCheck, ChevronRight } from 'lucide-react';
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

export function SocialActivity() {
  const activity = useSocialActivity(); const {user} = useAuth(); const qc=useQueryClient(); const {lang}=useI18n(); const navigate=useNavigate();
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

  return <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="mx-auto max-w-2xl pb-8">
    <div className="mb-5 flex items-end justify-between gap-3"><div><p className="text-[0.65rem] font-black uppercase tracking-[0.2em] text-primary">{label('Your activity','نشاطك')}</p><h1 className="mt-1 text-3xl font-black tracking-tight">{label('Notifications','الإشعارات')}</h1><p className="mt-1 text-sm text-muted-foreground">{label('New activity opens automatically as read.','يُحدَّث النشاط الجديد كمقروء تلقائيًا.')}</p></div><Button asChild variant="outline" size="icon" className="h-11 w-11 rounded-2xl" aria-label={label('Settings','الإعدادات')}><Link to="/settings"><Settings className="h-5 w-5"/></Link></Button></div>
    {!user ? <div className="rounded-3xl border border-border/80 bg-card py-14 text-center"><Bell className="mx-auto mb-3 h-8 w-8 text-primary"/><Button asChild><Link to="/auth">{label('Sign in','تسجيل الدخول')}</Link></Button></div> : <>
      {!!activity.data?.requests.length && <section className="mb-5 overflow-hidden rounded-3xl border border-border/80 bg-card shadow-xs"><div className="flex items-center gap-2 border-b border-border/70 px-4 py-3"><UserPlus className="h-4 w-4 text-primary"/><h2 className="text-xs font-black uppercase tracking-widest">{label('Follow requests','طلبات المتابعة')}</h2><span className="ms-auto rounded-full bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary">{activity.data.requests.length}</span></div><div className="divide-y divide-border/70 px-4">{activity.data.requests.map(r=>{const p=person(r.requester_id); return <div key={r.id} className="flex items-center gap-3 py-4"><Link to="/u/$username" params={{username:p?.username??r.requester_id}} className="flex min-w-0 flex-1 items-center gap-3"><span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted">{p?.avatar_url?<img src={p.avatar_url} alt="" className="h-full w-full object-cover"/>:<UserRound className="h-5 w-5 text-muted-foreground"/>}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{p?.display_name??p?.username??label('User','مستخدم')}</span><span className="text-xs text-muted-foreground">{label('Wants to follow you','يريد متابعتك')}</span></span></Link><div className="flex gap-2">{[true,false].map(accept=><Button key={String(accept)} variant={accept?'default':'outline'} size="icon" className={`h-9 w-9 rounded-xl ${!accept?'text-destructive':''}`} aria-label={accept?label('Accept','قبول'):label('Decline','رفض')} onClick={async()=>{const {error}=await supabase.rpc('respond_follow_request',{_request:r.id,_accept:accept});if(error)toast.error('Could not update request');else {await qc.invalidateQueries({queryKey:['social-activity']});await qc.invalidateQueries({queryKey:['profile']});}}}>{accept?<Check className="h-4 w-4"/>:<X className="h-4 w-4"/>}</Button>)}</div></div>;})}</div></section>}
      {activity.isLoading && <div className="space-y-3">{[1,2,3].map(i=><div key={i} className="h-24 animate-pulse rounded-3xl bg-muted/60"/>)}</div>}
      {activity.isError && <Button onClick={()=>void activity.refetch()}>{label('Try again','حاول مجددًا')}</Button>}
      <div className="space-y-2.5">{activity.data?.notifications.map(n=>{const p=person(n.actor_id);const Icon=KIND_ICONS[n.kind as keyof typeof KIND_ICONS]??Bell;return <button type="button" key={n.id} onClick={()=>openNotification(n)} className={`group relative flex w-full items-start gap-3 overflow-hidden rounded-3xl border p-4 text-start shadow-xs transition hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-md ${!n.read_at?'border-primary/35 bg-primary/7':'border-border/80 bg-card'}`}>
        {!n.read_at&&<span className="absolute inset-y-4 start-0 w-1 rounded-full bg-primary"/>}
        <span className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border/70 bg-muted">{p?.avatar_url&&n.kind!=='verification'?<img src={p.avatar_url} alt="" className="h-full w-full object-cover"/>:<UserRound className="h-5 w-5 text-muted-foreground"/>}<span className="absolute -bottom-1 -end-1 grid h-6 w-6 place-items-center rounded-full border-2 border-card bg-primary text-primary-foreground"><Icon className="h-3 w-3"/></span></span>
        <span className="min-w-0 flex-1"><span className="block text-sm font-black">{n.kind==='verification'?label('MaScores team','فريق MaScores'):(p?.display_name??p?.username??label('User','مستخدم'))}</span>{n.kind==='verification'?<><span className="mt-1 block text-sm font-semibold">{n.verification_status==='rejected'?label('Verification request declined','تم رفض طلب التوثيق'):n.verification_badge==='golden'?label('Golden verification approved','تم قبول التوثيق الذهبي'):label('Verification approved','تم قبول التوثيق')}</span>{n.message&&<span className="mt-1 block whitespace-pre-wrap break-words text-sm text-muted-foreground">{n.message}</span>}</>:<span className="mt-0.5 block text-sm text-muted-foreground">{socialMessage(n.kind as SocialKind,lang==='ar')}</span>}<span className="mt-2 flex items-center justify-between gap-2"><time className="text-[0.68rem] font-medium text-muted-foreground">{new Date(n.created_at).toLocaleString(lang==='ar'?'ar':'en',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</time><span className="inline-flex items-center gap-1 text-[0.68rem] font-bold text-primary opacity-0 transition group-hover:opacity-100">{n.recording_id?label('Open recording','فتح التسجيل'):label('Open','فتح')}<ChevronRight className="h-3 w-3 rtl:rotate-180"/></span></span></span>
      </button>;})}</div>
      {activity.data?.notifications.length===0 && <div className="rounded-3xl border border-dashed border-border bg-card/60 py-16 text-center"><span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Bell className="h-6 w-6"/></span><p className="font-bold">{label('You’re all caught up','اطلعت على كل جديد')}</p><p className="mt-1 text-sm text-muted-foreground">{label('New follows and recording activity will appear here.','ستظهر المتابعات وتفاعلات التسجيلات الجديدة هنا.')}</p></div>}
    </>}
  </div>;
}
