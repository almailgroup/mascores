"""Build private 365Scores identity links for AFC Champions League Two from matches already in the app.

Fixtures are paired by kickoff time, score and club-name similarity. A player is linked only when the
source lists him in the same match and club as one of our lineup rows with the same shirt number and a
similar name (or, without a shirt number, a near-identical name that is unique in that club's lineup).
Nothing is created or renamed. Inputs are downloaded separately (GAMES.json = list of source games,
DETAILS = folder of per-game JSON). Output: CSVs for match_sync_links and player_sync_links plus an audit JSON.
Usage: python3 scripts/afc_365_links.py GAMES.json DETAILS_DIR OUTDIR
"""
import collections, csv, difflib, json, os, re, subprocess, sys, unicodedata
from datetime import datetime, timezone

COMPETITION = "60edfa95-7e3f-4097-889a-a7b6ca7f74c6"


def psql(q):
    out = subprocess.run(["psql", "-At", "-c", q], capture_output=True, text=True, check=True).stdout.strip()
    return json.loads(out or "[]")


def norm(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z ]", " ", s.replace("-", " "))


def sim(a, b):
    a, b = norm(a), norm(b)
    ta, tb = set(a.split()) - {"al", "fc", "sc", "el"}, set(b.split()) - {"al", "fc", "sc", "el"}
    token = len(ta & tb) / max(1, min(len(ta), len(tb)))
    return max(difflib.SequenceMatcher(None, a.replace(" ", ""), b.replace(" ", "")).ratio(), token)


