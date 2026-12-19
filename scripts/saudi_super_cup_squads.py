"""Import the Saudi Super Cup clubs' squads (names, Arabic names, numbers, positions, birth dates,
heights, nationalities and photos) from 365Scores.

Existing players are matched by club + birth date (name checked) and only have their empty fields
filled; nothing already entered is overwritten. A source player whose birth date and name match a
player at ANOTHER club is held back instead of duplicated. Coaches are skipped.

Usage: python3 scripts/saudi_super_cup_squads.py            # preview only
       python3 scripts/saudi_super_cup_squads.py --apply    # write players and photos
Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (sandbox only).
"""
import io, json, os, re, sys, unicodedata, urllib.error, urllib.parse, urllib.request, uuid
from concurrent.futures import ThreadPoolExecutor

APPLY = "--apply" in sys.argv
ROOT = os.path.dirname(os.path.abspath(__file__))
AUDIT = os.path.join(ROOT, "saudi-super-cup-squads-import.json")
SRC = "https://webws.365scores.com/web/squads/?appTypeId=5&langId={lang}&competitors={ids}"
IMG = "https://imagecache.365scores.com/athletes/{id}.png"
BUCKET = "player-photos"
PUBLIC_HOST = "https://ontmfbptthwipfzlywwh.supabase.co"
# 365Scores competitor id -> MaScores team id
TEAMS = {
    8947: "c825a1d4-ad7b-47e3-874d-04ac00a5a874",   # Al Qadsiah
    8946: "f3c90325-c089-43e6-974e-f87cebff982b",   # Al Ahli
    7549: "c472b627-2652-4874-ba94-d43354397e28",   # Al Nassr
    55800: "98f206f3-f8e6-4864-8f62-84f675f97b6b",  # Al Kholood FC
    8593: "50994179-e99e-482e-b78b-079cc1e3c612",   # Al Ittihad
    5457: "d2cd5bbd-4741-4555-88e8-eec3af4381fb",   # Al Hilal
}
POSITIONS = {"Attacker": "Forward", "Midfielder": "Midfielder", "Defender": "Defender", "Goalkeeper": "Goalkeeper"}
COUNTRY_ALIASES = {"Turkiye": "Türkiye", "Ivory Coast": "Côte d’Ivoire"}

URL = os.environ["SUPABASE_URL"].rstrip("/")
KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
H = {"apikey": KEY, "Authorization": "Bearer " + KEY, "User-Agent": "mascores-import/1.0"}


