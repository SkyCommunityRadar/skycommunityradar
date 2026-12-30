"""Shop: what a member buys with the credits earned in a company or by controlling (lib/money, lib/atc_pay). Looks only, no
advantage on the radar.

Everything goes by collection: four pieces that match, a crest beside the name, the colour of the name, the frame around
the picture and the banner of the profile. The same order everywhere, from the cheapest to the dearest: in a collection
the crest comes first and the banner last, and « Première classe » (gold) is the top of every kind. The drawings are in
the site under the same keys (components/Style.tsx, components/Frames.tsx, components/Crest.tsx, tools/bannieres).

- `fixe`: always there.
- `saison` and `limite`: ready, but out of the shop until the Créateur puts them in it (routers/site), if they want with a
  last day and a number of copies of each piece. Taken out, they cannot be bought any more; whoever has a piece keeps it.
  Their state is in `shop_releases`, one document per collection; `sold` starts again each time it comes back."""

import uuid
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from lib.db import db, real_db
from lib.engine import aware, utcnow

KINDS = {"crest": "Écusson", "name": "Couleur du nom", "frame": "Cadre", "banner": "Bannière"}
PARIS = ZoneInfo("Europe/Paris")
# Level asked to buy: 0 everyone, 1 and 2 as below, as a pilot OR as a controller. (title of the pilot, level of the controller)
STEPS = [None, ("Pilote confirmé", 2), ("Commandant", 3)]
# Level to begin with, by collection (the Créateur changes it: lib/economy); the seasons are for everyone.
STEP = {"lune": 1, "piste": 1, "orage": 1, "aurore": 2, "or": 2, "volcan": 1, "eclipse": 1, "orbite": 1}
NEWS_DAYS = 7  # how long the bell tells that a collection has arrived
_SEASON, _LIMITED = (900, 1_200, 1_900, 3_000), (1_800, 2_500, 4_000, 6_500)

