#!/usr/bin/env bash
# Fills lineups, events, ratings and statistics for finished LaLiga matches through the live engine itself
# (one forced pass per match, alerts stay muted). Needs the dev server on :8080 and LOVABLE_CRON_SECRET.
# Usage: bash scripts/laliga_history.sh [competition-slug]   (default laliga; also uefa-nations-league)
set -u
slug=${1:-laliga}
where="l.state->>'final' is distinct from 'true'"
ids=$(psql -At -c "select l.match_id from match_sync_links l join matches m on m.id=l.match_id join competitions c on c.id=l.competition_id where c.slug='$slug' and m.status='ft' and $where order by m.kickoff_at")
n=0; bad=0
for id in $ids; do
  out=$(curl -s -m 100 -X POST http://localhost:8080/api/public/saudi-super-cup-sync -H "Authorization: Bearer $LOVABLE_CRON_SECRET" \
    -H "Content-Type: application/json" -d "{\"competition\":\"saudi-super-cup\",\"force\":true,\"match\":\"$id\"}")
  n=$((n+1)); case "$out" in *'"errors":0'*) ;; *) bad=$((bad+1)); echo "$id $out";; esac
done
echo "done: $n matches, $bad with problems"