def http(method, url, body=None, headers=None, raw=False):
    h = dict(headers or {})
    data = body if raw or body is None else json.dumps(body).encode()
    if body is not None and not raw:
        h["Content-Type"] = "application/json"
    r = urllib.request.Request(url, data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(r, timeout=60) as resp:
            return resp.read()
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{method} {url.split('?')[0][-80:]} -> {e.code} {e.read()[:300]!r}")


def source(lang):
    ids = ",".join(str(i) for i in TEAMS)
    return json.loads(http("GET", SRC.format(lang=lang, ids=ids), headers={"User-Agent": "Mozilla/5.0"}))


def clean_name(name):
    """Owner's rule: 'Al Samhan', never 'Al-Samhan'."""
    return re.sub(r"\b(Al|El)-(?=\w)", r"\1 ", (name or "").strip()) or None


def norm(name):
    t = unicodedata.normalize("NFKD", name or "").encode("ascii", "ignore").decode().lower()
    t = re.sub(r"[^a-z ]", " ", t.replace("-", " "))
    return [w for w in t.split() if w not in ("al", "el", "bin", "abu")]


def same_person(a, b):
    """Loose transliteration match: any shared name word, or two words sharing a 4-letter start."""
    wa, wb = norm(a), norm(b)
    if set(wa) & set(wb):
        return True
    return any(x[:4] == y[:4] for x in wa for y in wb if len(x) >= 4 and len(y) >= 4)


def country_codes():
    """Country name -> code, from the app's own list so flags resolve the same way."""
    text = open(os.path.join(ROOT, "..", "src", "lib", "countries.ts"), encoding="utf-8").read()
    out = {}
    for code, name in re.findall(r'\{ code: "([A-Z-]+)", name: "([^"]+)"', text):
        out.setdefault(name, code)
    out.update({"France": "FR", "Serbia": "RS", "England": "GB-ENG"})  # current codes, not the retired ones
    return out


def rest(method, path, body=None, prefer="return=minimal"):
    return http(method, f"{URL}/rest/v1/{path}", body, dict(H, Prefer=prefer))


def photo_url(athlete_id):
    """Download, shrink to the app's 720px WebP, store privately and return a long-lived link."""
    from PIL import Image
    try:
        png = http("GET", IMG.format(id=athlete_id), headers={"User-Agent": "Mozilla/5.0"})
    except RuntimeError:
        return None
    img = Image.open(io.BytesIO(png)).convert("RGBA")
    img.thumbnail((720, 720), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, "WEBP", quality=86, method=4)
    path = f"365scores/{athlete_id}.webp"
    http("POST", f"{URL}/storage/v1/object/{BUCKET}/{path}", buf.getvalue(),
         dict(H, **{"Content-Type": "image/webp", "x-upsert": "true", "cache-control": "max-age=31536000"}), raw=True)
    signed = json.loads(http("POST", f"{URL}/storage/v1/object/sign/{BUCKET}/{path}",
                             {"expiresIn": 60 * 60 * 24 * 365 * 5}, H))["signedURL"]
    return f"{PUBLIC_HOST}/storage/v1{signed}"


def main():
    en, ar = source(1), source(27)
    ar_by_id = {a["id"]: a for s in ar["squads"] for a in s["athletes"]}
    nat_name = {c["id"]: c["name"] for c in en["countries"]}
    codes = country_codes()
    existing, page = [], 0
    while True:  # the Data API returns at most 1,000 rows per request
        chunk = json.loads(rest("GET", "players?select=id,team_id,name,dob,position,shirt_number,height_cm,nationality,"
                                       f"nationality_code,photo_url,short_name,name_ar,short_name_ar&order=id&limit=1000&offset={page}",
                                prefer="count=none"))
        existing += chunk
        page += len(chunk)
        if len(chunk) < 1000:
            break
    by_dob, by_team = {}, {}
    for p in existing:
        by_dob.setdefault(p["dob"], []).append(p)
        by_team.setdefault(p["team_id"], []).append(p)

    inserts, updates, held, skipped, audit = [], [], [], [], []
    for squad in en["squads"]:
        team_id = TEAMS[squad["competitorId"]]
        for a in squad["athletes"]:
            pos = POSITIONS.get((a.get("position") or {}).get("name"))
            if not pos:
                skipped.append(a["name"])
                continue
            x = ar_by_id.get(a["id"], {})
            country = nat_name.get(a.get("nationalityId"))
            country = COUNTRY_ALIASES.get(country, country)
            row = {
                "name": clean_name(a["name"]), "short_name": clean_name(a.get("shortName")),
                "name_ar": (x.get("name") or "").strip() or None, "short_name_ar": (x.get("shortName") or "").strip() or None,
                "position": pos, "shirt_number": a.get("jerseyNum") if (a.get("jerseyNum") or 0) > 0 else None,
                "height_cm": a.get("height") or None, "dob": a["birthdate"][:10],
                "nationality": country, "nationality_code": codes.get(country),
            }
            if row["name_ar"] and not re.search(r"[\u0600-\u06FF]", row["name_ar"]):
                row["name_ar"] = row["short_name_ar"] = None
            same = [p for p in by_dob.get(row["dob"], []) if same_person(p["name"], row["name"])]
            here = [p for p in same if p["team_id"] == team_id]
            if not here:  # same club, same name or same shirt, but the birth date was entered differently
                words = set(norm(row["name"]))
                here = [p for p in by_team.get(team_id, []) if p["dob"] != row["dob"] and (
                    set(norm(p["name"])) == words
                    or (p["shirt_number"] is not None and p["shirt_number"] == row["shirt_number"] and set(norm(p["name"])) & words))]
            free = [p for p in same if p["team_id"] is None]
            item = {"athlete_id": a["id"], "team_id": team_id, "name": row["name"]}
            if here:
                item.update(action="update", player_id=here[0]["id"], existing_name=here[0]["name"])
                updates.append((a["id"], here[0], row))
            elif len(free) == 1 and len(same) == 1:  # known player without a club: give him this club
                item.update(action="update", player_id=free[0]["id"], existing_name=free[0]["name"], club_set=True)
                updates.append((a["id"], free[0], dict(row, team_id=team_id)))
            elif same:
                item.update(action="held", conflicts=[{"id": p["id"], "name": p["name"], "team_id": p["team_id"]} for p in same])
                held.append(item)
            else:
                item.update(action="insert", player_id=str(uuid.uuid5(uuid.NAMESPACE_URL, f"365scores/athlete/{a['id']}")))
                inserts.append((a["id"], dict(row, id=item["player_id"], team_id=team_id, is_temporary=False)))
            audit.append(item)

    print(f"new players: {len(inserts)}  existing to complete: {len(updates)}  held back: {len(held)}  coaches skipped: {len(skipped)}")
    for _, p, row in updates:
        print(f"  match  {p['name']!r} {p['dob']} <- {row['name']!r} {row['dob']}")
    for h in held:
        print(f"  HELD   {h['name']!r} vs {h['conflicts']}")
    missing_codes = sorted({r["nationality"] for _, r in inserts if not r["nationality_code"]})
    print("countries without a code:", missing_codes)
    if not APPLY:
        return

    need = [aid for aid, _ in inserts] + [aid for aid, p, _ in updates if not p["photo_url"]]
    with ThreadPoolExecutor(8) as pool:
        photos = dict(zip(need, pool.map(photo_url, need)))
    print("photos stored:", sum(1 for v in photos.values() if v), "of", len(need))

    rows = [dict(r, photo_url=photos.get(aid)) for aid, r in inserts]
    for i in range(0, len(rows), 50):
        rest("POST", "players?on_conflict=id", rows[i:i + 50], prefer="resolution=merge-duplicates,return=minimal")
    for aid, p, row in updates:
        patch = {k: v for k, v in row.items() if v is not None and p.get(k) is None and k not in ("name", "dob")}
        if photos.get(aid):
            patch["photo_url"] = photos[aid]
        if patch:
            rest("PATCH", f"players?id=eq.{p['id']}", patch)
    for item in audit:
        item["photo"] = bool(photos.get(item["athlete_id"])) if item["athlete_id"] in photos else None
    json.dump({"source": "365scores.com squads", "players": audit, "coaches_skipped": skipped}, open(AUDIT, "w"),
              ensure_ascii=False, indent=1)
    print("done")


if __name__ == "__main__":
    main()
