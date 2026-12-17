# Event presentation
- Use match-event-order helpers for public event positions and share labels; retain stored minutes for admin editing, chronology and analytics.
- Notification triggers apply ordered labels only when creating new queue entries; never rewrite settled deliveries.
- Voice direct messages use participant-only RLS, sender-only text editing/unsending, per-user conversation deletions (`voice_dm_deletions`), recipient-only receipts and database-enforced blocks/suspensions so private conversations cannot bypass social safeguards.
- Possible-lineup status travels with share data into the canvas export so projected lineups are never labelled as confirmed.
- Possible lineups always draw the pitch: fillPossibleSlots gives starters copied from list-only matches a slot on their position's line.
- Rabta posting access is `rabta` grants, one row per club (no club = every club); the Manage panel's single-club save would collapse them, so edit them from the Rabta Access tab.
- Granting or removing Manage access calls `syncAdminEntry`, so helpers enter /admin with their own account password; Manage never edits `rabta` grants.
- `chronologicalCompetitionBlocks` orders dated fixtures by time and files undated (postponed) ones into their round's first block, so a postponed entry and its rescheduled match can both show.
- Last-active times live in `user_activity`, written only by `touch_last_active` (throttled heartbeat in the root route, so every page counts); the main-admin `admin_last_active` reads the newest of that, session renewal and last sign-in, so people who stay signed in are not shown as stale. Never expose them on profiles.
