"""Build per-match SQL for completed Zain Premier League fixtures from the mfsoccer season feed.

Reads the feed (downloaded separately) and the live database through read-only psql.
Writes one self-contained DO-block per match to the output folder; SQL is reviewed and
applied through the managed data tool. Alerts are muted while a match is written.
Usage: python3 scripts/mfsoccer_round_import.py FEED.json OUTDIR [--only-missing]
"""
import collections, difflib, json, os, re, subprocess, sys
sys.path.insert(0, os.path.dirname(__file__))
from mfsoccer_bench import displayed_bench
from datetime import datetime, timezone

SEASON = "2026/2027"
# Confirmed identities where the Arabic source name and the stored profile differ.
OVERRIDES = {
    ("الساحل", "حمزه زياد"): "Hamza Zeyad", ("الساحل", "عمر العنزي"): "Omar Al Enezi",
    ("السالمية", "يوسف العنيزان"): "Yousef Al Enezan", ("كاظمة", "ضاري المسري"): "Dhari Al Mesri",
}
FIXED_IDS = {("العربي", "ايوالا"): "a5d3c943-181e-44f3-9b29-07160862601b",
             ("كاظمة", "غابرييل اوروك"): "ca665533-5b4e-4024-94f6-6b178e3f0215"}
NEVER = {("الفحيحيل", "فهد سياف")}
REFS = {"يوسف شطب": "Yousef Shatab", "لويس جودينهو": "Luís Godinho", "عبد الله عرب": "Abdullah Arab", "احمد العلي": "Ahmad Al Ali",
        "يوسف نصار": "Yousef Nassar", "عمار اشكناني": "Ammar Ashkanani", "حسين جمال": "Hussain Jamal", "علي عباس": "Ali Abbas", "بيير أتشو": "Pierre Atcho"}
TR = {'لعب مفتوح': 'Open play', 'كرات ثابتة': 'Set pieces', 'اختراق فردي': 'Solo run', 'بناء من الخلف': 'Build-up from the back',
      'تسديدة من خارج المنطقة': 'Shot from outside the box', 'تمريرة بينية': 'Through ball', 'خطأ دفاعي / استخلاص ضغط': 'Defensive error / pressing turnover',
      'ركلة جزاء': 'Penalty', 'ركلة حرة غير مباشرة': 'Indirect free kick', 'ركلة حرة مباشرة': 'Direct free kick',
      'ركلة حرة مرتدة من الحائط': 'Free kick rebound off the wall', 'ركلة حرة مرتدة من الحارس': 'Free kick rebound off the goalkeeper',
      'ركنية': 'Corner', 'رمية تماس': 'Throw-in', 'عرضية من اللعب المفتوح': 'Cross from open play', 'متابعة كرة مرتدة': 'Rebound follow-up',
      'هجمة مرتدة': 'Counter-attack', 'الرأس': 'Header', 'القدم اليسرى': 'Left foot', 'القدم اليمنى': 'Right foot', 'غير ذلك': 'Other',
      'علامة الجزاء': 'Penalty spot', 'مسافة بعيدة (+30م)': 'Long range (30m+)'}
LAT = dict(zip('ابتجحدرزسصضطفقكلمنهوي', 'abtjhdrzssdtfqklmnhwy'))
LAT.update({'ث': 'th', 'خ': 'kh', 'ذ': 'dh', 'ش': 'sh', 'ظ': 'dh', 'غ': 'gh', 'ة': 'a', 'ع': '', 'ء': '', 'ئ': '', 'ؤ': ''})


def key(n):
    n = (n or '').replace('ـ', '').replace('أ', 'ا').replace('إ', 'ا').replace('ة', 'ه').replace('ى', 'ي')
    return " ".join(n.split())


def sim(ar, en):
    a = re.sub(r'[aeiouy ]', '', ''.join(LAT.get(c, c) for c in key(ar)).replace('ال', 'al'))
    b = re.sub(r'[aeiouy \-]', '', en.lower())
    return difflib.SequenceMatcher(None, a, b).ratio()


def club(s):
    s = re.sub(r'^(نادي |النادي )', '', s or '').strip()
    return 'العربي' if s == 'العربي' or s == 'عربي' else s.replace('الصليبيخات', 'الصليبخات')


def psql(q):
    out = subprocess.run(["psql", "-At", "-c", q], capture_output=True, text=True, check=True).stdout.strip()
    return json.loads(out or "[]")


def zone(z):
    if z in TR: return TR[z]
    a, _, b = z.partition(' - ')
    A = {'خارج منطقة الجزاء': 'Outside the box', 'داخل منطقة الجزاء': 'Inside the box', 'منطقة المرمى': 'Six-yard box'}.get(a, a)
    B = {'وسط': 'centre', 'يسار': 'left', 'يمين': 'right'}.get(b, b)
    return f"{A} — {B}" if b else A


