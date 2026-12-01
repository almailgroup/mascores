import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Trash2, Mic, Pencil, X, UserRound, Globe, Lock } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { RecordingPlayer } from '@/components/recording-player';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { useI18n } from '@/lib/i18n';
import { uploadMedia } from '@/components/admin/upload';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { SocialScreen } from '@/components/social-screen';
import { RecordingSocial } from '@/components/recording-social';
import { RecordingDescription } from '@/components/recording-description';

export type Replay={id:string;host_id:string;title:string;cover_url:string|null;audio_url:string;duration_seconds:number;created_at:string;match_id:string|null;is_public:boolean;speaker_timeline?:unknown;description?:string|null;chat_log?:unknown};
export function VoiceReplays({hostId,matchId,mine=false,limit=50,publicOnly=false,reposts=false,focusId,feed=false}:{hostId?:string;matchId?:string;mine?:boolean;limit?:number;publicOnly?:boolean;reposts?:boolean;focusId?:string;feed?:boolean}) {
  const {user}=useAuth();const {lang}=useI18n();const label=(en:string,ar:string)=>lang==='ar'?ar:en;const qc=useQueryClient();
  const owner=mine?user?.id:hostId;const own=!!user&&owner===user.id;
  const [visibility,setVisibility]=useState<'all'|'public'|'private'>('all');const [editing,setEditing]=useState<Replay|null>(null);const [title,setTitle]=useState('');const [photo,setPhoto]=useState<File|null>(null);const [busy,setBusy]=useState(false);const [desc,setDesc]=useState('');const [descAsked,setDescAsked]=useState<string|null>(null);const descRef=useRef<HTMLTextAreaElement>(null);
  const [confirmAction, setConfirmAction] = useState<{ kind: 'privacy' | 'delete'; replay: Replay } | null>(null);
  const replays=useQuery({queryKey:['voice-replays',owner,matchId,limit,publicOnly,visibility,reposts,user?.id],enabled:!mine||!!user,queryFn:async()=>{
    let query=supabase.from('voice_recordings').select('id,host_id,title,cover_url,audio_url,duration_seconds,created_at,match_id,is_public,speaker_timeline,description,chat_log').order('created_at',{ascending:false}).limit(limit);
    if(owner&&!reposts)query=query.eq('host_id',owner);
    if(reposts&&owner){const {data,error}=await supabase.from('recording_interactions').select('recording_id').eq('user_id',owner).eq('kind','repost');if(error)throw error;if(!data?.length)return [];query=query.in('id',data.map(r=>r.recording_id));}
    if(matchId)query=query.eq('match_id',matchId);
    if(publicOnly)query=query.eq('is_public',true);else if(own&&visibility!=='all')query=query.eq('is_public',visibility==='public');
    const {data,error}=await query;if(error)throw error;return (data??[]) as Replay[];
  }});
  const refresh=async()=>{await qc.invalidateQueries({queryKey:['voice-replays']});await qc.invalidateQueries({queryKey:['profile']});};
  return <div className={feed?'-mx-4 h-[calc(100dvh-14rem)] snap-y snap-mandatory overflow-y-auto overscroll-contain px-4':'space-y-4'} data-no-gesture={feed||undefined}>
    {own&&!publicOnly&&!reposts&&<div className="mb-3 inline-flex gap-1 rounded-2xl border border-border/80 bg-muted/50 p-1">{(['all','public','private'] as const).map(v=><button type="button" key={v} onClick={()=>setVisibility(v)} className={`h-8 rounded-xl px-3.5 text-xs font-bold transition ${visibility===v?'bg-card text-foreground shadow-xs':'text-muted-foreground hover:text-foreground'}`}>{v==='all'?label('All','الكل'):v==='public'?label('Public','عام'):label('Private','خاص')}</button>)}</div>}
    {replays.isLoading&&<Loader2 className="mx-auto my-8 animate-spin"/>}{replays.isError&&<Button onClick={()=>void replays.refetch()}>{label('Try again','حاول مجددًا')}</Button>}
    {replays.data?.length===0&&<div className="rounded-3xl border border-border/80 bg-card py-14 text-center shadow-xs"><span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground"><Mic className="h-6 w-6"/></span><p className="text-sm font-medium text-muted-foreground">{reposts?label('No reposts yet','لا توجد إعادة نشر بعد'):label('No recordings yet','لا توجد تسجيلات بعد')}</p></div>}
    {replays.data?.map(replay=><article key={replay.id} id={`recording-${replay.id}`} className={feed?'flex min-h-full snap-start flex-col justify-center border-b border-border py-6':'rounded-3xl border border-border/80 bg-card p-4 shadow-xs sm:p-5'}>
      <ReplayHost hostId={replay.host_id}/>
      <div className="mb-3 flex items-start gap-3"><div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-border/80 bg-muted">{replay.cover_url?<img src={replay.cover_url} alt="" className="h-full w-full object-cover"/>:<Mic className="h-6 w-6 text-muted-foreground"/>}</div><div className="min-w-0 flex-1"><h3 className="break-words text-base font-bold leading-snug">{replay.title}</h3><div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"><span className="tabular-nums">{Math.floor(replay.duration_seconds/60)}:{String(Math.floor(replay.duration_seconds%60)).padStart(2,'0')}</span><span>·</span><span>{new Date(replay.created_at).toLocaleDateString(lang==='ar'?'ar':'en-GB',{day:'numeric',month:'short',year:'numeric'})}</span>{replay.host_id===user?.id&&<span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.65rem] font-semibold ${replay.is_public?'bg-primary/10 text-primary':'bg-muted text-muted-foreground'}`}>{replay.is_public?<Globe className="h-3 w-3"/>:<Lock className="h-3 w-3"/>}{replay.is_public?label('Published','منشور'):label('Private','خاص')}</span>}</div></div>{replay.host_id===user?.id&&<Button size="icon" variant="ghost" className="h-9 w-9 rounded-full" aria-label="Edit recording" onClick={()=>{setEditing(replay);setTitle(replay.title);setPhoto(null);setDesc(replay.description??'' );}}><Pencil className="h-4 w-4"/></Button>}</div>
      {replay.description&&<div className="mb-4"><RecordingDescription text={replay.description}/></div>}
      <ReplayAudio replay={replay} focus={focusId===replay.id}/>
      <RecordingSocial recordingId={replay.id} hostId={replay.host_id} title={replay.title}/>
      {replay.host_id===user?.id&&<div className="mt-3 flex items-center gap-2 border-t border-border/70 pt-3"><Button size="sm" variant="outline" className="rounded-xl font-semibold" disabled={busy} onClick={()=>setConfirmAction({kind:'privacy',replay})}>{replay.is_public?label('Make private','جعله خاصًا'):label('Publish','نشر')}</Button><Button variant="ghost" size="icon" aria-label="Delete replay" disabled={busy} className="ms-auto h-9 w-9 rounded-xl text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={()=>setConfirmAction({kind:'delete',replay})}><Trash2 className="h-4 w-4"/></Button></div>}
    </article>)}
    <Dialog open={!!confirmAction} onOpenChange={(open)=>{if(!open&&!busy)setConfirmAction(null);}}>
      <DialogContent overlayClassName="z-[149] bg-foreground/55 backdrop-blur-sm" dir={lang==='ar'?'rtl':'ltr'} className="z-[150] w-[calc(100%-2rem)] max-w-sm rounded-3xl border-border/80 bg-card p-6 text-center shadow-2xl">
        <span className={`mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl ${confirmAction?.kind==='delete'?'bg-destructive/10 text-destructive':'bg-primary/10 text-primary'}`}>
          {confirmAction?.kind==='delete'?<Trash2 className="h-6 w-6"/>:confirmAction?.replay.is_public?<Lock className="h-6 w-6"/>:<Globe className="h-6 w-6"/>}
        </span>
        <DialogTitle className="text-lg font-bold">
          {confirmAction?.kind==='delete'
            ? label('Delete this recording?','حذف هذا التسجيل؟')
            : confirmAction?.replay.is_public
              ? label('Make this recording private?','جعل هذا التسجيل خاصًا؟')
              : label('Publish this recording?','نشر هذا التسجيل؟')}
        </DialogTitle>
        <DialogDescription className="text-sm">
          {confirmAction?.kind==='delete'
            ? label('This recording will be permanently removed from your profile.','سيتم حذف هذا التسجيل نهائيًا من ملفك الشخصي.')
            : confirmAction?.replay.is_public
              ? label('Only you will be able to see and play it.','ستتمكن أنت فقط من رؤيته وتشغيله.')
              : label('Visitors who can view your profile will be able to listen.','سيتمكن زوار ملفك من الاستماع إلى هذا التسجيل.')}
        </DialogDescription>
        <div className="mt-2 grid grid-cols-2 gap-3 pt-1">
          <Button variant="secondary" className="h-11 rounded-xl font-semibold" disabled={busy} onClick={()=>setConfirmAction(null)}>{label('Cancel','إلغاء')}</Button>
          <Button variant={confirmAction?.kind==='delete'?'destructive':'default'} className="h-11 rounded-xl font-semibold" disabled={busy} onClick={async()=>{
            if(!confirmAction)return;
            setBusy(true);
            if(confirmAction.kind==='delete'){
              const {error}=await supabase.from('voice_recordings').delete().eq('id',confirmAction.replay.id);
              if(error)toast.error(label('Could not delete','تعذر الحذف'));else {await refresh();setConfirmAction(null);}
            }else{
              const {error}=await supabase.from('voice_recordings').update({is_public:!confirmAction.replay.is_public}).eq('id',confirmAction.replay.id);
              if(error)toast.error(label('Could not update recording','تعذر تحديث التسجيل'));else {await refresh();setConfirmAction(null);}
            }
            setBusy(false);
          }}>{confirmAction?.kind==='delete'?label('Delete','حذف'):label('Confirm','تأكيد')}</Button>
        </div>
      </DialogContent>
    </Dialog>
    <SocialScreen open={!!editing} title={label('Edit recording','تعديل التسجيل')} onClose={()=>{if(!busy)setEditing(null);}}><form className="space-y-5" onSubmit={async e=>{e.preventDefault();if(!editing||!user||!title.trim()||busy)return;setBusy(true);try{let cover=editing.cover_url;if(photo)cover=await uploadMedia('avatars',photo,user.id);const {error}=await supabase.from('voice_recordings').update({title:title.trim(),cover_url:cover,description:desc.trim()||null}).eq('id',editing.id).eq('host_id',user.id);if(error)throw error;await refresh();setEditing(null);}catch{toast.error('Could not save recording');}finally{setBusy(false);}}}>{editing&&!desc.trim()&&descAsked!==editing.id&&<div className="flex items-center gap-2 border-b border-border pb-3"><p className="flex-1 text-sm text-muted-foreground">{label('Wanna add a description?','تريد إضافة وصف؟')}<Button type="button" variant="ghost" size="sm" className="ms-1 text-primary" onClick={()=>descRef.current?.focus()}>{label('Add one','أضف وصفًا')}</Button></p><Button type="button" size="icon" variant="ghost" aria-label={label('Dismiss','إغلاق')} onClick={()=>setDescAsked(editing.id)}><X className="h-4 w-4"/></Button></div>}<label className="block text-sm">{label('Title','العنوان')}<input required maxLength={200} value={title} onChange={e=>setTitle(e.target.value)} className="mt-2 w-full rounded-md border border-border bg-background p-3 text-base"/></label><label className="block text-sm font-medium"><span className="flex items-center justify-between">{label('Description','الوصف')}<span className="text-xs font-normal text-muted-foreground">{label('Optional','اختياري')}</span></span><textarea ref={descRef} rows={6} maxLength={1000} value={desc} onChange={e=>setDesc(e.target.value)} placeholder={label('What was this conversation about?','عن ماذا كان الحديث؟')} className="mt-2 min-h-40 w-full resize-none rounded-md border border-border bg-muted/30 p-4 text-base leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"/><span className="mt-1 block text-end text-xs font-normal text-muted-foreground">{desc.length}/1000</span></label><label className="block text-sm">{label('Photo','الصورة')}<input type="file" accept="image/*" onChange={e=>setPhoto(e.target.files?.[0]??null)} className="mt-2 block w-full text-base"/></label><Button type="submit" disabled={busy||!title.trim()} className="w-full">{label('Save changes','حفظ التغييرات')}</Button></form></SocialScreen>
  </div>;
}
function ReplayHost({hostId}:{hostId:string}) {
  const host=useQuery({queryKey:['social-host',hostId],queryFn:async()=>{const {data}=await supabase.rpc('social_identity',{_ids:[hostId]});return data?.[0];}});
  const p=host.data;if(!p)return <div className="mb-3 h-10"/>;
  return <Link to="/u/$username" params={{username:p.username??hostId}} className="mb-3 flex items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted">{p.avatar_url?<img src={p.avatar_url} alt="" className="h-full w-full object-cover"/>:<UserRound className="h-5 w-5 text-muted-foreground"/>}</span><span className="min-w-0"><span className="block truncate text-sm font-semibold">{p.display_name??p.username}</span>{p.username&&<span className="block truncate text-xs text-muted-foreground">@{p.username}</span>}</span></Link>;
}
function ReplayAudio({replay,focus}:{replay:Replay;focus:boolean}) {
  const ref=useRef<HTMLDivElement>(null);const {user}=useAuth();
  const audio=useQuery({queryKey:['recording-audio',replay.id,user?.id],staleTime:240000,queryFn:async()=>{
    const marker='/voice-recordings/';const index=replay.audio_url.indexOf(marker);if(index<0)throw new Error('Recording unavailable');const path=decodeURIComponent(replay.audio_url.slice(index+marker.length).split('?')[0]??'');const {data,error}=await supabase.storage.from('voice-recordings').createSignedUrl(path,3600);if(error)throw error;return data.signedUrl;
  }});
  useEffect(()=>{if(focus)ref.current?.scrollIntoView({block:'center'});},[focus]);
  return <div ref={ref}><RecordingPlayer src={audio.data} loading={audio.isLoading} failed={audio.isError} onRetry={()=>void audio.refetch()} duration={replay.duration_seconds} cover={replay.cover_url} timeline={replay.speaker_timeline} chat={replay.chat_log}/></div>;
}
