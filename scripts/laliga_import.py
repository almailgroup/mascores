"""LaLiga 2026/27 from 365Scores (competition 11, season 99): competition, 20 clubs with crests and home
grounds, squads with photos and coaches, all 380 fixtures, table rows and the private links the live
engine (src/lib/saudi-super-cup-sync*) follows.

Everything is keyed by deterministic ids and written with "ignore duplicates", so a re-run only adds
what is missing and never overwrites an admin's edit or anything the live engine wrote. A source player
whose birth date and name match an existing player at another club is linked to that player, not added twice.
Finished matches go in muted with their final score; lineups, events, ratings and statistics are then
filled by the engine itself (scripts/laliga_history.sh). Photos: original kept privately, the app shows a
face crop (owner's portrait rule).

Usage: python3 scripts/laliga_import.py            # preview only
       python3 scripts/laliga_import.py --apply
Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (sandbox only) and Pillow.
"""
import io, json, os, re, sys, uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import saudi_super_cup_squads as base  # shared helpers: http, rest, clean_name, same_person, country_codes

APPLY = "--apply" in sys.argv
ROOT = os.path.dirname(os.path.abspath(__file__))
AUDIT = os.path.join(ROOT, "laliga-import.json")
SOURCE_COMPETITION, SOURCE_SEASON, SEASON = 11, 99, "2026/2027"
WEB = "https://webws.365scores.com"
API = WEB + "/web"
IMG = "https://imagecache.365scores.com/image/upload/f_png,w_800,h_800,c_limit/v1/{kind}/{id}"
UA = {"User-Agent": "Mozilla/5.0"}
NS = lambda kind, i: str(uuid.uuid5(uuid.NAMESPACE_URL, f"365scores/{kind}/{i}"))
COMPETITION = NS("competition", SOURCE_COMPETITION)
LABELS = [(1, "Champions League", "#F5CB25"), (2, "Champions League", "#F5CB25"), (3, "Champions League", "#F5CB25"),
          (4, "Champions League", "#F5CB25"), (5, "Europa League", "#23EBE4"), (6, "Conference League qualifiers", "#F022E2"),
          (18, "Relegation", "#d53007"), (19, "Relegation", "#d53007"), (20, "Relegation", "#d53007")]


def get(url):
    return json.loads(base.http("GET", url, headers=UA))


def season_games():
    games = {}
    for kind, step in (("results", "previousPage"), ("fixtures", "nextPage")):
        url = f"{API}/games/{kind}/?appTypeId=5&langId=1&timezoneName=UTC&competitions={SOURCE_COMPETITION}&showOdds=false"
        for _ in range(60):
            data = get(url)
            for g in data.get("games", []):
                games[g["id"]] = g
            nxt = (data.get("paging") or {}).get(step)
            if not nxt or all(g.get("seasonNum") != SOURCE_SEASON for g in data.get("games", [])):
                break
            url = WEB + nxt
    return sorted((g for g in games.values() if g.get("seasonNum") == SOURCE_SEASON and g.get("competitionId") == SOURCE_COMPETITION),
                  key=lambda g: (g["startTime"], g["id"]))


def store(bucket, path, data, content_type):
    base.http("POST", f"{base.URL}/storage/v1/object/{bucket}/{path}", data,
              dict(base.H, **{"Content-Type": content_type, "x-upsert": "true", "cache-control": "max-age=31536000"}), raw=True)
    signed = json.loads(base.http("POST", f"{base.URL}/storage/v1/object/sign/{bucket}/{path}",
                                  {"expiresIn": 60 * 60 * 24 * 365 * 5}, base.H))["signedURL"]
    return f"{base.PUBLIC_HOST}/storage/v1{signed}"


def image(kind, i):
    try:
        return base.http("GET", IMG.format(kind=kind, id=i), headers=UA)
    except RuntimeError:
        return None


def crest(bucket, kind, i):
    png = image(kind, i)
    return store(bucket, f"365scores/{kind.lower()}-{i}.png", png, "image/png") if png else None


def portrait(athlete_id):
    """Original kept privately; the app gets the face crop: full head, neck and a little shoulder on white."""
    from PIL import Image
    png = image("Athletes", athlete_id)
    if not png:
        return None
    img = Image.open(io.BytesIO(png)).convert("RGBA")
    white = Image.new("RGB", img.size, "white")
    white.paste(img, mask=img.split()[3])
    buf = io.BytesIO(); white.save(buf, "WEBP", quality=90, method=4)
    store("player-photos", f"365scores/{athlete_id}.webp", buf.getvalue(), "image/webp")
    side = int(white.width * 0.82); left = (white.width - side) // 2
    cut = white.crop((left, 0, left + side, side)).resize((320, 320), Image.LANCZOS)
    buf = io.BytesIO(); cut.save(buf, "WEBP", quality=88, method=5)
    return store("player-photos", f"365scores/crops/laliga-{athlete_id}.webp", buf.getvalue(), "image/webp")


