"""Shop: what a member buys with the credits earned in a company or by controlling (lib/money, lib/atc_pay). Looks only, no
advantage on the radar.

Everything goes by collection: four pieces that match, a crest beside the name, the colour of the name, the frame around
the picture and the banner of the profile. The same order everywhere, from the cheapest to the dearest: in a collection
the crest comes first and the banner last, and « Première classe » (gold) is the top of every kind. The drawings are in
the site under the same keys (components/Style.tsx, Banner.tsx, Frames.tsx, Crest.tsx, tools/bannieres).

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
STEP = {**dict.fromkeys(("orage", "escale", "piste", "lavande", "roulage", "ville", "cockpit", "sommets", "lune", "radar", "banquise", "volcan", "comete", "orbite"), 1),
        **dict.fromkeys(("turbine", "nuit", "routes", "canyon", "or"), 2)}
NEWS_DAYS = 7  # how long the bell tells that a collection has arrived
_SEASON, _LIMITED = (900, 1_200, 1_900, 3_000), (1_800, 2_500, 4_000, 6_500)

# key, group, name, one line, usual period (first and last day, « month-day »), then crest, name, frame, banner: (key, name, price to begin with)
_C = [
    # simple pictures first, then the finest, the ones that move, and gold: a price says how much there is to see
    ("ciel", "fixe", "Ciel clair", "Le premier vol du matin, au-dessus des nuages.", None,
     ("ecusson_ciel", "Écusson nuage", 300), ("nom_ciel", "Bleu ciel", 400), ("cadre_bleu", "Cadre azur", 600), ("fond_ciel", "Ciel du matin", 900)),
    ("finale", "fixe", "Courte finale", "Trois degrés de descente, la piste est en vue.", None,
     ("ecusson_finale", "Écusson atterrissage", 350), ("nom_finale", "Dernière lueur", 450), ("cadre_finale", "Cadre PAPI", 700), ("fond_finale", "Plan de descente", 1_000)),
    ("brume", "fixe", "Brume", "La forêt sort de la brume au lever du jour.", None,
     ("ecusson_brume", "Écusson sapin", 400), ("nom_brume", "Brume", 500), ("cadre_brume", "Cadre brume", 800), ("fond_brume", "Forêt dans la brume", 1_200)),
    ("crepuscule", "fixe", "Crépuscule", "La dernière lumière sur les montagnes.", None,
     ("ecusson_couchant", "Écusson soleil", 450), ("nom_corail", "Corail", 600), ("cadre_corail", "Cadre corail", 950), ("fond_couchant", "Coucher de soleil", 1_400)),
    ("horizon", "fixe", "Horizon artificiel", "Le ciel en haut, la terre en bas, même dans les nuages.", None,
     ("ecusson_horizon", "Écusson horizon", 500), ("nom_horizon", "Ciel et terre", 700), ("cadre_horizon", "Cadre d'inclinaison", 1_100), ("fond_horizon", "Écran de pilotage", 1_700)),
    ("desert", "fixe", "Désert", "Les dunes à perte de vue, sous le soleil.", None,
     ("ecusson_desert", "Écusson dune", 550), ("nom_desert", "Sable", 750), ("cadre_desert", "Cadre sable", 1_200), ("fond_desert", "Mer de dunes", 1_900)),
    ("hublot", "fixe", "Côté hublot", "L'aile au-dessus des nuages, à la bonne place.", None,
     ("ecusson_hublot", "Écusson hublot", 650), ("nom_hublot", "Aube rosée", 850), ("cadre_hublot", "Cadre hublot", 1_350), ("fond_hublot", "Place fenêtre", 2_050)),
    ("ocean", "fixe", "Grand large", "Rien que l'océan, jusqu'à l'horizon.", None,
     ("ecusson_ocean", "Écusson vague", 800), ("nom_ocean", "Bleu océan", 1_000), ("cadre_ocean", "Cadre écume", 1_600), ("fond_ocean", "Plein océan", 2_400)),
    ("tour", "fixe", "Tour de contrôle", "La vigie allumée, sa voix porte jusqu'au dernier avion.", None,
     ("ecusson_tour", "Écusson tour", 900), ("nom_tour", "Vigie", 1_150), ("cadre_tour", "Cadre vigie", 1_800), ("fond_tour", "Heure bleue à la tour", 2_700)),
    ("ville", "fixe", "Métropole", "La ville allumée se reflète dans la baie.", None,
     ("ecusson_ville", "Écusson gratte-ciel", 1_000), ("nom_ville", "Néon", 1_300), ("cadre_ville", "Cadre gratte-ciel", 2_000), ("fond_ville", "Ville de nuit", 3_100)),
    ("escale", "fixe", "Escale de nuit", "Le tableau des départs, dernier appel porte B27.", None,
     ("ecusson_escale", "Écusson dérive", 1_100), ("nom_escale", "Dernier appel", 1_450), ("cadre_escale", "Cadre tarmac", 2_250), ("fond_escale", "Tableau des départs", 3_500)),
    ("piste", "fixe", "Piste de nuit", "Le balisage allumé, juste avant de se poser.", None,
     ("ecusson_piste", "Écusson piste", 1_200), ("nom_piste", "Balisage", 1_600), ("cadre_neon", "Cadre balisage", 2_500), ("fond_piste", "Piste de nuit", 3_900)),
    ("lavande", "fixe", "Lavande", "La Provence au couchant, les rangs filent vers l'horizon.", None,
     ("ecusson_lavande", "Écusson brin de lavande", 1_550), ("nom_lavande", "Lavande", 2_000), ("cadre_lavande", "Couronne de lavande", 3_150), ("fond_lavande", "Champ de lavande", 4_800)),
    ("roulage", "fixe", "Roulage", "Suivez les feux verts jusqu'à la piste.", None,
     ("ecusson_roulage", "Écusson panneau", 1_700), ("nom_roulage", "Jaune taxiway", 2_250), ("cadre_roulage", "Cadre taxiway", 3_600), ("fond_roulage", "Roulage de nuit", 5_400)),
    ("orage", "fixe", "Orage", "La foudre au loin, l'avion la contourne.", None,
     ("ecusson_orage", "Écusson éclair", 1_900), ("nom_orage", "Foudre", 2_500), ("cadre_orage", "Cadre foudre", 4_000), ("fond_orage", "Ciel d'orage", 6_000)),
    ("cockpit", "fixe", "Poste de pilotage", "L'aube au-dessus des nuages, vue du cockpit.", None,
     ("ecusson_cockpit", "Écusson horizon", 2_150), ("nom_cockpit", "Instruments", 2_850), ("cadre_cockpit", "Cadre compas", 4_600), ("fond_cockpit", "Aube en croisière", 6_800)),
    ("sommets", "fixe", "Sommets", "Les crêtes enneigées à la première lumière.", None,
     ("ecusson_sommets", "Écusson montagne", 2_400), ("nom_sommets", "Neige rosée", 3_200), ("cadre_sommets", "Cadre des cimes", 5_200), ("fond_sommets", "Crêtes enneigées", 7_700)),
    ("lune", "fixe", "Clair de lune", "La pleine lune sur une mer de nuages.", None,
     ("ecusson_lune", "Écusson croissant", 2_700), ("nom_argent", "Argent", 3_600), ("cadre_argent", "Cadre argent", 5_800), ("fond_lune", "Clair de lune", 8_600)),
    ("radar", "fixe", "Radar", "Le balayage tourne, les avions avancent.", None,
     ("ecusson_radar", "Écusson radar", 3_000), ("nom_emeraude", "Émeraude", 4_000), ("cadre_radar", "Cadre radar", 6_500), ("fond_radar", "Écran radar", 9_500)),
    ("turbine", "fixe", "Réacteur", "La soufflante tourne, face à vous.", None,
     ("ecusson_turbine", "Écusson soufflante", 3_450), ("nom_turbine", "Titane", 4_500), ("cadre_turbine", "Cadre soufflante", 7_250), ("fond_turbine", "Soufflante", 10_800)),
    ("nuit", "fixe", "Nuit étoilée", "La Voie lactée vue du cockpit.", None,
     ("ecusson_nuit", "Écusson étoile", 4_000), ("nom_violet", "Violet", 5_200), ("cadre_nuit", "Cadre étoilé", 8_300), ("fond_nuit", "Nuit étoilée", 12_500)),
    ("routes", "fixe", "Routes du ciel", "Le monde la nuit, dessiné par ses aéroports.", None,
     ("ecusson_routes", "Écusson planisphère", 4_500), ("nom_routes", "Grand cercle", 5_850), ("cadre_routes", "Cadre des routes", 9_400), ("fond_routes", "Carte des routes", 14_250)),
    ("canyon", "fixe", "Canyon", "Le soleil quitte les falaises, puis la nuit s'allume.", None,
     ("ecusson_canyon", "Écusson falaise", 5_000), ("nom_canyon", "Terre rouge", 6_500), ("cadre_canyon", "Cadre des falaises", 10_500), ("fond_canyon", "Grand canyon", 16_000)),
    ("or", "fixe", "Première classe", "Tout en or. Le sommet de la boutique.", None,
     ("ecusson_or", "Ailes d'or", 9_000), ("nom_or", "Or", 12_000), ("cadre_or", "Cadre or", 18_000), ("fond_or", "Première classe", 30_000)),
    # seasons, in the order of the year
    ("nouvel_an", "saison", "Nouvel An", "Le ciel de minuit s'allume.", ("12-26", "01-10"),
     ("ecusson_nouvel_an", "Écusson feu d'artifice"), ("nom_nouvel_an", "Minuit"), ("cadre_nouvel_an", "Cadre étincelles"), ("fond_nouvel_an", "Feux de minuit")),
    ("hiver", "saison", "Hiver", "Les sapins croulent sous la neige, le lac a gelé.", ("01-07", "03-10"),
     ("ecusson_hiver", "Écusson flocon"), ("nom_hiver", "Givre"), ("cadre_hiver", "Cadre givré"), ("fond_hiver", "Lac gelé")),
    ("valentin", "saison", "Saint-Valentin", "Un cœur d'étoiles au-dessus du lac.", ("02-07", "02-20"),
     ("ecusson_valentin", "Écusson cœur"), ("nom_valentin", "Rose tendre"), ("cadre_valentin", "Cadre tressé"), ("fond_valentin", "Cœur dans le ciel")),
    ("printemps", "saison", "Printemps", "Les cerisiers en fleurs au bord du lac.", ("03-20", "05-10"),
     ("ecusson_printemps", "Écusson fleur"), ("nom_printemps", "Fleur de cerisier"), ("cadre_printemps", "Cadre en fleurs"), ("fond_printemps", "Cerisiers en fleurs")),
    ("paques", "saison", "Pâques", "Les œufs sont cachés, le lapin veille.", ("03-20", "04-26"),  # Easter falls between March 22 and April 25
     ("ecusson_paques", "Écusson œuf peint"), ("nom_paques", "Œufs peints"), ("cadre_paques", "Cadre d'osier"), ("fond_paques", "Matin de Pâques")),
    ("ete", "saison", "Été", "Le soleil se couche derrière les palmiers.", ("06-21", "08-31"),
     ("ecusson_ete", "Écusson soleil d'été"), ("nom_ete", "Turquoise"), ("cadre_ete", "Cadre soleil"), ("fond_ete", "Lagon")),
    ("tricolore", "saison", "14 Juillet", "Le défilé aérien, bleu, blanc, rouge.", ("07-07", "07-20"),
     ("ecusson_tricolore", "Écusson tricolore"), ("nom_tricolore", "Tricolore"), ("cadre_tricolore", "Cadre tricolore"), ("fond_tricolore", "Défilé aérien")),
    ("automne", "saison", "Automne", "La brume du matin sur la forêt rousse.", ("09-22", "10-20"),
     ("ecusson_automne", "Écusson feuille"), ("nom_automne", "Cuivre"), ("cadre_automne", "Cadre de feuilles"), ("fond_automne", "Forêt d'automne")),
    ("halloween", "saison", "Halloween", "Les citrouilles s'allument devant le manoir.", ("10-15", "11-05"),
     ("ecusson_halloween", "Écusson citrouille"), ("nom_halloween", "Braise"), ("cadre_halloween", "Cadre citrouilles"), ("fond_halloween", "Nuit d'Halloween")),
    ("noel", "saison", "Noël", "Le grand sapin s'illumine sous la neige.", ("12-01", "01-06"),
     ("ecusson_noel", "Écusson boule de Noël"), ("nom_noel", "Guirlande"), ("cadre_noel", "Couronne de Noël"), ("fond_noel", "Nuit de Noël")),
    # limited: whenever the Créateur likes
    ("anniversaire", "limite", "Anniversaire", "Notre emblème en or.", None,
     ("ecusson_anniversaire", "Écusson lauriers", 900), ("nom_anniversaire", "Champagne", 1_200), ("cadre_anniversaire", "Cadre de lauriers", 1_900), ("fond_anniversaire", "Emblème d'or", 3_000)),  # at the price of a season: for everyone
    ("banquise", "limite", "Banquise", "Les icebergs dans la lumière du pôle.", None,
     ("ecusson_banquise", "Écusson iceberg"), ("nom_banquise", "Glacier"), ("cadre_banquise", "Cadre de glace"), ("fond_banquise", "Icebergs")),
    ("volcan", "limite", "Volcan", "Une coulée de lave dans la nuit.", None,
     ("ecusson_volcan", "Écusson volcan"), ("nom_volcan", "Lave"), ("cadre_volcan", "Cadre de lave"), ("fond_volcan", "Éruption")),
    ("comete", "limite", "Comète", "Elle ne passe qu'une fois.", None,
     ("ecusson_comete", "Écusson comète"), ("nom_comete", "Queue de comète"), ("cadre_comete", "Cadre comète"), ("fond_comete", "Nuit de la comète")),
    ("orbite", "limite", "Orbite", "La Terre vue de tout là-haut.", None,
     ("ecusson_orbite", "Écusson planète"), ("nom_orbite", "Stratosphère"), ("cadre_orbite", "Cadre orbite"), ("fond_orbite", "Vue d'orbite")),
]
# The shop shows the permanent ones on two shelves
AVIATION = {"radar", "hublot", "escale", "finale", "piste", "horizon", "cockpit", "tour", "turbine", "routes", "roulage", "or"}
COLLECTIONS: list[dict] = [{"key": k, "group": g, "name": n, "text": t, "period": p, "shelf": ("aviation" if k in AVIATION else "paysages") if g == "fixe" else None} for k, g, n, t, p, *_ in _C]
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
    ("eclipse", "Éclipse", "Le Soleil disparaît en plein jour.",  # a limited collection, in credits, until December 2026
     ("ecusson_eclipse", "Écusson éclipse"), ("nom_eclipse", "Couronne solaire"), ("cadre_eclipse", "Cadre éclipse"), ("fond_eclipse", "Éclipse totale")),
    ("aurore", "Aurore boréale", "Les rideaux de lumière du Grand Nord.",  # paid in credits until December 2026: whoever has a piece keeps it
     ("ecusson_aurore", "Écusson aurore"), ("nom_aurore", "Aurore"), ("cadre_aurore", "Cadre aurore"), ("fond_aurore", "Aurore boréale")),
]
PRESTIGE: list[dict] = [{"key": k, "group": "prestige", "name": n, "text": t, "period": None, "shelf": None} for k, n, t, *_ in _E]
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
