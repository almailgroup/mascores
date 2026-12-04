import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Loader2, Lock, BadgeCheck, UserRound, Settings, Grid3X3, Repeat2, Mail, Phone, Bell, Share2, Ban, ChevronRight, Search, Send } from 'lucide-react';
import { AppShell, BackButton, SwipeTabGroup, SwipeTabPanels, SwipeTabs } from '@/components/app-shell';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { VoiceReplays } from '@/components/voice-replays';
import { VoiceBadge } from '@/components/voice-people';
import { SocialScreen } from '@/components/social-screen';
import { AccountPrivacy } from '@/components/account-privacy';
import { SocialActivityButton } from '@/components/social-activity';
import { SocialReport } from '@/components/social-report';
import { SocialShare } from '@/components/social-share';
import { BlockUserButton } from '@/components/block-user-button';
import { useBlockedUsers } from '@/lib/blocks';
import { Button } from '@/components/ui/button';
import { useSignInAction } from '@/lib/sign-in-action';
import { useI18n } from '@/lib/i18n';
import { toast } from 'sonner';

export const Route = createFileRoute('/u/$username')({
  validateSearch: (search: Record<string, unknown>): { recording?: string } => ({ recording: typeof search.recording === 'string' ? search.recording : undefined }),
  head: ({ params }) => ({meta:[{title:`@${params.username} — MaScores`},{name:'description',content:`Football profile and recordings from @${params.username} on MaScores.`},{property:'og:title',content:`@${params.username} — MaScores`},{property:'og:description',content:'Recordings, followers and football conversations.'},{property:'og:type',content:'profile'},{name:'twitter:card',content:'summary'}]}),
  component: ProfilePage,
});
type Person = {id:string; username:string|null; display_name:string|null; avatar_url:string|null};
type Profile = Person & {bio:string|null;is_public:boolean;can_view:boolean;followers:number|null;following:number|null;recordings:number;badge:string|null;hide_follows?:boolean};
function FollowList({ userId, kind, onClose }: { userId: string; kind: 'followers' | 'following'; onClose: () => void }) {
  const [q, setQ] = useState('');
  const { lang } = useI18n();
  const people = useQuery({
    queryKey: ['follow-list', userId, kind],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('social_follow_list', { _user: userId, _kind: kind });
      if (error) throw error;
      return data ?? [];
    },
  });
  const list = (people.data ?? []).filter((p) => `${p.display_name ?? ''} ${p.username ?? ''}`.toLowerCase().includes(q.toLowerCase().trim()));
  return (
    <SocialScreen open title={kind === 'followers' ? (lang === 'ar' ? 'المتابعون' : 'Followers') : (lang === 'ar' ? 'يتابع' : 'Following')} onClose={onClose}>
      <div className="mb-5 flex items-center gap-2.5 rounded-2xl border border-border bg-card px-4 py-2.5 shadow-xs">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          autoComplete="off"
          autoFocus
          aria-label="Search users"
          placeholder={lang === 'ar' ? 'البحث عن أشخاص…' : 'Search people…'}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="min-w-0 flex-1 bg-transparent text-base outline-none"
        />
      </div>
      {people.isLoading && <Loader2 className="mx-auto my-8 animate-spin text-muted-foreground" />}
      {people.isError && <Button onClick={() => void people.refetch()}>{lang === 'ar' ? 'حاول مجددًا' : 'Try again'}</Button>}
      <div className="divide-y divide-border/70 rounded-3xl border border-border/80 bg-card px-3">
        {list.map((p) => (
          <Link key={p.id} to="/u/$username" params={{ username: p.username ?? p.id }} onClick={onClose} className="flex items-center gap-3 py-3 transition hover:opacity-80">
            <Avatar person={p} />
            <div className="min-w-0 flex-1">
              <div className="break-words text-sm font-bold">{p.display_name ?? p.username}</div>
              <div className="text-xs text-muted-foreground">@{p.username}</div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/60 rtl:rotate-180" />
          </Link>
        ))}
        {!people.isLoading && list.length === 0 && (
          <p className="py-12 text-center text-sm text-muted-foreground">{lang === 'ar' ? 'لا توجد نتائج' : 'No people found'}</p>
        )}
      </div>
    </SocialScreen>
  );
}
function Avatar({ person, large = false }: { person: Person; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full border-2 ${large ? 'h-20 w-20 border-primary/25 bg-muted shadow-md ring-4 ring-background sm:h-24 sm:w-24' : 'h-11 w-11 border-border bg-muted'}`}>
      {person.avatar_url && !failed
        ? <img alt="" src={person.avatar_url} onError={() => setFailed(true)} className="h-full w-full object-cover" />
        : <UserRound className={large ? 'h-9 w-9 text-muted-foreground' : 'h-5 w-5 text-muted-foreground'} />}
    </div>
  );
}
function ProfilePage() {
  const {username}=Route.useParams(); const {recording}=Route.useSearch(); const {user}=useAuth();const qc=useQueryClient(); const signIn=useSignInAction();const {lang}=useI18n();const label=(en:string,ar:string)=>lang==='ar'?ar:en;
  const [followList,setFollowList]=useState<'followers'|'following'|null>(null);const [editing,setEditing]=useState(false);const [name,setName]=useState('');const [bio,setBio]=useState('');const [saving,setSaving]=useState(false);const [followBusy,setFollowBusy]=useState(false);const [tab,setTab]=useState<'recordings'|'reposts'>('recordings');
  const [shareOpen,setShareOpen]=useState(false);const [phone,setPhone]=useState('');const [email,setEmail]=useState('');
  const profile=useQuery({queryKey:['profile',username,user?.id],queryFn:async()=>{const {data,error}=await supabase.rpc('social_profile',{_username:username});if(error)throw error;return data as Profile|null;}});
  const target=profile.data;const own=target?.id===user?.id;const {isBlocked}=useBlockedUsers();const blocked=!own&&isBlocked(target?.id);
  const relationship=useQuery({queryKey:['social-follow',user?.id,target?.id],enabled:!!user&&!!target&&!own,queryFn:async()=>{if(!user||!target)return {following:false,requested:false};const [f,r]=await Promise.all([supabase.from('profile_follows').select('id').eq('follower_id',user.id).eq('following_id',target.id).maybeSingle(),supabase.from('follow_requests').select('id').eq('requester_id',user.id).eq('target_id',target.id).maybeSingle()]);if(f.error||r.error)throw f.error??r.error;return {following:!!f.data,requested:!!r.data};}});
  const toggleFollow=async()=>{
    if(!user){signIn();return;}if(!target||followBusy)return;setFollowBusy(true);
    const f=relationship.data?.following;const requested=relationship.data?.requested;
    const result=f?await supabase.from('profile_follows').delete().eq('follower_id',user.id).eq('following_id',target.id):requested?await supabase.from('follow_requests').delete().eq('requester_id',user.id).eq('target_id',target.id):target.is_public?await supabase.from('profile_follows').insert({follower_id:user.id,following_id:target.id}):await supabase.from('follow_requests').insert({requester_id:user.id,target_id:target.id});
    if(result.error)toast.error(label('Could not update follow','تعذر تحديث المتابعة'));else {await qc.invalidateQueries({queryKey:['social-follow']});await qc.invalidateQueries({queryKey:['profile']});}setFollowBusy(false);
  };
  if(profile.isLoading)return <AppShell><Loader2 className="mx-auto my-16 animate-spin"/></AppShell>;
  if(profile.isError)return <AppShell><BackButton/><Button onClick={()=>void profile.refetch()}>Try again</Button></AppShell>;
  if(!target)return <AppShell><BackButton/><p className="py-12 text-center">{label('Profile not found','الحساب غير موجود')}</p></AppShell>;
  return (
    <AppShell>
        <div className="mx-auto w-full max-w-2xl">
          <header className="mb-4 flex items-center gap-2">
            <BackButton iconOnly />
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <h1 className="min-w-0 break-words text-lg font-extrabold tracking-tight">
                {!target.is_public && <Lock className="me-1 inline h-4 w-4 text-muted-foreground" />}
                {target.username}
              </h1>
              <VoiceBadge badge={target.badge} />
            </div>
            {own && (
              <div className="flex items-center gap-1">
                <SocialActivityButton />
                <Button asChild variant="ghost" size="icon" className="rounded-full" aria-label={label('Settings', 'الإعدادات')}>
                  <Link to="/settings"><Settings className="h-5 w-5" /></Link>
                </Button>
              </div>
            )}
          </header>

          <section className="overflow-hidden rounded-3xl border border-border/80 bg-card shadow-sm">
            <div className="h-14 bg-gradient-to-r from-[var(--sports-header-surface)] via-primary/80 to-[var(--sports-header-surface)]" />
            <div className="px-4 pb-5 sm:px-6">
              <div className="-mt-8 grid grid-cols-[80px_minmax(0,1fr)] items-end gap-4 sm:-mt-10 sm:grid-cols-[96px_minmax(0,1fr)] sm:gap-6">
                <Avatar person={target} large />
                <div className="grid min-w-0 grid-cols-3 gap-1 pt-9 text-center sm:pt-11">
                  <div className="flex h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-2xl">
                    <span className="block w-full text-center text-lg font-bold leading-6 tabular-nums">{target.recordings}</span>
                    <span className="block w-full text-center text-xs font-normal leading-4 text-muted-foreground">{label('recordings', 'تسجيلات')}</span>
                  </div>
                  <Button
                    variant="ghost"
                    className="flex h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-0 py-0 disabled:opacity-100"
                    disabled={(!target.can_view && !own) || !!target.hide_follows}
                    onClick={() => setFollowList('followers')}
                  >
                    <span className="block w-full text-center text-lg font-bold leading-6 tabular-nums">{target.hide_follows ? <Lock className="mx-auto h-4 w-4" /> : target.followers}</span>
                    <span className="block w-full text-center text-xs font-normal leading-4 text-muted-foreground">{label('followers', 'متابعون')}</span>
                  </Button>
                  <Button
                    variant="ghost"
                    className="flex h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-0 py-0 disabled:opacity-100"
                    disabled={(!target.can_view && !own) || !!target.hide_follows}
                    onClick={() => setFollowList('following')}
                  >
                    <span className="block w-full text-center text-lg font-bold leading-6 tabular-nums">{target.hide_follows ? <Lock className="mx-auto h-4 w-4" /> : target.following}</span>
                    <span className="block w-full text-center text-xs font-normal leading-4 text-muted-foreground">{label('following', 'يتابع')}</span>
                  </Button>
                </div>
              </div>

              <div className="mt-4">
                <h2 className="min-w-0 break-words text-base font-bold [overflow-wrap:anywhere]">{target.display_name ?? target.username}</h2>
                {target.bio && <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground/90">{target.bio}</p>}
                <PublicContacts userId={target.id} />
              </div>

              <div className="mt-5 flex items-center gap-2" data-no-gesture>
                {own ? (
                  <>
                    <Button
                      variant="secondary"
                      className="h-10 flex-1 rounded-xl font-semibold"
                      onClick={async () => {
                        setName(target.display_name ?? '');
                        setBio(target.bio ?? '');
                        setEditing(true);
                        if (user) {
                          const { data } = await supabase.from('profile_contacts').select('phone,email').eq('user_id', user.id).maybeSingle();
                          setPhone(data?.phone ?? '');
                          setEmail(data?.email ?? user.email ?? '');
                        }
                      }}
                    >
                      {label('Edit profile', 'تعديل الملف الشخصي')}
                    </Button>
                    <Button asChild variant="outline" className="h-10 flex-1 rounded-xl font-semibold">
                      <Link to="/verify"><BadgeCheck className="h-4 w-4 text-primary" />{label('Verification', 'التوثيق')}</Link>
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      className="h-10 flex-1 rounded-xl font-bold"
                      variant={relationship.data?.following || relationship.data?.requested ? 'secondary' : 'default'}
                      disabled={blocked || followBusy || relationship.isLoading}
                      onClick={() => void toggleFollow()}
                    >
                      {followBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : relationship.data?.following ? label('Following', 'يتابع') : relationship.data?.requested ? label('Requested', 'تم الطلب') : label('Follow', 'متابعة')}
                    </Button>
                    {!blocked && (
                      user ? (
                        <Button asChild variant="secondary" className="h-10 flex-1 rounded-xl font-bold">
                          <Link to="/voice/messages" search={{ to: target.id }}>
                            <Send className="h-4 w-4" />
                            {label('Message', 'رسالة')}
                          </Link>
                        </Button>
                      ) : (
                        <Button variant="secondary" className="h-10 flex-1 rounded-xl font-bold" onClick={signIn}>
                          <Send className="h-4 w-4" />
                          {label('Message', 'رسالة')}
                        </Button>
                      )
                    )}
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label="Share profile"
                      onClick={() => setShareOpen(true)}
                      className="h-10 w-10 rounded-xl border-border/80 bg-card/80 text-muted-foreground hover:text-foreground"
                    >
                      <Share2 className="h-4 w-4" />
                    </Button>
                    <SocialReport targetUserId={target.id} />
                    <BlockUserButton targetUserId={target.id} name={target.display_name ?? target.username ?? ''} className="h-10 w-10" />
                  </>
                )}
              </div>

              {own && (
                <Link
                  to="/notifications"
                  className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-primary/8 px-3.5 py-2.5 text-xs font-bold text-primary transition hover:bg-primary/12"
                >
                  <span className="inline-flex items-center gap-2"><Bell className="h-4 w-4" />{label('Follow requests and activity', 'طلبات المتابعة والإشعارات')}</span>
                  <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                </Link>
              )}
            </div>
          </section>

          <div className="mt-5">
            {blocked ? (
              <div className="rounded-3xl border border-border/80 bg-card px-6 py-12 text-center shadow-xs">
                <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
                  <Ban className="h-7 w-7" />
                </span>
                <h2 className="text-base font-bold">{label('You blocked this account', 'لقد حظرت هذا الحساب')}</h2>
                <p className="mt-1.5 text-sm text-muted-foreground">{label('Unblock to see their recordings and activity again.', 'ألغِ الحظر لرؤية تسجيلاته ونشاطه مجددًا.')}</p>
              </div>
            ) : target.can_view || own ? (
              <SwipeTabGroup tabs={['recordings', 'reposts'] as const} value={tab} onChange={setTab}>
                <SwipeTabs layout="grid" indicatorClassName="bg-primary" indicatorInset={20} className="mb-4 grid-cols-2 border-b border-border">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'recordings'}
                    aria-label="Recordings"
                    onClick={() => setTab('recordings')}
                    className={`inline-flex h-11 items-center justify-center gap-2 text-sm font-bold transition-colors duration-200 ${tab === 'recordings' ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                  >
                    <Grid3X3 className={`h-4 w-4 ${tab === 'recordings' ? 'text-primary' : ''}`} />
                    {label('Recordings', 'التسجيلات')}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'reposts'}
                    aria-label="Reposts"
                    onClick={() => setTab('reposts')}
                    className={`inline-flex h-11 items-center justify-center gap-2 text-sm font-bold transition-colors duration-200 ${tab === 'reposts' ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                  >
                    <Repeat2 className={`h-4 w-4 ${tab === 'reposts' ? 'text-primary' : ''}`} />
                    {label('Reposts', 'إعادة النشر')}
                  </button>
                </SwipeTabs>
                <SwipeTabPanels
                  renderPanel={(panelTab: 'recordings' | 'reposts', isActive: boolean) => (
                    <VoiceReplays hostId={target.id} publicOnly={!own} reposts={panelTab === 'reposts'} focusId={isActive ? recording : undefined} />
                  )}
                />
              </SwipeTabGroup>
            ) : (
              <div className="rounded-3xl border border-border/80 bg-card px-6 py-12 text-center shadow-xs">
                <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-muted text-foreground">
                  <Lock className="h-6 w-6" />
                </span>
                <h2 className="text-base font-bold">{label('This account is private', 'هذا الحساب خاص')}</h2>
                <p className="mt-1.5 text-sm text-muted-foreground">{label('Follow this account to see their recordings.', 'تابع هذا الحساب لرؤية تسجيلاته.')}</p>
              </div>
            )}
          </div>

          <SocialShare open={shareOpen} onOpenChange={setShareOpen} title={target.display_name ?? target.username ?? 'MaScores'} url={`https://mascores.live/u/${encodeURIComponent(target.username ?? target.id)}`} />
          {followList && <FollowList userId={target.id} kind={followList} onClose={() => setFollowList(null)} />}
          <SocialScreen open={editing} title={label('Edit profile', 'تعديل الملف الشخصي')} onClose={() => { if (!saving) setEditing(false); }}>
            <div className="mb-5 flex items-center gap-4 rounded-3xl border border-border/80 bg-card p-4 shadow-xs">
              <Avatar person={target} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold">{target.display_name ?? target.username}</div>
                <div className="truncate text-xs text-muted-foreground">@{target.username}</div>
              </div>
              <Button asChild variant="outline" size="sm" className="rounded-xl font-semibold">
                <Link to="/settings" onClick={() => setEditing(false)}>{label('Change photo', 'تغيير الصورة')}</Link>
              </Button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!user || saving) return;
                setSaving(true);
                if (email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim())) {
                  setSaving(false);
                  toast.error(label('Enter a valid email', 'أدخل بريدًا صحيحًا'));
                  return;
                }
                await supabase.from('profile_contacts').upsert({ user_id: user.id, phone: phone.trim() || null, email: email.trim() || null, updated_at: new Date().toISOString() });
                const { error } = await supabase.from('profiles').update({ display_name: name.trim() || null, bio: bio.trim() || null }).eq('id', user.id);
                setSaving(false);
                if (error) {
                  toast.error(error.message.startsWith('DISPLAY_COOLDOWN') ? label('You can change your display name once every 2 days.', 'يمكن تغيير الاسم الظاهر مرة كل يومين.') : label('Could not save profile', 'تعذر حفظ الملف'));
                  return;
                }
                await qc.invalidateQueries({ queryKey: ['profile'] });
                setEditing(false);
              }}
              className="space-y-4 rounded-3xl border border-border/80 bg-card p-5 shadow-xs"
            >
              <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {label('Name', 'الاسم')}
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base font-normal text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" />
              </label>
              <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {label('Bio', 'النبذة')}
                <textarea rows={4} maxLength={500} value={bio} onChange={(e) => setBio(e.target.value)} className="mt-1.5 w-full rounded-xl border border-border bg-background p-3.5 text-base font-normal text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" />
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  {label('Phone number', 'رقم الهاتف')}
                  <input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} placeholder="+965…" className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base font-normal text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" />
                </label>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  {label('Email', 'البريد الإلكتروني')}
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={160} className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base font-normal text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" />
                </label>
              </div>
              <p className="text-xs text-muted-foreground">{label('Shown on your profile. Leave empty to hide.', 'يظهر في ملفك الشخصي. اتركه فارغاً لإخفائه.')}</p>
              <Button type="submit" className="h-11 w-full rounded-xl font-bold" disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : label('Save changes', 'حفظ التغييرات')}
              </Button>
            </form>
            {user && <div className="mt-4"><AccountPrivacy userId={user.id} isPublic={target.is_public} /></div>}
            <Link to="/verify" className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-card p-4 text-sm font-semibold shadow-xs transition hover:border-primary/40">
              <span className="inline-flex items-center gap-2.5"><BadgeCheck className="h-5 w-5 text-primary" />{label('Request verification', 'طلب التوثيق')}</span>
              <ChevronRight className="h-4 w-4 text-muted-foreground rtl:rotate-180" />
            </Link>
          </SocialScreen>
        </div>
    </AppShell>
  );
}

function PublicContacts({ userId }: { userId: string }) {
  const q = useQuery({
    queryKey: ['profile', 'contacts', userId],
    queryFn: async () => {
      const { data } = await supabase.rpc('public_contacts', { _user: userId });
      return (data as { phone: string | null; email: string | null }[] | null)?.[0] ?? null;
    },
  });
  const c = q.data;
  if (!c || (!c.phone && !c.email)) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold" data-no-gesture>
      {c.phone && (
        <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-muted/50 px-3 py-1.5 text-primary transition hover:border-primary/40 break-all">
          <Phone className="h-3.5 w-3.5 shrink-0" />{c.phone}
        </a>
      )}
      {c.email && (
        <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-muted/50 px-3 py-1.5 text-primary transition hover:border-primary/40 break-all">
          <Mail className="h-3.5 w-3.5 shrink-0" />{c.email}
        </a>
      )}
    </div>
  );
}