def main(games_path, details_dir, outdir):
    os.makedirs(outdir, exist_ok=True)
    games = json.load(open(games_path))
    db = psql(f"select coalesce(json_agg(x),'[]') from (select m.id, m.kickoff_at, m.home_team_id ht, m.away_team_id at, h.name h, a.name a, m.home_score hs, m.away_score aws from matches m join teams h on h.id=m.home_team_id join teams a on a.id=m.away_team_id where m.competition_id='{COMPETITION}') x")
    lu = psql(f"select coalesce(json_agg(x),'[]') from (select l.match_id m, l.team_id t, l.player_id p, coalesce(l.shirt_number, pl.shirt_number) s, pl.name n from match_lineups l join matches m on m.id=l.match_id join players pl on pl.id=l.player_id where m.competition_id='{COMPETITION}') x")
    have = psql("select coalesce(json_agg(json_build_object('e',external_id,'p',player_id)),'[]') from player_sync_links where provider='365scores'")
    linked_matches = {r['m'] for r in psql("select coalesce(json_agg(json_build_object('m',match_id)),'[]') from match_sync_links")}
    ts = lambda s: datetime.fromisoformat(s.replace(' ', 'T').replace('+00', '+00:00') if '+00:00' not in s else s).astimezone(timezone.utc)
    pairs, unpaired = [], []
    for m in db:
        cands = [g for g in games if abs((ts(g['startTime']) - ts(m['kickoff_at'])).total_seconds()) <= 3 * 3600
                 and int(g['homeCompetitor']['score']) == m['hs'] and int(g['awayCompetitor']['score']) == m['aws']]
        cands.sort(key=lambda g: -(sim(g['homeCompetitor']['name'], m['h']) + sim(g['awayCompetitor']['name'], m['a'])))
        if cands and sim(cands[0]['homeCompetitor']['name'], m['h']) + sim(cands[0]['awayCompetitor']['name'], m['a']) >= 0.9:
            pairs.append((m, cands[0]))
        else: unpaired.append(dict(match=m['id'], home=m['h'], away=m['a']))
    assert len({g['id'] for _, g in pairs}) == len(pairs), 'a source game was paired twice'
    team_ext = collections.defaultdict(set)
    for m, g in pairs:
        team_ext[m['ht']].add(g['homeCompetitor']['id']); team_ext[m['at']].add(g['awayCompetitor']['id'])
    conflicts = {t: sorted(v) for t, v in team_ext.items() if len(v) > 1}
    assert not conflicts, conflicts

    by_match = collections.defaultdict(list)
    for r in lu: by_match[(r['m'], r['t'])].append(r)
    votes = collections.defaultdict(collections.Counter)   # athlete -> player votes
    names = {}
    for m, g in pairs:
        path = os.path.join(details_dir, f"{g['id']}.json")
        if not os.path.exists(path): continue
        game = json.load(open(path)).get('game') or {}
        members = {x.get('id'): x for x in game.get('members', [])}
        for side, team in (('homeCompetitor', m['ht']), ('awayCompetitor', m['at'])):
            rows = by_match.get((m['id'], team), [])
            for lm in ((game.get(side) or {}).get('lineups') or {}).get('members', []):
                if lm.get('status') not in (1, 2): continue
                mem = members.get(lm['id'])
                if not mem or not mem.get('athleteId'): continue
                names[mem['athleteId']] = (mem['name'], team)
                shirt = mem.get('jerseyNumber')
                same = [r for r in rows if shirt is not None and r['s'] == shirt]
                hit = None
                if len(same) == 1 and sim(mem['name'], same[0]['n']) >= 0.45: hit = same[0]
                else:
                    close = sorted(rows, key=lambda r: -sim(mem['name'], r['n']))
                    if close and sim(mem['name'], close[0]['n']) >= 0.85 and (len(close) == 1 or sim(mem['name'], close[1]['n']) < 0.7): hit = close[0]
                if hit: votes[mem['athleteId']][hit['p']] += 1
    existing_ext = {h['e'] for h in have}; existing_player = {h['p'] for h in have}
    links, unresolved, used = [], [], {}
    # Kuwait SC identities confirmed by shirt number and squad (the source uses a nickname or a longer name).
    confirmed = {70474: '1d971412-f049-4966-854e-6c0da9ddaac9', 142940: '02c2dfe1-ae27-4cc8-b87a-d0518b804b5c', 202697: '08beb921-1786-4799-9111-259b8a073e43'}
    for athlete, pid in confirmed.items():
        if str(athlete) in existing_ext or pid in existing_player or athlete not in names: continue
        used[pid] = athlete; links.append(('365scores', str(athlete), pid, names[athlete][1]))
    for athlete, (name, team) in sorted(names.items()):
        if str(athlete) in existing_ext or athlete in confirmed: continue
        v = votes.get(athlete)
        if not v: unresolved.append(dict(athlete=athlete, name=name, team=team, why='no lineup row with the same shirt and name')); continue
        (pid, n), *rest = v.most_common(2)
        if rest and rest[0][1] * 2 >= n: unresolved.append(dict(athlete=athlete, name=name, team=team, why='conflicting matches')); continue
        if pid in existing_player or pid in used: unresolved.append(dict(athlete=athlete, name=name, team=team, why='player already linked')); continue
        used[pid] = athlete
        links.append(('365scores', str(athlete), pid, team))
    with open(os.path.join(outdir, 'player_links.csv'), 'w') as f:
        w = csv.writer(f); w.writerow(['provider', 'external_id', 'player_id', 'team_id']); w.writerows(links)
    with open(os.path.join(outdir, 'match_links.csv'), 'w') as f:
        w = csv.writer(f); w.writerow(['match_id', 'competition_id', 'provider', 'external_id', 'home_external_id', 'away_external_id', 'state'])
        for m, g in pairs:
            if m['id'] in linked_matches: continue
            # Already complete in the app: marked final so the live updater never rewrites these matches.
            w.writerow([m['id'], COMPETITION, '365scores', g['id'], g['homeCompetitor']['id'], g['awayCompetitor']['id'], json.dumps({"events": {}, "final": True, "imported_before_link": True})])
    json.dump(dict(source='365scores competition 568', method='scripts/afc_365_links.py', note='Private identity links only; never shown in the app.',
                   paired=len(pairs), unpaired=unpaired, player_links=len(links), unresolved=unresolved), open(os.path.join(outdir, 'audit.json'), 'w'), ensure_ascii=False, indent=1)
    print(len(pairs), 'fixtures paired;', len(unpaired), 'unpaired;', len(links), 'player links;', len(unresolved), 'unresolved')


if __name__ == '__main__':
    main(*sys.argv[1:4])
