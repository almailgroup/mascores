"""Propose private identity links between mfsoccer Arabic player names and existing squad players.

Reads the season feed (downloaded separately) and the live database through read-only psql.
Never creates players: a name that cannot be tied to exactly one existing squad player with
strong evidence (name similarity plus birth date, shirt number or shared league lineups) is
reported as unresolved. Output: JSON {links:[{external_id,player_id,team_id}], unresolved:[...]}.
The external id is "<team uuid>:<normalised name>" and must stay in step with
normalizeFeedName in src/lib/kuwait-live-sync.ts.
Usage: python3 scripts/mfsoccer_player_links.py FEED.json OUT.json
"""
import collections, difflib, json, re, subprocess, sys

SEASON = "2026/2027"
COMPS = ("zain-premier-league", "emir-cup", "crown-prince-cup")
OVERRIDES = {
    ("الساحل", "حمزه زياد"): "Hamza Zeyad", ("الساحل", "عمر العنزي"): "Omar Al Enezi",
    ("السالمية", "يوسف العنيزان"): "Yousef Al Enezan", ("كاظمة", "ضاري المسري"): "Dhari Al Mesri",
    # Owner-confirmed aliases (memory: bench identities).
    ("النصر", "حمود حزمي السهلي"): "Hamoud Al Jalal", ("الصليبخات", "خالد عيد"): "Khaled Al Rashidi",
    ("الشباب", "راشد فراج"): "Rashed Al Mutairi", ("الفحيحيل", "مشعل رومي"): "Meshal Al Fadhli",
    ("الفحيحيل", "فهد سياف"): "Fahad Al Subaie", ("الكويت", "فينيسيوس"): "Carlinhos Vinicius",
}
FIXED_IDS = {("العربي", "ايوالا"): "a5d3c943-181e-44f3-9b29-07160862601b",
             ("كاظمة", "غابرييل اوروك"): "ca665533-5b4e-4024-94f6-6b178e3f0215"}
LAT = dict(zip('ابتجحدرزسصضطفقكلمنهوي', 'abtjhdrzssdtfqklmnhwy'))
LAT.update({'ث': 'th', 'خ': 'kh', 'ذ': 'dh', 'ش': 'sh', 'ظ': 'dh', 'غ': 'gh', 'ة': 'a', 'ع': '', 'ء': '', 'ئ': '', 'ؤ': ''})


def key(n):
    """Mirror of normalizeFeedName (TypeScript)."""
    n = re.sub('[\u064b-\u0652\u0640]', '', n or '')
    for a, b in (('أ', 'ا'), ('إ', 'ا'), ('آ', 'ا'), ('ة', 'ه'), ('ى', 'ي')): n = n.replace(a, b)
    return re.sub(r'\s+', '', n)


def club(s):
    s = re.sub(r'^(نادي|النادي)\s+', '', re.sub('[\u064b-\u0652\u0640]', '', s or '').strip())
    s = re.sub(r'\s+إف سي$', '', s).replace('الصليبيخات', 'الصليبخات')
    return re.sub(r'\s+', ' ', s)


def sim(ar, en):
    a = re.sub(r'[aeiouy ]', '', ''.join(LAT.get(c, c) for c in key(ar)).replace('ال', 'al'))
    b = re.sub(r'[aeiouy \-]', '', en.lower())
    return difflib.SequenceMatcher(None, a, b).ratio()


def psql(q):
    out = subprocess.run(["psql", "-At", "-c", q], capture_output=True, text=True, check=True).stdout.strip()
    return json.loads(out or "[]")