def desc(g):
    parts = [TR.get(g.get('cat', '')), TR.get(g.get('det', '')), TR.get(g.get('bp', '')), zone(g['zone']) if g.get('zone') else None]
    return ' · '.join(p for p in parts if p) or None


def main(feed, outdir):
    d = json.load(open(feed)); os.makedirs(outdir, exist_ok=True)
    league = [m for m in d['matches'] if m['comp'] == 'الدوري']
    base = f"from matches m join competitions c on c.id=m.competition_id where c.name='Zain Premier League' and m.season='{SEASON}'"
    dbm = psql(f"select coalesce(json_agg(json_build_object('id',m.id,'r',m.round_number,'h',h.name_ar,'a',a.name_ar,'st',m.status,'n',(select count(*) from match_lineups l where l.match_id=m.id))),'[]') {base.replace('from matches m','from matches m join teams h on h.id=m.home_team_id join teams a on a.id=m.away_team_id')}")
    pl = psql(f"select coalesce(json_agg(json_build_object('id',p.id,'t',t.name_ar,'n',p.name,'dob',p.dob,'s',coalesce(tsp.shirt_number,p.shirt_number))),'[]') from players p join teams t on t.id=p.team_id left join team_season_players tsp on tsp.player_id=p.id and tsp.season='{SEASON}' and tsp.team_id=p.team_id where t.id in (select m.home_team_id {base})")
    lu = psql(f"select coalesce(json_agg(json_build_object('r',m.round_number,'t',t.name_ar,'p',l.player_id)),'[]') from match_lineups l join matches m on m.id=l.match_id join teams t on t.id=l.team_id join competitions c on c.id=m.competition_id where c.name='Zain Premier League' and m.season='{SEASON}'")
    shirt = {p['id']: p['s'] for p in pl}
    byclub = collections.defaultdict(list)
    for p in pl: byclub[club(p['t'])].append(p)
    dbr = collections.defaultdict(set)
    for x in lu: dbr[(club(x['t']), x['p'])].add(x['r'])
    mfr = collections.defaultdict(set)
    for x in d['lineups'] + d['subs']:
        if x.get('comp') != 'الدوري': continue
        c = x.get('club')
        for k in ('p', 'in', 'out'):
            if x.get(k): mfr[(c, key(x[k]))].add(x['r'])
    sqs = {(c, key(s['n'])): s for c, sq in d['squads'].items() for s in sq}
    unresolved = set()

    def resolve(c, nm):
        if not nm: return None
        k = key(nm)
        if (c, k) in {(a, key(b)) for a, b in NEVER}: unresolved.add((c, nm)); return None
        for (fc, fn), v in FIXED_IDS.items():
            if fc == c and key(fn) == k: return v
        s = sqs.get((c, k), {}); rs = mfr.get((c, k), set()); cands = []
        for p in byclub[c]:
            sc = 3 * sim(nm, p['n'])
            if s.get('b') and p['dob'] == s['b']: sc += 4
            if s.get('s') and str(p['s']) == str(s['s']): sc += 1.5
            dr = dbr.get((c, p['id']), set())
            if rs and dr: sc += 3 * len(rs & dr) / len(rs | dr)
            cands.append((sc, p['id'], p['n']))
        cands.sort(reverse=True)
        for (oc, on), en in OVERRIDES.items():
            if oc == c and key(on) == k: return next(x[1] for x in cands if x[2] == en)
        if cands and (cands[0][0] >= 2.3 or (cands[0][0] >= 0.9 and cands[0][0] - cands[1][0] >= 0.3)): return cands[0][1]
        unresolved.add((c, nm)); return None

    index = {(m['r'], club(m['h']), club(m['a'])): m for m in dbm}
    written = []
    for m in league:
        h, a, R = m['home'].strip(), m['away'].strip(), m['round']
        row = index.get((R, h, a))
        if m['status'] != 'ft' or not row: continue
        if '--only-missing' in sys.argv and row['st'] == 'ft' and row['n'] > 0: continue
        lineup, ev, forms = [], [], {}
        for c in (h, a):
            starters = [y['p'] for y in d['lineups'] if y['club'] == c and y['r'] == R and y['comp'] == 'الدوري']
            shape = next((x for x in d['shapes'] if x['r'] == R and x['comp'] == 'الدوري' and set(x['pos']) == set(starters)), None)
            codes = {}
            if shape:
                forms[c] = shape['f']; pos = sorted(shape['pos'].items(), key=lambda kv: -kv[1]['y'])
                codes[pos[0][0]] = 'GK'; i = 1
                for li, cnt in enumerate(map(int, shape['f'].split('-')), 1):
                    for j, (n, _) in enumerate(sorted(pos[i:i + cnt], key=lambda kv: kv[1]['x']), 1): codes[n] = f"L{li}-{j}"
                    i += cnt
            sq = {key(s['n']): s for s in d['squads'].get(c, [])}
            for n in starters: lineup.append(dict(home=c == h, p=resolve(c, n), st=True, pos=codes.get(n), s=sq.get(key(n), {}).get('s') or None))
            for b in displayed_bench(d, m, c, {}, datetime.now(timezone.utc)):
                lineup.append(dict(home=c == h, p=resolve(c, b['n']), s=b.get('s') or None))
        for g in d['goals']:
            if g['comp'] == 'الدوري' and g['r'] == R and g['sc'] in (h, a) and g['cd'] in (h, a):
                og = bool(g.get('og')) or g.get('bp') == 'هدف عكسي'
                ev.append(dict(t='own_goal' if og else ('penalty_goal' if g.get('det') == 'ركلة جزاء' else 'goal'), m=g['m'], x=g.get('x') or None,
                               home=g['sc'] == h, p=resolve(g['cd'] if og else g['sc'], g['p']), a=None if og else resolve(g['sc'], g.get('a')), ds=None if og else desc(g)))
        for k in d['cards']:
            if k['comp'] == 'الدوري' and k['r'] == R and k['club'] in (h, a):
                ev.append(dict(t={'إنذار': 'yellow', 'إنذار ثانٍ': 'second_yellow', 'طرد مباشر': 'red'}[k['type']], m=k['m'], x=k.get('x') or None, home=k['club'] == h, p=resolve(k['club'], k['p'])))
        for s in d['subs']:
            if s['comp'] == 'الدوري' and s['r'] == R and s['club'] in (h, a):
                ev.append(dict(t='substitution', m=s['m'], x=s.get('x') or None, home=s['club'] == h, p=resolve(s['club'], s['in']), so=resolve(s['club'], s['out'])))
        for p in d['pens']:
            if p['comp'] == 'الدوري' and p['r'] == R and p['by'] in (h, a) and p['vs'] in (h, a) and p['res'] != 'سجلت':
                ev.append(dict(t='penalty_miss', m=min(p['m'], 90), x=(p['m'] - 90) if p['m'] > 90 else None, home=p['by'] == h, p=resolve(p['by'], p['p']), ds='Penalty missed'))
        seen, lu2 = set(), []
        for l in lineup:
            if l['p'] and l['p'] not in seen: seen.add(l['p']); lu2.append(l)
        for e in ev:
            if e['t'] == 'substitution' and e['p'] and e['p'] not in seen:
                seen.add(e['p']); lu2.append(dict(home=e['home'], p=e['p'], s=shirt.get(e['p'])))
        for e in ev:
            if e['m'] > 90 and not e.get('x'): e['x'] = e['m'] - 90; e['m'] = 90
        ev = [e for e in ev if e['p']]
        clean = lambda xs: [{k: v for k, v in x.items() if v not in (None, False)} for x in xs]
        payload = dict(id=row['id'], hg=m['hg'], ag=m['ag'], ref=REFS.get((m.get('ref') or '').strip()), hf=forms.get(h), af=forms.get(a), lu=clean(lu2), ev=clean(ev))
        sql = TEMPLATE.replace('{J}', json.dumps(payload, separators=(',', ':'), ensure_ascii=False))
        path = os.path.join(outdir, f"r{R}_{row['id'][:8]}.sql"); open(path, 'w').write(sql); written.append((path, h, a, m['hg'], m['ag'], len(lu2), len(ev)))
    for w in written: print(*w)
    print('unresolved', sorted(unresolved))


