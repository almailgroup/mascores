<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Reporter ID photos stay private/user-scoped with short-lived owner-authorized links; never public URLs.
- iOS saves through the scene-registered add-only PhotoLibrary bridge; web uses sharing plus explicit download, never silent camera-roll downloads.
- Record and escalate bans with database triggers and per-user transaction locks, retaining history after restrictions are lifted; every write path must follow the same strike rules.
- AppShell owns gestures: resolve targets at touch start; club/competition pulls begin below sticky identity/tabs; other pages pull whole; bottom tabs stay fixed.
- Keep account/settings public via the Home profile icon; explicit sign-in CTAs preserve signed-out access to local preferences.
- Resolve portraits centrally with original fallbacks; one decoded batch reveals lineup players/coaches and club/national squads together.
- Reporter uploads use user-ID folders and active-reporter policies; admin access stays separate.
- Setup is device-local/hydration-safe; merge guest favourites idempotently on sign-in; no welcome repeats. Suggestions use current-season league joins; search spans all teams.
- Use one text-free loading overlay for both languages; keep pages mounted to preserve state.
- Touch fields are at least 16px; document touch-action: manipulation blocks focus/double-tap zoom but preserves pinch zoom.
- Round teams use terminal completion times and public read-only position ratings; available within one hour, without polling.
- Round-team formation maximizes position-average rating surplus, raw sum tie-break; show published history plus earliest started unreleased round.
- Keep season winners in owner-writable title history separate from cumulative title counts so editing a year never changes trophy totals.
- Alerts save instantly without replacing other preferences; club overrides remain separate from favourites. One stored-row sender records deliveries and per-alert sounds; club follows inherit into matches with per-match mute. One per-minute deduped server job sends reminders, never phone-local scheduling.
- Policies enforce submission ownership/state; deleting submissions removes reviews, never published articles.
- Use fixture row identifiers for club match scroll targets so Today and initial focus resolve the same next fixture in a descending list.
- Device-local language is authoritative on navigation; settings language changes sync immediately without reloading a stale profile language.
- President portraits use existing staff matched by chairman name/role; never invent identities.
- Club follower totals use a public aggregate-only function over private favourites; admin overrides affect display only, never real membership.
- Favourites/club alerts use ordered optimistic writes; ignore stale hydration; exclude buttons from gestures to prevent tap locks.
- Resolve retired country codes centrally and serve flag artwork from the local flag-icons package, so flags never use invalid external URLs.
- Content deletes archive per transaction to deleted_records; only owners restore via restore_deleted_batch.
- Voice uses LiveKit Cloud: server-signed joined-participant tokens, host/speaker-only publishing; presence carries roster/hands/moderation and clears same-topic leftovers. Host activity resets inactivity; safe discovery RPCs and owner-writable badges protect profiles.

- Social identity uses safe RPCs; recipient-only follow approval and shared database predicates secure private recordings. Triggered activity uses the stored-row sender and preferences; playback uses short-lived authorized links.
- Social dialogs portal for phone fit; reports use RLS and safe identity RPCs. Recording replies use one-level threads, likes use unique user/comment pairs, and reports keep database-stamped text snapshots for moderation after deletion.
- Verification review/replies use owner-authorized RPCs; owner badges derive from protected owner identity, never editable badge rows.
- Settings previews play one browser-compatible copy of bundled iOS audio at a time; refresh copies when CAF files change so phone sounds match.

- Stars/bells share sign-in-return and permission helpers; competition overrides inherit into match alerts. iOS bells light only after permission; denied permission runs mute_all_alerts (Apple prompts once).
- Blocks live in user_blocks via RPCs; triggers refuse follows, requests and recording interactions between blocked pairs (App Store rule).
- src/components has its own AGENTS.md; read it before changing files there.
- Home country discovery uses the shared upcoming-country grouping helper so past fixtures are excluded and friendly competitions are grouped consistently under World.