# key, group, name, one line, usual period (first and last day, « month-day »), then crest, name, frame, banner: (key, name, price to begin with)
_C = [
    ("ciel", "fixe", "Ciel clair", "Le premier vol du matin, au-dessus des nuages.", None,
     ("ecusson_ciel", "Écusson nuage", 300), ("nom_ciel", "Bleu ciel", 400), ("cadre_bleu", "Cadre azur", 600), ("fond_ciel", "Ciel du matin", 900)),
    ("crepuscule", "fixe", "Crépuscule", "La dernière lumière sur les montagnes.", None,
     ("ecusson_couchant", "Écusson soleil", 400), ("nom_corail", "Corail", 500), ("cadre_corail", "Cadre corail", 800), ("fond_couchant", "Coucher de soleil", 1_200)),
    ("radar", "fixe", "Radar", "L'écran du contrôleur, avec ses avions.", None,
     ("ecusson_radar", "Écusson radar", 500), ("nom_emeraude", "Émeraude", 700), ("cadre_radar", "Cadre radar", 1_100), ("fond_radar", "Écran radar", 1_700)),
    ("nuit", "fixe", "Nuit étoilée", "La Voie lactée vue du cockpit.", None,
     ("ecusson_nuit", "Écusson étoile", 800), ("nom_violet", "Violet", 1_000), ("cadre_nuit", "Cadre étoilé", 1_600), ("fond_nuit", "Nuit étoilée", 2_400)),
    ("lune", "fixe", "Clair de lune", "La pleine lune sur une mer de nuages.", None,
     ("ecusson_lune", "Écusson croissant", 1_200), ("nom_argent", "Argent", 1_600), ("cadre_argent", "Cadre argent", 2_500), ("fond_lune", "Clair de lune", 3_900)),
    ("piste", "fixe", "Piste de nuit", "Le balisage allumé, juste avant de se poser.", None,
     ("ecusson_piste", "Écusson piste", 1_900), ("nom_piste", "Balisage", 2_500), ("cadre_neon", "Cadre balisage", 4_000), ("fond_piste", "Piste de nuit", 6_000)),
    ("orage", "fixe", "Orage", "La foudre au loin, l'avion la contourne.", None,
     ("ecusson_orage", "Écusson éclair", 3_000), ("nom_orage", "Foudre", 4_000), ("cadre_orage", "Cadre foudre", 6_500), ("fond_orage", "Ciel d'orage", 9_500)),
    ("aurore", "fixe", "Aurore boréale", "Les rideaux de lumière du Grand Nord.", None,
     ("ecusson_aurore", "Écusson aurore", 5_000), ("nom_aurore", "Aurore", 6_500), ("cadre_aurore", "Cadre aurore", 10_500), ("fond_aurore", "Aurore boréale", 16_000)),
    ("or", "fixe", "Première classe", "Tout en or. Le sommet de la boutique.", None,
     ("ecusson_or", "Ailes d'or", 9_000), ("nom_or", "Or", 12_000), ("cadre_or", "Cadre or", 18_000), ("fond_or", "Première classe", 30_000)),
    # seasons, in the order of the year
    ("nouvel_an", "saison", "Nouvel An", "Le ciel de minuit s'allume.", ("12-26", "01-10"),
     ("ecusson_nouvel_an", "Écusson feu d'artifice"), ("nom_nouvel_an", "Minuit"), ("cadre_nouvel_an", "Cadre étincelles"), ("fond_nouvel_an", "Feux de minuit")),
    ("valentin", "saison", "Saint-Valentin", "Deux traînées dans un ciel rose.", ("02-07", "02-20"),
     ("ecusson_valentin", "Écusson cœur"), ("nom_valentin", "Rose tendre"), ("cadre_valentin", "Cadre tressé"), ("fond_valentin", "Ciel rose")),
    ("printemps", "saison", "Printemps", "Les cerisiers en fleurs au bout de la piste.", ("03-20", "05-10"),
     ("ecusson_printemps", "Écusson fleur"), ("nom_printemps", "Fleur de cerisier"), ("cadre_printemps", "Cadre en fleurs"), ("fond_printemps", "Cerisiers en fleurs")),
    ("ete", "saison", "Été", "L'arrivée au-dessus du lagon.", ("06-21", "08-31"),
     ("ecusson_ete", "Écusson soleil d'été"), ("nom_ete", "Turquoise"), ("cadre_ete", "Cadre soleil"), ("fond_ete", "Lagon")),
    ("tricolore", "saison", "14 Juillet", "Le défilé aérien, bleu, blanc, rouge.", ("07-07", "07-20"),
     ("ecusson_tricolore", "Écusson tricolore"), ("nom_tricolore", "Tricolore"), ("cadre_tricolore", "Cadre tricolore"), ("fond_tricolore", "Défilé aérien")),
    ("automne", "saison", "Automne", "La brume du matin sur la forêt rousse.", ("09-22", "10-20"),
     ("ecusson_automne", "Écusson feuille"), ("nom_automne", "Cuivre"), ("cadre_automne", "Cadre de feuilles"), ("fond_automne", "Forêt d'automne")),
    ("halloween", "saison", "Halloween", "La pleine lune se lève sur la forêt, dans la brume.", ("10-15", "11-05"),
     ("ecusson_halloween", "Écusson chauve-souris"), ("nom_halloween", "Braise"), ("cadre_halloween", "Cadre de ronces"), ("fond_halloween", "Nuit d'Halloween")),
    ("noel", "saison", "Noël", "La neige tombe sur la vallée, le village s'éclaire.", ("12-01", "01-06"),
     ("ecusson_noel", "Écusson flocon"), ("nom_noel", "Givre"), ("cadre_noel", "Couronne de sapin"), ("fond_noel", "Nuit de Noël")),
    # limited: whenever the Créateur likes
    ("volcan", "limite", "Volcan", "Une coulée de lave dans la nuit.", None,
     ("ecusson_volcan", "Écusson volcan"), ("nom_volcan", "Lave"), ("cadre_volcan", "Cadre de lave"), ("fond_volcan", "Éruption")),
    ("eclipse", "limite", "Éclipse", "Le Soleil disparaît en plein jour.", None,
     ("ecusson_eclipse", "Écusson éclipse"), ("nom_eclipse", "Couronne solaire"), ("cadre_eclipse", "Cadre éclipse"), ("fond_eclipse", "Éclipse totale")),
    ("orbite", "limite", "Orbite", "La Terre vue de tout là-haut.", None,
     ("ecusson_orbite", "Écusson planète"), ("nom_orbite", "Stratosphère"), ("cadre_orbite", "Cadre orbite"), ("fond_orbite", "Vue d'orbite")),
    ("anniversaire", "limite", "Anniversaire", "Pour fêter SkyCommunity.", None,
     ("ecusson_anniversaire", "Écusson lauriers"), ("nom_anniversaire", "Champagne"), ("cadre_anniversaire", "Cadre de lauriers"), ("fond_anniversaire", "Lanternes de fête")),
]
COLLECTIONS: list[dict] = [{"key": k, "group": g, "name": n, "text": t, "period": p} for k, g, n, t, p, *_ in _C]
COLLECTION = {c["key"]: c for c in COLLECTIONS}
# key, kind, name, price to begin with (the Créateur changes it: lib/economy), collection
ITEMS: list[tuple[str, str, str, int, str]] = [
    (p[0], kind, p[1], p[2] if len(p) > 2 else (_SEASON if g == "saison" else _LIMITED)[i], k)
    for k, g, _, _, _, *pieces in _C for i, (kind, p) in enumerate(zip(KINDS, pieces))]