TEMPLATE = """do $d$ declare j jsonb := $j${J}$j$; mid uuid; ht uuid; at uuid; muted boolean;
begin mid:=(j->>'id')::uuid; select home_team_id,away_team_id,alerts_muted into ht,at,muted from matches where id=mid;
update matches set alerts_muted=true where id=mid;
delete from match_events where match_id=mid; delete from match_lineups where match_id=mid;
insert into match_lineups(match_id,team_id,player_id,is_starting,position_code,shirt_number) select mid,case when coalesce((l->>'home')::bool,false) then ht else at end,(l->>'p')::uuid,coalesce((l->>'st')::bool,false),l->>'pos',(l->>'s')::int from jsonb_array_elements(j->'lu') l;
insert into match_events(match_id,minute,extra,team_id,player_id,assist_player_id,sub_out_player_id,type,description) select mid,(e->>'m')::int,(e->>'x')::int,case when coalesce((e->>'home')::bool,false) then ht else at end,(e->>'p')::uuid,(e->>'a')::uuid,(e->>'so')::uuid,e->>'t',e->>'ds' from jsonb_array_elements(j->'ev') e;
update matches set status='ft',home_score=(j->>'hg')::int,away_score=(j->>'ag')::int,referee=coalesce(j->>'ref',referee),home_formation=coalesce(j->>'hf',home_formation),away_formation=coalesce(j->>'af',away_formation),lineups_published=true,result_only=false,timer_running=false,period=null,live_minute=null,completed_at=coalesce(completed_at,kickoff_at+interval '115 minutes') where id=mid;
update matches set alerts_muted=muted where id=mid; end $d$;"""

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