- Home match-calendar helpers centralize local-day keys and upcoming start boundaries so calendar markers and date filters agree across timezones.
- Competition round ordering uses the shared comparison helper so missing or rescheduled kickoffs never move numbered rounds out of sequence.
- Club match lists use one chronological sort key; undated fixtures get list-only anchors from adjacent same-season rounds, never invented kickoff dates.
- Announced date-only fixtures store kickoff_date with NULL kickoff_at; shared formatting displays 12 PM and round-derived dates are labelled estimated, but neither becomes a stored kickoff instant or reminder.
- Shared card renderers finalize through one canvas export footer for consistent branding.
- Edge functions must not import from src/; deploys bundle only supabase/functions, so a shared import silently keeps the old sender live.
- Historical imports retain source attribution and label calculated ratings as estimates; validate with scripts/verify-rounds-1-6.sql; bench additions follow scripts/mfsoccer_bench.py with confirmed entries recorded in scripts/mfsoccer-bench-import.json — never infer conflicting identities.
- AFC historical imports retain source athlete IDs in their audit, verify name aliases before reuse, reconcile participant links consistently, and hold conflicting substitution sets back; this prevents shirt-number guesses from becoming false identities or duplicate events.
- Sofascore statistics imports reconcile completed fixtures by round, team pair and score, update only explicit valid match statistics, and retain a source audit; impossible values and incomplete shot totals are omitted rather than inferred.
- Possible lineups use sourced snapshots when imported, else completed published same-season competition history; never insert predictions as confirmed participants.
- Missing-player records use the match admin permission boundary and remain distinct from participating lineup rows.
- Match clock formatting uses a shared connection timezone store with device fallback; local clock-format choices take precedence over stale profile hydration.
- Refresh connection timezone on focus, visibility return and reconnection; ignore stale responses and clear old overrides when location metadata is unavailable.
- Social-link AI proposes only existing squad IDs and exact supplied URLs; merge without replacing other networks.
- AFC Champions League Two syncs through an admin-triggered preview/confirm server function using the free API-Football plan's yesterday–tomorrow window; it links events only to existing squad players and never creates or edits player profiles.
- Saudi Super Cup sync uses managed per-minute cron and private service-only fixture/player links; only verified squad identities are written, manual lineups win, and a first final-state import stays silent.
- Youth historical imports use explicit senior-club identity maps plus age groups, audited source snapshots and idempotent season/round matching; unknown kickoff times stay date-only and updates mute then restore alerts.
- Cup imports reuse existing clubs and retain the interrupted season; unresolved teams belong in knockout placeholders, never dummy club profiles, and stage-wide date windows stay in notes until individual fixture dates are confirmed.

- Shared match-result helpers decide shootout winners and standings eligibility across competition, match and club pages, keeping hidden cup tables and results consistent.
- Shared group-stage helpers suppress inherited standings groups for knockout rounds; national squad links remain separate from players' actual club membership.
- Push device handover uses an authenticated token-only RPC deriving ownership from auth.uid(); disconnect before sign-out and remove registrations on profile/account deletion so shared/reinstalled phones never retain deleted-account ownership.
- Admin lineup selections update their query cache immediately, reconcile returned rows, and fetch only missing squad players; prevent conflicting pending selections so fast taps cannot create duplicate rows.
- iOS hides the web-only keyboard form-assistant bar via `FormAssistantBarHider` in ios/App/App/SceneDelegate.swift (native shell only); new iOS source files must be registered in project.pbxproj.

- Android shell lives in android/ (Capacitor 8, appId com.almailgroup.mascores, target SDK 36); `cap sync` needs MAS_APP_URL set; release builds sign with android/keystore.properties (key outside VCS — never commit) and every Play upload must reuse it.
- Links-page motion stays CSS-driven via CSS variables, scoped to `.links-page`, and respects reduced-motion preferences.
- Android safe areas: Capacitor SystemBars `insetsHandling: "css"` plus `EdgeToEdge.enable` in MainActivity, called only after `setTheme(AppTheme_NoActionBar)` (else the splash theme leaves a white bar); site CSS reads `--sa-*` vars preferring injected `--safe-area-inset-*` over `env()`.
- Native saving shares an add-only PhotoLibrary contract; Android uses MediaStore without gallery reads.
- Club totals and fixtures share season normalization; grant uniqueness treats null targets equally and reconciliation compares scope/club tuples.
- Group tables count only same-group, non-knockout games (SQL, live, form).
- Test matches (`is_test`) are main-admin-only; clock phases use `periodBounds(half_minutes)`.
- Child-row triggers return early when their match is gone, so cascade deletes are never blocked.


- Admin note forwarding writes one private snapshot to admin_messages, not Voice; recipient-only RLS and linked private photos keep the admin inbox separate from social messages.
- Ticketing access is decided in the database: roles in `ticketing_staff`, their permissions in `ticketing_role_permissions`, checked by `has_ticketing_permission`; only the main admin edits either, and `ticketing_audit_log` is written by triggers alone, so the UI can never grant itself access or rewrite history.
- Saudi Super Cup sync holds a lineup back only for unknown starters; unknown bench players are skipped and listed in link state. Source ratings are written only where the sync's last-written value still matches (state.ratings), so admin edits win; after the final import only lineup and ratings refresh for 3 hours, never score, clock or events.
- Kuwait live sync (`kuwait-live-sync*`) reads one season document behind a change stamp, links fixtures by competition, clubs and date, and resolves players only through private `player_sync_links` built by scripts/mfsoccer_player_links.py; an unknown lineup name becomes a linked temporary player, and a renumbered fixture frees its number from the old link; corrections update or remove only events it wrote and nobody edited, so admin edits win and goals never duplicate.
- The 365Scores engine (`saudi-super-cup-sync*`) also follows AFC Champions League Two (source competition 568): new fixtures link themselves from the clubs' earlier links (scripts/afc_365_links.py seeded them; finished history links stay disabled), and only there, only for an unpublished lineup and only for non-Kuwaiti clubs, an unknown lineup member becomes a temporary player after trying to match an existing squad player; Zain Premier League, Emir Cup and Crown Prince Cup statistics reuse its statistics mapping by club number and per-competition source number; clubs the source lacks get none.
- Per-admin match blocks live in `admin_match_blocks`, enforced by restrictive write policies on matches and their child rows; the admin screens only hide what the database already refuses.
