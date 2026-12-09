import { createFileRoute } from '@tanstack/react-router';
import { SocialProfileView } from '@/components/social-profile-view';

export const Route = createFileRoute('/u/$username')({
  validateSearch: (search: Record<string, unknown>): { recording?: string } => ({ recording: typeof search.recording === 'string' ? search.recording : undefined }),
  head: ({ params }) => ({meta:[{title:`@${params.username} — MaScores`},{name:'description',content:`Football profile and recordings from @${params.username} on MaScores.`},{property:'og:title',content:`@${params.username} — MaScores`},{property:'og:description',content:'Recordings, followers and football conversations.'},{property:'og:type',content:'profile'},{name:'twitter:card',content:'summary'}]}),
  component: ProfilePage,
});
function ProfilePage() {
  const { username } = Route.useParams();
  const { recording } = Route.useSearch();
  return <SocialProfileView username={username} recording={recording} />;
}