# Sold in euros only (lib/premium), by whole set. Not among COLLECTIONS and ITEMS: no price in credits, no level.
_E = [
    ("obsidienne", "Obsidienne", "Pierre noire fendue, réparée à l'or rose.",
     ("ecusson_obsidienne", "Écusson fêlure"), ("nom_obsidienne", "Or rose"), ("cadre_obsidienne", "Cadre obsidienne"), ("fond_obsidienne", "Pierre et or rose")),
    ("supersonique", "Supersonique", "Mach 2 au bord de l'espace, postcombustion allumée.",
     ("ecusson_supersonique", "Écusson delta"), ("nom_supersonique", "Mach 2"), ("cadre_supersonique", "Cadre supersonique"), ("fond_supersonique", "Au bord de l'espace")),
    ("diamant", "Diamant", "Taille brillant, et la lumière qui s'y brise.",
     ("ecusson_diamant", "Écusson diamant"), ("nom_diamant", "Éclat"), ("cadre_diamant", "Cadre serti"), ("fond_diamant", "Lumière brisée")),
]
PRESTIGE: list[dict] = [{"key": k, "group": "prestige", "name": n, "text": t, "period": None} for k, n, t, *_ in _E]
PRESTIGE_ITEMS: list[tuple[str, str, str, int, str]] = [(p[0], kind, p[1], 0, k) for k, _, _, *pieces in _E for kind, p in zip(KINDS, pieces)]
BY_KEY = {i[0]: i for i in ITEMS + PRESTIGE_ITEMS}


def pieces(collection: str) -> list[tuple[str, str, str, int, str]]:
    return [i for i in ITEMS + PRESTIGE_ITEMS if i[4] == collection]


def style(u: dict | None) -> dict[str, str]:
    """What the member wears: {kind: key}. Only things that were bought."""
    own = set((u or {}).get("items") or [])
    return {k: v for k, v in ((u or {}).get("style") or {}).items() if k in KINDS and v in own and BY_KEY.get(v, ("", ""))[1] == k}


# ---------- levels ----------

def needs(step: int) -> dict | None:
    """What a step asks, to show it: hours flown for the title of the pilot, name of the level of the controller."""
    from lib.atc_levels import NAMES  # local imports: avoid a cycle
    from routers.leaderboard import LEVELS
    if not step:
        return None
    title, atc = STEPS[step]
    return {"step": step, "pilot": title, "hours": next(int(h) for h, name in LEVELS if name == title), "atc": NAMES[atc]}


async def reached(user_id: str) -> dict:
    """{step, hours, atc}: the best of the two sides, the pilot (hours of the profile) and the controller (lib/atc_levels)."""
    from lib import atc_levels
    from lib.discord_roles import access_of
    from lib.hours import PROJECTION, counted_hours
    u = await db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0}) or {}
    hours = sum([counted_hours(f) async for f in db.flights.find({"pilot_id": user_id, "phase": "termine"}, {"_id": 0, **PROJECTION})])
    atc = await atc_levels.level_of(u) if u and access_of(u)["atc"] else None
    step = max(n for n, s in enumerate(STEPS) if not s or hours >= needs(n)["hours"] or (atc and atc["level"] >= s[1]))
    return {"step": step, "hours": round(hours, 1), "atc": atc["name"] if atc else None}


