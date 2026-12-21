"""Khaitan SC first-team squad from the club's 2026/27 list (MFSoccer first-division squad file).

Promotes the temporary lineup players to real squad players (same ids, so every match keeps
its lineup and events), stores each original photo privately and writes a tight face-and-shoulder
crop for the CDN portrait resolver. Nationalities of the five foreign players come from Al Anba
and public player databases; the rest are locals. Wingers are Forwards. Hussain Humaidi and Amr Hamada stay temporary players (owner, 2026-12-22).

Usage: python3 scripts/khaitan_squad.py   # stores photos, writes crops to /tmp and prints the SQL
Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (sandbox only), Pillow and opencv-python-headless 4.x.
"""
import io, json, os, re, urllib.request
import cv2, numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.abspath(__file__))
TEAM = "8e369144-5cb6-4beb-9949-3187473b81d4"
SRC = "https://mfsoccer.com/assets/players/div1/khaitan/{n}.webp"
BUCKET, HOST = "player-photos", "https://ontmfbptthwipfzlywwh.supabase.co"
URL, KEY = os.environ["SUPABASE_URL"].rstrip("/"), os.environ["SUPABASE_SERVICE_ROLE_KEY"]
H = {"apikey": KEY, "Authorization": "Bearer " + KEY, "User-Agent": "mascores-import/1.0"}
OUT = "/tmp/khaitan-crops"
# shirt, [name in the live source (its private link key), Arabic name shown when different], English name, position, country, code, born, player id, photo
SQUAD = [
    (47, ["عبدالرضا شهاب"], "Abdulredha Shehab", "Goalkeeper", "Kuwait", "KW", None, "b6880b34-8abb-5e65-afb4-67f1d43b6e71", True),
    (66, ["محمد هادي"], "Mohammed Hadi", "Goalkeeper", "Kuwait", "KW", None, "7daf9d4d-ce4a-526e-852f-f6f25a717ed9", True),
    (60, ["حسين حميدي"], "Hussain Humaidi", "Goalkeeper", "Kuwait", "KW", None, "5f7c0699-81db-574b-8469-137c0c06ed15", False),
    (3, ["ناصر سالم"], "Nasser Salem", "Defender", "Kuwait", "KW", None, "162e14fb-b07f-554c-b5d5-28570da7cbf2", True),
    (4, ["خالد العتيبي"], "Khaled Al Otaibi", "Defender", "Kuwait", "KW", None, "1176c494-2eae-5419-bd77-9dca9715a263", True),
    (11, ["شيما", "شيما أكاس"], "Chima Akas", "Defender", "Nigeria", "NG", None, "2079412f-5234-566d-939d-2ffaf551aa5f", True),
    (5, ["فواز المطيري"], "Fawaz Al Mutairi", "Defender", "Kuwait", "KW", None, "fd4cbbe8-e58a-528d-951b-0505e536a981", True),
    (2, ["فهد جمال"], "Fahad Jamal", "Defender", "Kuwait", "KW", None, "aed92cf8-dc74-5bee-b60b-9ae7691031c0", True),
    (29, ["مشاري الكندري"], "Meshari Al Kandari", "Defender", "Kuwait", "KW", None, "1b336a74-cffa-5d6c-aaa9-bda8db004845", True),
    (18, ["يوسف النمش"], "Yousef Al Namash", "Defender", "Kuwait", "KW", None, "4dc244b9-e44b-5291-be21-96f93197d50f", True),
    (20, ["تركي الشمري"], "Turki Al Shammari", "Defender", "Kuwait", "KW", None, "9c59c39d-9024-540e-8280-e97865998167", True),
    (12, ["محمد الموسوي"], "Mohammed Al Mousawi", "Defender", "Kuwait", "KW", None, "e2c60d64-a84e-5d97-a66c-63640a34ea0c", True),
    (23, ["سان بير", "سانغ بيير"], "Sang Pierre", "Midfielder", "Gambia", "GM", None, "d91435a3-b3b7-5994-84ea-f56f09736325", True),
    (19, ["وليد التورة"], "Waleed Al Tawra", "Midfielder", "Kuwait", "KW", None, "d7c1d22d-d073-559e-8075-c3739776138b", True),
    (8, ["طلال الأنصاري"], "Talal Al Ansari", "Midfielder", "Kuwait", "KW", None, "1d9807df-0318-59d6-958d-80595c088978", True),
    (24, ["عبدالله ماوي"], "Abdullah Mawi", "Midfielder", "Kuwait", "KW", None, "643067f2-4925-5bcb-bda5-6c4060b25a3b", True),
    (6, ["مبارك المطيري"], "Mubarak Al Mutairi", "Midfielder", "Kuwait", "KW", None, "340eb62f-25fe-5c23-b201-1c8cd59ed764", True),
    (21, ["أحمد نزال"], "Ahmad Nazzal", "Midfielder", "Kuwait", "KW", None, "0478fb93-0bcd-5e87-a46d-5bbc1b10613d", True),
    (33, ["كريستنان", "كريستيان إنوسنت"], "Christian Innocent", "Forward", "Nigeria", "NG", None, "bb6af345-d7e9-5372-995e-d152cfe65526", True),
    (17, ["ضاحي الشمري"], "Dhahi Al Shammari", "Forward", "Kuwait", "KW", None, "ddc767d4-7f6a-540b-9abf-d9ec2841d38c", True),
    (10, ["محمد عبيد"], "Mohammed Obaid", "Forward", "Kuwait", "KW", "1997-12-10", "d3a76d9d-5d69-5725-b8a5-f253d934a05c", True),
    (99, ["ابراهيم جاي", "إبراهيما جاي"], "Ibrahima Gueye", "Forward", "Senegal", "SN", "1994-02-27", "c1ac5ca9-ed4c-5de0-909e-70b25efebd20", True),
    (88, ["راضي جمال"], "Radhi Jamal", "Forward", "Kuwait", "KW", None, "8228f579-0044-55de-8331-d028f5176e8f", True),
    (9, ["ايمانويل", "إيمانويل ماهوب"], "Emmanuel Mahop", "Forward", "Cameroon", "CM", "1995-01-03", "25f12733-08cf-535f-ae33-5bce05cedbd0", True),
    (7, ["حميد الحسن"], "Hameed Al Hassan", "Forward", "Kuwait", "KW", None, "64154882-9c14-5cc9-9f92-b92ea488ce66", True),
    (78, ["عمرو حماده"], "Amr Hamada", "Forward", None, None, None, "fe50062e-179e-502d-80cf-95a533309b8d", False),
]


