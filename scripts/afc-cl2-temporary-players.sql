-- AFC Champions League Two: every player is temporary (no public profile) except Kuwait SC's
-- and anyone linked to or fielded by a national team. Re-run after each new round import.
update players p set is_temporary = true
where not p.is_temporary
  and coalesce(p.team_id, '00000000-0000-0000-0000-000000000000') <> '539cc6fb-d79a-449b-be23-1271355bd727'
  and exists (select 1 from match_lineups l join matches m on m.id = l.match_id join competitions c on c.id = m.competition_id
              where l.player_id = p.id and c.slug = 'afc-champions-league-two' and l.team_id <> '539cc6fb-d79a-449b-be23-1271355bd727')
  and not exists (select 1 from match_lineups l where l.player_id = p.id and l.team_id = '539cc6fb-d79a-449b-be23-1271355bd727')
  and not exists (select 1 from national_team_players n where n.player_id = p.id)
  and not exists (select 1 from match_lineups l join teams t on t.id = l.team_id where l.player_id = p.id and t.is_national)
  and not exists (select 1 from match_lineups l join matches m on m.id = l.match_id join competitions c on c.id = m.competition_id
                  where l.player_id = p.id and c.slug <> 'afc-champions-league-two');
