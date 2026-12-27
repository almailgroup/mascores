"""UEFA Nations League 2026/27 from 365Scores (competition 7016, season 5): competition, the 54 national
teams (existing teams only, never new ones), call-ups with photos, coaches, every fixture, group tables
and the private links the live engine (src/lib/saudi-super-cup-sync*) follows.

Same rules as scripts/laliga_import.py: deterministic ids, "ignore duplicates" writes, finished matches go
in muted and are filled by the engine (scripts/laliga_history.sh uefa-nations-league). A call-up the app
already knows (same source athlete, or same birth date and name) keeps his profile and club; a new one gets
a profile with no club, because national squads never change a player's club.

Usage: python3 scripts/nations_league_import.py            # preview only
       python3 scripts/nations_league_import.py --apply
"""
import json, os, re, sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import laliga_import as la
base = la.base

APPLY = "--apply" in sys.argv
AUDIT = os.environ.get("AUDIT_PATH", os.path.join(la.ROOT, "nations-league-import.json"))
SOURCE_COMPETITION, SOURCE_SEASON, SEASON, SLUG = 7016, 5, "2026/2027", "uefa-nations-league"
la.SOURCE_COMPETITION, la.SOURCE_SEASON = SOURCE_COMPETITION, SOURCE_SEASON
NS, API, get, insert = la.NS, la.API, la.get, la.insert
COMPETITION = NS("competition", SOURCE_COMPETITION)
# The owner's own names for national teams win over the source's.
TEAM_ALIASES = {"Bosnia & Herzegovina": "Bosnia and Herzegovina", "Israel": "Jewish Occupied Territories"}
STAGES = {"Quarter Finals": "Quarter-finals"}
WINNERS = [("2018/2019", "Portugal"), ("2020/2021", "France"), ("2022/2023", "Spain"), ("2024/2025", "Portugal")]


def round_label(g):
    if g["stageNum"] == 1:
        return f"Round {g['roundNum']}", g["roundNum"]
    if g.get("groupName"):
        return f"{g['groupName']} play-offs", None
    return STAGES.get(g.get("stageName"), g.get("stageName") or "Knockout"), None