def key(n):
    """Mirror of normalizeFeedName (TypeScript)."""
    n = re.sub("[\u064b-\u0652\u0640]", "", n or "")
    for a, b in (("أ", "ا"), ("إ", "ا"), ("آ", "ا"), ("ة", "ه"), ("ى", "ي")):
        n = n.replace(a, b)
    return re.sub(r"\s+", "", n)


def http(method, url, body=None, headers=None):
    r = urllib.request.Request(url, data=body, headers=headers or {}, method=method)
    with urllib.request.urlopen(r, timeout=60) as resp:
        return resp.read()


def crop(img, faces):
    """Square on the face itself: hair to chin, no shirt (owner, 2026-12-22)."""
    alpha = np.array(img.split()[3])
    top = int(np.where(alpha.max(axis=1) > 40)[0][0])
    gray = Image.new("RGB", img.size, "white")
    gray.paste(img, mask=img.split()[3])
    found = [f for f in faces.detectMultiScale(cv2.cvtColor(np.array(gray), cv2.COLOR_RGB2GRAY), 1.1, 6, minSize=(80, 80)) if f[1] < top + 200]
    if not found:
        raise RuntimeError("no face found")
    x, y, w, h = max(found, key=lambda f: f[2] * f[3])
    side = int(1.5 * h)
    t = max(0, min(int(y - 0.3 * h), max(0, top - int(0.03 * side))))
    left = max(0, min(int(x + w / 2 - side / 2), img.width - side))
    return (left, t, left + side, t + side)


def main():
    os.makedirs(OUT, exist_ok=True)
    faces = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    sql, audit, batch = [], [], []
    for shirt, names, en, pos, nat, code, dob, pid, has_photo in SQUAD:
        photo = None
        if has_photo:
            raw = http("GET", SRC.format(n=shirt), headers={"User-Agent": "Mozilla/5.0"})
            img = Image.open(io.BytesIO(raw)).convert("RGBA")
            box = crop(img, faces)
            name = f"khaitan-{shirt}.webp"
            cut = img.crop(box).resize((480, 480), Image.LANCZOS)
            white = Image.new("RGB", cut.size, "white")
            white.paste(cut, mask=cut.split()[3])  # owner: white background
            white.save(f"{OUT}/{name}", "WEBP", quality=88, method=5)
            batch.append({"file": f"{OUT}/{name}", "pointer": os.path.join(ROOT, "..", "src", "assets", "portraits", f"{name}.webp.asset.json")})
            path = f"mfsoccer/{name}"
            http("POST", f"{URL}/storage/v1/object/{BUCKET}/{path}", raw,
                 dict(H, **{"Content-Type": "image/webp", "x-upsert": "true", "cache-control": "max-age=31536000"}))
            signed = json.loads(http("POST", f"{URL}/storage/v1/object/sign/{BUCKET}/{path}",
                                     json.dumps({"expiresIn": 60 * 60 * 24 * 365 * 5}).encode(), dict(H, **{"Content-Type": "application/json"})))["signedURL"]
            photo = f"{HOST}/storage/v1{signed}"
            audit.append({"player_id": pid, "name": en, "source_path": path, "crop": [int(v) for v in box]})
        q = lambda v: "null" if v is None else "'" + str(v).replace("'", "''") + "'"
        sql.append(f"update players set is_temporary=false, team_id='{TEAM}', name={q(en)}, name_ar={q(names[-1])}, position={q(pos)}, shirt_number={shirt}, "
                   f"nationality=coalesce({q(nat)}, nationality), nationality_code=coalesce({q(code)}, nationality_code), dob=coalesce(dob, {q(dob)}::date), "
                   f"photo_url=coalesce(photo_url, {q(photo)}) where id='{pid}';")
        sql.append(f"insert into player_sync_links(provider, external_id, player_id, team_id) values ('mfsoccer', '{TEAM}:{key(names[0])}', '{pid}', '{TEAM}') "
                   f"on conflict do nothing;")
    json.dump(batch, open(f"{OUT}/batch.json", "w"))
    json.dump({"description": "Khaitan SC squad photos: private originals plus face-and-shoulder crops.", "players": audit},
              open(os.path.join(ROOT, "khaitan-squad-import.json"), "w"), ensure_ascii=False, indent=1)
    open(f"{OUT}/apply.sql", "w").write("\n".join(sql) + "\n")
    print(len(audit), "photos stored;", len(sql), "statements in", f"{OUT}/apply.sql")


if __name__ == "__main__":
    main()