# ---------- seasons and limited collections ----------

def end_of(day: date) -> datetime:
    """A collection stays until midnight, in Paris, at the end of its last day."""
    return datetime.combine(day + timedelta(days=1), time(), PARIS).astimezone(timezone.utc)


def last_day(until: datetime | None) -> str | None:
    return (aware(until).astimezone(PARIS) - timedelta(seconds=1)).date().isoformat() if until else None


def is_open(d: dict | None, now: datetime) -> bool:
    return bool(d and d.get("open") and (not d.get("until") or aware(d["until"]) > now))


async def releases() -> dict[str, dict]:
    return {d["_id"]: d async for d in real_db.shop_releases.find({})}


def left(d: dict, key: str) -> int | None:
    """Copies left of a piece; None: as many as wanted."""
    return None if d.get("stock") is None else max(0, d["stock"] - (d.get("sold") or {}).get(key, 0))


async def release(key: str, on: bool, until: date | None, stock: int | None, by: str) -> None:
    """The Créateur puts a collection in the shop, changes its last day or its number of copies, or takes it out."""
    now = utcnow()
    d = await real_db.shop_releases.find_one({"_id": key})
    new = {"open": on, "by": by, "at": now}
    if on:
        new |= {"until": end_of(until) if until else None, "stock": stock}
        if not is_open(d, now):
            new |= {"opened_at": now, "sold": {}}
    await real_db.shop_releases.update_one({"_id": key}, {"$set": new}, upsert=True)


async def _reserve(collection: str, keys: list[str], now: datetime) -> bool:
    """One copy of each piece, all or nothing, in one single step: the last copy is never sold twice."""
    enough = [{"$or": [{"$eq": [{"$ifNull": ["$stock", None]}, None]}, {"$lt": [{"$ifNull": [f"$sold.{k}", 0]}, "$stock"]}]} for k in keys]
    r = await real_db.shop_releases.update_one({"_id": collection, "open": True, "$or": [{"until": None}, {"until": {"$gt": now}}], "$expr": {"$and": enough}},
                                               {"$inc": {f"sold.{k}": 1 for k in keys}})
    return bool(r.modified_count)


async def buy(user_id: str, keys: list[str], prices: list[int]) -> str | None:
    """Takes the money and gives the pieces (of one collection) in one single step: two clicks cannot buy twice.
    None when done, otherwise « stock », « have » or « money »."""
    collection, now, total = BY_KEY[keys[0]][4], utcnow(), sum(prices)
    fixed = COLLECTION[collection]["group"] == "fixe"
    if not fixed and not await _reserve(collection, keys, now):
        return "stock"
    r = await db.users.update_one({"id": user_id, "wallet": {"$gte": total}, "items": {"$nin": keys}},
                                  {"$inc": {"wallet": -total}, "$push": {"items": {"$each": keys}}, "$set": {f"style.{BY_KEY[k][1]}": k for k in keys}})
    if not r.modified_count:
        if not fixed:
            await real_db.shop_releases.update_one({"_id": collection}, {"$inc": {f"sold.{k}": -1 for k in keys}})
        u = await db.users.find_one({"id": user_id}, {"_id": 0, "items": 1}) or {}
        return "have" if set(keys) & set(u.get("items") or []) else "money"
    await db.company_money.insert_many([{"id": str(uuid.uuid4()), "company_id": None, "kind": "achat", "cash": 0, "at": now,  # history (lib/ledger)
                                         "user_id": user_id, "pay": -p, "detail": BY_KEY[k][2]} for k, p in zip(keys, prices)])
    return None


async def notifications() -> list[dict]:
    """Bell: the collections that have just arrived. Taken out of the shop, they leave the bell too."""
    now = utcnow()
    return [{"id": f"shop-{k}-{int(aware(d['opened_at']).timestamp())}", "kind": "shop", "title": "Nouvelle collection dans la boutique",
             "body": f"{COLLECTION[k]['name']} - {COLLECTION[k]['text']}", "at": aware(d["opened_at"]), "href": "/boutique"}
            for k, d in (await releases()).items() if k in COLLECTION and is_open(d, now) and aware(d["opened_at"]) >= now - timedelta(days=NEWS_DAYS)]
