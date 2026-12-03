# Event presentation
- Use match-event-order helpers for public event positions and share labels; retain stored minutes for admin editing, chronology and analytics.
- Notification triggers apply ordered labels only when creating new queue entries; never rewrite settled deliveries.
- Voice direct messages use participant-only RLS, sender-only text editing/unsending, per-user conversation deletions (`voice_dm_deletions`), recipient-only receipts and database-enforced blocks/suspensions so private conversations cannot bypass social safeguards.