def main(feed, out):
    d = json.load(open(feed))
    slugs = ",".join(f"'{s}'" for s in COMPS)
    teams = psql(f"select coalesce(json_agg(distinct jsonb_build_object('id',t.id,'ar',t.name_ar)),'[]') from matches m join competitions c on c.id=m.competition_id join teams t on t.id in (m.home_team_id,m.away_team_id) where c.slug in ({slugs}) and m.season in ('2025/2026','{SEASON}') and t.name_ar is not null")
    team_by_club = {club(t['ar']): t['id'] for t in teams}
    ids = ",".join(f"'{t}'" for t in team_by_club.values())
    pl = psql(f"select coalesce(json_agg(x),'[]') from (select distinct on (p.id, tm) p.id, tm as t, p.team_id cur, p.name n, p.dob, coalesce(tsp.shirt_number,p.shirt_number) s from players p left join team_season_players tsp on tsp.player_id=p.id and tsp.season='{SEASON}' cross join lateral unnest(array[p.team_id, tsp.team_id]) tm where tm in ({ids}) and not p.is_temporary) x")
    lu = psql(f"select coalesce(json_agg(json_build_object('r',m.round_number,'t',l.team_id,'p',l.player_id)),'[]') from match_lineups l join matches m on m.id=l.match_id join competitions c on c.id=m.competition_id where c.slug='zain-premier-league' and m.season='{SEASON}'")
    byteam = collections.defaultdict(list)
    for p in pl: byteam[p['t']].append(p)
    dbr = collections.defaultdict(set)
    for x in lu: dbr[(x['t'], x['p'])].add(x['r'])
    mfr = collections.defaultdict(set)
    names = collections.defaultdict(dict)
    def seen(c, n):
        if c and n and n.strip(): names[c].setdefault(key(n), n)
    for x in d['lineups'] + d['subs']:
        for k in ('p', 'in', 'out'):
            if x.get(k):
                seen(x.get('club'), x[k])
                if x.get('comp') == 'الدوري': mfr[(x.get('club'), key(x[k]))].add(x['r'])
    for g in d['goals']:
        og = bool(g.get('og')) or g.get('bp') == 'هدف عكسي'
        if og: seen(g['cd'], g.get('og') or g['p'])
        else: seen(g['sc'], g['p']); seen(g['sc'], g.get('a'))
    for x in d['cards']: seen(x['club'], x['p'])
    for x in d['pens']: seen(x['by'], x['p'])
    for x in d['shapes']:
        for n in x.get('b') or []: seen(x['club'], n)
    sqs = {}
    for c, sq in d['squads'].items():
        for s in sq: seen(c, s['n']); sqs[(c, key(s['n']))] = s

    current = {p['id']: p['cur'] for p in pl}

    def candidates(c, tid, k, nm, skip):
        s = sqs.get((c, k), {}); rs = mfr.get((c, k), set()); cands = []
        for p in byteam[tid]:
            if p['id'] in skip: continue
            sc = 3 * sim(nm, p['n'])
            if s.get('b') and p['dob'] == s['b']: sc += 4
            if s.get('s') and str(p['s']) == str(s['s']): sc += 1.5
            dr = dbr.get((tid, p['id']), set())
            if rs and dr: sc += 3 * len(rs & dr) / len(rs | dr)
            cands.append((sc, p['id'], p['n'], sim(nm, p['n'])))
        return sorted(cands, reverse=True)

    def confirmed(c, k, cands):
        for (fc, fn), v in FIXED_IDS.items():
            if fc == c and key(fn) == k: return v
        en = next((v for (oc, on), v in OVERRIDES.items() if oc == c and key(on) == k), None)
        return next((x[1] for x in cands if x[2].strip() == en), None) if en else None

    # Pass 1 keeps confirmed and overwhelming matches (birth date with shirt or shared lineups).
    # Pass 2 resolves the rest among the players pass 1 left free: a similar name plus independent
    # evidence, or a birth-date match that is clear of the runner-up.
    links, unresolved, done = [], [], {}
    for final in (False, True):
        for c in sorted(names):
            tid = team_by_club.get(club(c))
            if not tid:
                if final: unresolved += [dict(club=c, name=n, why='club not in the three competitions') for n in names[c].values()]
                continue
            taken = {l['player_id'] for l in links if l['team_id'] == tid} if final else set()
            for k, nm in sorted(names[c].items()):
                ext = f"{tid}:{k}"
                if ext in done: continue
                cands = candidates(c, tid, k, nm, taken)
                pid = confirmed(c, k, candidates(c, tid, k, nm, set()))
                top = cands[0] if cands else None
                gap = top[0] - (cands[1][0] if len(cands) > 1 else 0) if top else 0
                if not pid and top:
                    if top[0] >= 7 and gap >= 3: pid = top[1]
                    elif final and ((top[3] >= 0.5 and top[0] >= 3.0 and gap >= 0.5) or (top[0] >= 4.5 and gap >= 1.5)): pid = top[1]
                if not pid:
                    if final: unresolved.append(dict(club=c, name=nm, best=[(round(x[0], 2), x[2]) for x in cands[:2]]))
                    continue
                done[ext] = pid
                hit = next((x for x in candidates(c, tid, k, nm, set()) if x[1] == pid), None)
                links.append(dict(external_id=ext, player_id=pid, team_id=tid, name=nm, en=hit[2] if hit else None, score=round(hit[0], 2) if hit else None, sim=round(hit[3], 2) if hit else None))
    # One source name per player: prefer the club he belongs to now, then the closer name.
    best = {}
    mine = lambda x: current.get(x['player_id']) == x['team_id']
    for l in links:
        cur = best.get(l['player_id'])
        if not cur or (mine(l), l['sim'] or 0) > (mine(cur), cur['sim'] or 0): best[l['player_id']] = l
    for l in links:
        if best[l['player_id']] is not l: unresolved.append(dict(club=l['team_id'], name=l['name'], why=f"same player as {best[l['player_id']]['name']}"))
    links = list(best.values())
    json.dump(dict(links=links, unresolved=unresolved), open(out, 'w'), ensure_ascii=False, indent=1)
    print(len(links), 'links;', len(unresolved), 'unresolved')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