def main():
    games = la.season_games()
    # The source's paged list can skip a match day; the table's recent form names those games.
    listed = {g["id"] for g in games}
    form = get(f"{API}/standings/?appTypeId=5&langId=1&competitions={SOURCE_COMPETITION}")["standings"][0]
    for gid in sorted({g["id"] for r in form["rows"] for g in r.get("detailedRecentForm") or []} - listed):
        g = get(f"{API}/game/?appTypeId=5&langId=1&gameId={gid}")["game"]
        if g.get("competitionId") == SOURCE_COMPETITION and g.get("seasonNum") == SOURCE_SEASON:
            games.append(g)
    games.sort(key=lambda g: (g["startTime"], g["id"]))
    source_ids = sorted({g[s]["id"] for g in games for s in ("homeCompetitor", "awayCompetitor")})
    names = {g[s]["id"]: g[s]["name"] for g in games for s in ("homeCompetitor", "awayCompetitor")}
    national = {t["name"].strip(): t["id"] for t in json.loads(base.rest("GET", "teams?select=id,name&is_national=eq.true&limit=1000", prefer="count=none"))}
    team_id = {c: national.get(TEAM_ALIASES.get(names[c], names[c])) for c in source_ids}
    missing = [names[c] for c in source_ids if not team_id[c]]
    assert not missing, missing
    ids = ",".join(map(str, source_ids))
    en, ar = get(f"{API}/squads/?appTypeId=5&langId=1&competitors={ids}"), get(f"{API}/squads/?appTypeId=5&langId=27&competitors={ids}")
    ar_athlete = {a["id"]: a for s in ar["squads"] for a in s["athletes"]}
    nat_name = {c["id"]: c["name"] for c in en["countries"]}
    codes = base.country_codes()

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

    existing = la.all_rows("players", "id,team_id,name,dob")
    by_dob = {}
    for p in existing:
        by_dob.setdefault(p["dob"], []).append(p)
    known = {}
    offset = 0
    while True:
        chunk = json.loads(base.rest("GET", f"player_sync_links?select=external_id,player_id&provider=eq.365scores&order=external_id&limit=1000&offset={offset}", prefer="count=none"))
        known.update({r["external_id"]: r["player_id"] for r in chunk}); offset += len(chunk)
        if len(chunk) < 1000:
            break
    linked_players = set(known.values())
    players, links, coaches, squad, audit, seen = [], [], [], [], [], set()
    for s in en["squads"]:
        tid = team_id.get(s["competitorId"])
        if not tid:
            continue
        for a in s["athletes"]:
            row = person(a)
            pos = base.POSITIONS.get((a.get("position") or {}).get("name"))
            if not pos:
                if (a.get("formationPosition") or {}).get("name") == "Coach":
                    coaches.append((a["id"], dict(id=NS("coach", a["id"]), team_id=tid, name=row["name"], dob=row["dob"],
                                                  nationality=row["nationality"], nationality_code=row["nationality_code"])))
                continue
            if a["id"] in seen:
                continue
            seen.add(a["id"])
            item = {"athlete_id": a["id"], "team_id": tid, "name": row["name"]}
            same = [p for p in by_dob.get(row["dob"], []) if row["dob"] and base.same_person(p["name"], row["name"])
                    and len(set(base.norm(p["name"])) & set(base.norm(row["name"]))) >= 2]  # a shared "Abdul" is not an identity
            if str(a["id"]) in known:
                pid = known[str(a["id"])]; item.update(action="known_athlete", player_id=pid)
            elif len(same) == 1:
                pid = same[0]["id"]; item.update(action="linked_existing", player_id=pid, existing_name=same[0]["name"])
                if pid not in linked_players:
                    links.append(dict(provider="365scores", external_id=str(a["id"]), player_id=pid, team_id=tid)); linked_players.add(pid)
            elif same:
                item.update(action="held", conflicts=[p["id"] for p in same]); audit.append(item); continue
            else:
                pid = NS("athlete", a["id"]); item.update(action="insert", player_id=pid)
                players.append((a["id"], dict(row, id=pid, team_id=None, position=pos, is_temporary=False, height_cm=a.get("height") or None)))
                links.append(dict(provider="365scores", external_id=str(a["id"]), player_id=pid, team_id=tid))
            number = a.get("jerseyNum") if (a.get("jerseyNum") or 0) > 0 else None
            squad.append(dict(id=NS("unl-squad", f"{tid}/{a['id']}"), team_id=tid, player_id=pid, shirt_number=number, position=pos))
            audit.append(item)

    count = lambda action: sum(i["action"] == action for i in audit)
    print(f"games {len(games)} (finished {sum(g['statusGroup'] == 4 for g in games)}), teams {len(source_ids)}, new players {len(players)}, "
          f"known athletes {count('known_athlete')}, linked existing {count('linked_existing')}, held {count('held')}, coaches {len(coaches)}")
    for i in audit:
        if i["action"] in ("linked_existing", "held"):
            print("  ", i)
    print("countries without a code:", sorted({str(r["nationality"]) for _, r in players if not r["nationality_code"]}))
    table = get(f"{API}/standings/?appTypeId=5&langId=1&competitions={SOURCE_COMPETITION}")["standings"][0]
    assert table["seasonNum"] == SOURCE_SEASON and table["stageNum"] == 1
    group = {g["num"]: g["name"] for g in table["groups"]}
    dest = {d["num"]: d for d in table.get("destinations") or []}
    print("groups", len(group), "rows", len(table["rows"]))
    if not APPLY:
        return

    with ThreadPoolExecutor(8) as pool:
        details = dict(zip([g["id"] for g in games], pool.map(lambda g: (get(f"{API}/game/?appTypeId=5&langId=1&gameId={g['id']}").get("game") or {}), games)))
        photos = dict(zip([a for a, _ in players], pool.map(la.portrait, [a for a, _ in players])))
        coach_photos = dict(zip([a for a, _ in coaches], pool.map(la.portrait, [a for a, _ in coaches])))
    print("player photos", sum(map(bool, photos.values())), "of", len(players))

    insert("competitions", [dict(id=COMPETITION, slug=SLUG, name="UEFA Nations League", name_ar="دوري الأمم الأوروبية", category="International",
                                 format="group+knockout", season=SEASON, seasons=[SEASON], scope="continental", region="Europe", is_national=True,
                                 standings_mode="groups", has_knockout=True, starts_on=games[0]["startTime"][:10], ends_on="2027-06-13",
                                 logo_url=la.crest("competition-logos", "Competitions", SOURCE_COMPETITION),
                                 description="Europe's national teams play in four leagues with promotion and relegation; League A's best reach the finals.")])
    insert("competition_teams", [dict(id=NS("unl-team", c), competition_id=COMPETITION, team_id=team_id[c], season=SEASON) for c in source_ids])
    insert("standings_rows", [dict(id=NS("unl-row", r["competitor"]["id"]), competition_id=COMPETITION, team_id=team_id[r["competitor"]["id"]], season=SEASON,
                                   group_label=group[r["groupNum"]]) for r in table["rows"]])
    labels = {}
    for r in table["rows"]:
        d = dest.get(r.get("destinationNum"))
        if d:
            labels[(group[r["groupNum"]], r["position"])] = d
    insert("standings_position_labels", [dict(id=NS("unl-label", f"{g}/{p}"), competition_id=COMPETITION, season=SEASON, group_label=g, position=p,
                                              label=d["name"], color=d["color"]) for (g, p), d in labels.items()])
    insert("players", [dict(r, photo_url=photos.get(a)) for a, r in players])
    insert("coaches", [dict(r, photo_url=coach_photos.get(a)) for a, r in coaches])
    insert("player_sync_links", links, "provider,external_id")
    insert("national_team_players", squad, "team_id,player_id")
    holder = national["Portugal"]
    insert("competition_title_history", [dict(id=NS("unl-title", s), competition_id=COMPETITION, season=s, team_id=national[t]) for s, t in WINNERS])
    for name in sorted({t for _, t in WINNERS}):
        base.rest("PATCH", f"competition_teams?competition_id=eq.{COMPETITION}&team_id=eq.{national[name]}&titles=eq.0", {"titles": sum(t == name for _, t in WINNERS)})
    base.rest("PATCH", f"competitions?id=eq.{COMPETITION}&title_holder_team_id=is.null", {"title_holder_team_id": holder})

    matches, match_links = [], []
    for g in games:
        done = g["statusGroup"] == 4
        kickoff = datetime.fromisoformat(g["startTime"])
        mid = NS("game", g["id"])
        label, number = round_label(g)
        venue = ((details.get(g["id"], {}).get("venue") or {}).get("name") or "").strip() or None
        matches.append(dict(id=mid, competition_id=COMPETITION, season=SEASON, round=label, round_number=number,
                            home_team_id=team_id[g["homeCompetitor"]["id"]], away_team_id=team_id[g["awayCompetitor"]["id"]],
                            kickoff_at=kickoff.isoformat(), venue=venue, lineup_mode="formation",
                            status="ft" if done else "scheduled", alerts_muted=done,  # history never sends alerts
                            home_score=int(g["homeCompetitor"]["score"]) if done else None, away_score=int(g["awayCompetitor"]["score"]) if done else None,
                            completed_at=(kickoff + timedelta(minutes=115)).isoformat() if done else None))
        match_links.append(dict(match_id=mid, competition_id=COMPETITION, provider="365scores", external_id=str(g["id"]),
                                home_external_id=str(g["homeCompetitor"]["id"]), away_external_id=str(g["awayCompetitor"]["id"])))
    insert("matches", matches)
    insert("match_sync_links", match_links, "match_id")
    for i in audit:
        i["photo"] = bool(photos.get(i["athlete_id"])) if i["action"] == "insert" else None
    json.dump({"source": "365scores.com competition 7016, season 2026/2027", "method": "scripts/nations_league_import.py",
               "note": "Private identity links only; never shown in the app.", "competition_id": COMPETITION,
               "teams": {str(c): team_id[c] for c in source_ids}, "matches": len(matches), "players": audit,
               "coaches": [dict(athlete_id=a, coach_id=r["id"], name=r["name"]) for a, r in coaches]}, open(AUDIT, "w"), ensure_ascii=False, indent=1)
    print("done")


if __name__ == "__main__":
    main()