def all_rows(table, select):
    rows, page = [], 0
    while True:
        chunk = json.loads(base.rest("GET", f"{table}?select={select}&order=id&limit=1000&offset={page}", prefer="count=none"))
        rows += chunk; page += len(chunk)
        if len(chunk) < 1000:
            return rows


def insert(table, rows, conflict="id"):
    for i in range(0, len(rows), 100):
        base.rest("POST", f"{table}?on_conflict={conflict}", rows[i:i + 100], prefer="resolution=ignore-duplicates,return=minimal")


def main():
    games = season_games()
    club_ids = sorted({g[s]["id"] for g in games for s in ("homeCompetitor", "awayCompetitor")})
    assert len(games) == 380 and len(club_ids) == 20, (len(games), len(club_ids))
    ids = ",".join(map(str, club_ids))
    en, ar = get(f"{API}/squads/?appTypeId=5&langId=1&competitors={ids}"), get(f"{API}/squads/?appTypeId=5&langId=27&competitors={ids}")
    club = {c["id"]: c for c in en["competitors"]}
    club_ar = {c["id"]: c["name"] for c in ar["competitors"]}
    ar_athlete = {a["id"]: a for s in ar["squads"] for a in s["athletes"]}
    nat_name = {c["id"]: c["name"] for c in en["countries"]}
    codes = base.country_codes()
    team_id = {c: NS("competitor", c) for c in club_ids}

    def person(a):
        x = ar_athlete.get(a["id"], {})
        country = nat_name.get(a.get("nationalityId"))
        country = {**base.COUNTRY_ALIASES, "DR Congo": "Congo - Kinshasa", "USA": "United States"}.get(country, country)
        name_ar = (x.get("name") or "").strip() or None
        short_ar = (x.get("shortName") or "").strip() or None
        if name_ar and not re.search(r"[\u0600-\u06FF]", name_ar):
            name_ar = short_ar = None
        return dict(name=base.clean_name(a["name"]), short_name=base.clean_name(a.get("shortName")), name_ar=name_ar, short_name_ar=short_ar,
                    dob=(a.get("birthdate") or "")[:10] or None, nationality=country, nationality_code=codes.get(country))

    existing = all_rows("players", "id,team_id,name,dob")
    by_dob = {}
    for p in existing:
        by_dob.setdefault(p["dob"], []).append(p)
    players, links, coaches, moved, held, audit = [], [], [], [], [], []
    for squad in en["squads"]:
        tid = team_id[squad["competitorId"]]
        for a in squad["athletes"]:
            row = person(a)
            pos = base.POSITIONS.get((a.get("position") or {}).get("name"))
            if not pos:
                if (a.get("formationPosition") or {}).get("name") == "Coach":
                    coaches.append((a["id"], dict(id=NS("coach", a["id"]), team_id=tid, name=row["name"], dob=row["dob"],
                                                  nationality=row["nationality"], nationality_code=row["nationality_code"])))
                continue
            same = [p for p in by_dob.get(row["dob"], []) if row["dob"] and base.same_person(p["name"], row["name"])]
            item = {"athlete_id": a["id"], "team_id": tid, "name": row["name"]}
            if len(same) == 1:  # already in the app: keep his profile, only link him (and give him this club when he has none)
                pid = same[0]["id"]
                item.update(action="linked_existing", player_id=pid, existing_name=same[0]["name"], existing_team=same[0]["team_id"])
                if same[0]["team_id"] is None:
                    moved.append((pid, tid, a["id"]))
            elif same:
                item.update(action="held", conflicts=[p["id"] for p in same]); held.append(item); audit.append(item); continue
            else:
                pid = NS("athlete", a["id"])
                item.update(action="insert", player_id=pid)
                players.append((a["id"], dict(row, id=pid, team_id=tid, position=pos, is_temporary=False, height_cm=a.get("height") or None,
                                              shirt_number=a.get("jerseyNum") if (a.get("jerseyNum") or 0) > 0 else None)))
            links.append(dict(provider="365scores", external_id=str(a["id"]), player_id=pid, team_id=tid))
            audit.append(item)

    print(f"games {len(games)} (finished {sum(g['statusGroup'] == 4 for g in games)}), clubs {len(club_ids)}, new players {len(players)}, "
          f"linked existing {sum(i['action'] == 'linked_existing' for i in audit)}, held {len(held)}, coaches {len(coaches)}")
    for i in audit:
        if i["action"] != "insert":
            print("  ", i)
    print("countries without a code:", sorted({r["nationality"] for _, r in players if not r["nationality_code"]}))
    if not APPLY:
        return

    # Home grounds come from one home game per club.
    venue = {}
    for c in club_ids:
        home = [g for g in games if g["homeCompetitor"]["id"] == c]
        game = get(f"{API}/game/?appTypeId=5&langId=1&gameId={home[0]['id']}").get("game") or {}
        venue[c] = ((game.get("venue") or {}).get("name") or "").strip() or None
    with ThreadPoolExecutor(8) as pool:
        logos = dict(zip(club_ids, pool.map(lambda c: crest("team-logos", "Competitors", c), club_ids)))
        photos = dict(zip([a for a, _ in players], pool.map(portrait, [a for a, _ in players])))
        coach_photos = dict(zip([a for a, _ in coaches], pool.map(portrait, [a for a, _ in coaches])))
    print("crests", sum(map(bool, logos.values())), "player photos", sum(map(bool, photos.values())), "of", len(players))

    insert("competitions", [dict(id=COMPETITION, slug="laliga", name="LaLiga", name_ar="الدوري الإسباني", country="Spain", country_code="ES",
                                 category="Professional", format="league", season=SEASON, seasons=[SEASON], scope="national", standings_mode="table",
                                 starts_on=games[0]["startTime"][:10], ends_on=games[-1]["startTime"][:10],
                                 logo_url=crest("competition-logos", "Competitions", SOURCE_COMPETITION),
                                 description="Spain's top football division: 20 clubs play 38 rounds for the title, European places and survival.")])
    coach_by_team = {r["team_id"]: r["name"] for _, r in coaches}
    insert("teams", [dict(id=team_id[c], name=club[c]["name"], short_name=club[c].get("symbolicName"), name_ar=club_ar.get(c), country="Spain",
                          country_code="ES", logo_url=logos[c], venue_name=venue[c], coach_name=coach_by_team.get(team_id[c])) for c in club_ids])
    insert("competition_teams", [dict(id=NS("laliga-team", c), competition_id=COMPETITION, team_id=team_id[c], season=SEASON) for c in club_ids])
    insert("standings_rows", [dict(id=NS("laliga-row", c), competition_id=COMPETITION, team_id=team_id[c], season=SEASON) for c in club_ids])
    insert("standings_position_labels", [dict(id=NS("laliga-label", p), competition_id=COMPETITION, season=SEASON, position=p, label=l, color=col)
                                         for p, l, col in LABELS])
    insert("players", [dict(r, photo_url=photos.get(a)) for a, r in players])
    insert("coaches", [dict(r, photo_url=coach_photos.get(a)) for a, r in coaches])
    for pid, tid, athlete in moved:
        base.rest("PATCH", f"players?id=eq.{pid}&team_id=is.null", {"team_id": tid})
        photo = portrait(athlete)
        if photo:
            base.rest("PATCH", f"players?id=eq.{pid}&photo_url=is.null", {"photo_url": photo})
    insert("player_sync_links", links, "provider,external_id")

    matches, match_links = [], []
    for g in games:
        done = g["statusGroup"] == 4
        kickoff = datetime.fromisoformat(g["startTime"])
        mid = NS("game", g["id"])
        matches.append(dict(id=mid, competition_id=COMPETITION, season=SEASON, round=f"Round {g['roundNum']}", round_number=g["roundNum"],
                            home_team_id=team_id[g["homeCompetitor"]["id"]], away_team_id=team_id[g["awayCompetitor"]["id"]],
                            kickoff_at=kickoff.isoformat(), venue=venue[g["homeCompetitor"]["id"]], lineup_mode="formation",
                            status="ft" if done else "scheduled", alerts_muted=done,  # history never sends alerts
                            home_score=int(g["homeCompetitor"]["score"]) if done else None, away_score=int(g["awayCompetitor"]["score"]) if done else None,
                            completed_at=(kickoff + timedelta(minutes=115)).isoformat() if done else None))
        match_links.append(dict(match_id=mid, competition_id=COMPETITION, provider="365scores", external_id=str(g["id"]),
                                home_external_id=str(g["homeCompetitor"]["id"]), away_external_id=str(g["awayCompetitor"]["id"])))
    insert("matches", matches)
    insert("match_sync_links", match_links, "match_id")
    for i in audit:
        i["photo"] = bool(photos.get(i["athlete_id"])) if i["action"] == "insert" else None
    json.dump({"source": "365scores.com competition 11, season 2026/2027", "method": "scripts/laliga_import.py",
               "note": "Private identity links only; never shown in the app.", "competition_id": COMPETITION,
               "clubs": {str(c): team_id[c] for c in club_ids}, "matches": len(matches), "players": audit,
               "coaches": [dict(athlete_id=a, coach_id=r["id"], name=r["name"]) for a, r in coaches]}, open(AUDIT, "w"), ensure_ascii=False, indent=1)
    print("done")


if __name__ == "__main__":
    main()
