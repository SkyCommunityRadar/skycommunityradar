"""Badges of the members (profile): won from what the server recorded, never from what a member types.

They are kept in users.badges {key: date won}: a badge that was won stays, even if a flight is deleted later or a
rating goes down. The flights are the controlled ones (lib/hours.counts), for the badge and for its credits alike. Training flights never count (they live in another space, see lib/db)."""

import logging
import re
import uuid
from datetime import datetime, timedelta

from lib import atc_time, economy, shop
from lib.atc_levels import controlled_ids, settings as atc_settings
from lib.control import airport_coords
from lib.db import db, real_db, world
from lib.engine import aware, utcnow
from lib.hours import PROJECTION, counted_hours, counts

logger = logging.getLogger(__name__)

ATC_KINDS = {"GND", "TWR", "APP", "CTR"}
HEAVY = re.compile(r"^(A30|A310|A33|A34|A35|A38|A3ST|A124|A225|B74|B76|B77|B78|BLCF|MD11|DC10|IL86|IL96|L101|C17|C5M)")

# key, side (pilote / atc / tous / compagnie), name, what to do, how many
CATALOGUE: list[tuple[str, str, str, str, int]] = [
    ("premier_vol", "pilote", "Premier vol", "Terminer un premier vol contrôlé", 1),
    ("equipage", "pilote", "Équipage régulier", "Terminer 10 vols contrôlés", 10),
    ("pilier", "pilote", "Pilier de l'escadre", "Terminer 50 vols contrôlés", 50),
    ("centurion", "pilote", "Centurion", "Terminer 100 vols contrôlés", 100),
    ("hexagone", "pilote", "Tour de l'Hexagone", "Se poser sur 10 aéroports français en vol contrôlé", 10),
    ("globe", "pilote", "Globe-trotter", "Se poser dans 10 pays en vol contrôlé", 10),
    ("long_courrier", "pilote", "Long-courrier", "Faire un vol contrôlé de 3000 NM ou plus", 1),
    ("gros_porteur", "pilote", "Gros porteur", "Faire un vol contrôlé sur A330, A350, B747, B777, B787…", 1),
    ("flotte", "pilote", "Toute la flotte", "Faire des vols contrôlés sur 5 avions différents", 5),
    ("nuit", "pilote", "Vol de nuit", "Décoller entre 22 h et 5 h UTC, en vol contrôlé", 1),
    ("bien_guide", "pilote", "Bien guidé", "Voler avec 5 contrôleurs différents", 5),
    ("remise_gaz", "pilote", "Deuxième essai", "Terminer un vol contrôlé après une remise de gaz", 1),
    ("tour_monde", "pilote", "Tour du monde", "Se poser sur 6 continents en vol contrôlé", 6),
    ("hubs", "pilote", "Habitué des hubs", "Se poser sur 10 grands aéroports en vol contrôlé", 10),
    ("aller_retour", "pilote", "Aller-retour", "Revenir à son point de départ en moins de 24 h, en vols contrôlés", 1),
    ("atlantique", "pilote", "Transatlantique", "Traverser l'Atlantique en vol contrôlé", 1),
    ("premier_contact", "atc", "Premier contact", "Contrôler un premier vol", 1),
    ("aiguilleur", "atc", "Aiguilleur du ciel", "Contrôler 25 vols", 25),
    ("maitre_ciel", "atc", "Maître du ciel", "Contrôler 100 vols", 100),
    ("fidele", "atc", "Fidèle au poste", "Passer 25 heures en contrôle", 25),
    ("polyvalent", "atc", "Sur tous les fronts", "Ouvrir un sol, une tour, une approche et un centre", 4),
    ("anglais", "atc", "English only", "Tenir une fréquence uniquement en anglais", 1),
    ("accent", "atc", "Comme un local", "Tenir une fréquence en anglais dans un pays anglophone", 1),
    ("frontieres", "atc", "Sans frontières", "Tenir une fréquence dans 5 pays", 5),
    ("continents", "atc", "Les six continents", "Tenir une fréquence sur 6 continents", 6),
    ("cour_grands", "atc", "Dans la cour des grands", "Tenir une fréquence sur un grand aéroport", 1),
    ("veilleur", "atc", "Veilleur de nuit", "Tenir une fréquence entre 22 h et 5 h UTC", 1),
    ("habitue", "atc", "Pilier de la fréquence", "Tenir 50 fois une fréquence", 50),
    ("remise_gaz_atc", "atc", "On recommence", "Contrôler une remise de gaz", 1),
    ("heure_pointe", "atc", "Heure de pointe", "Contrôler 8 vols en une seule session", 8),
    ("marathon", "atc", "Longue haleine", "Tenir une fréquence pendant 3 h", 1),
    ("releve", "atc", "Passage de relais", "Prendre la relève d'un contrôleur", 1),
    ("apprecie", "tous", "Très apprécié", "Garder 4,5/5 ou plus avec au moins 5 avis", 5),
    ("bon_conseil", "tous", "Bon conseil", "Donner 10 avis publiés", 10),
    ("double_casquette", "tous", "Double casquette", "Terminer 5 vols contrôlés et en contrôler 5", 5),
    ("rendez_vous", "tous", "Au rendez-vous", "Participer à un événement", 1),
    ("premiere_mission", "compagnie", "Première mission", "Terminer un vol contrôlé pour une compagnie", 1),
    ("fidele_maison", "compagnie", "Fidèle à la maison", "Terminer 25 vols contrôlés pour une compagnie", 25),
    ("galons", "compagnie", "Galons de commandant", "Voler 50 heures contrôlées pour la même compagnie", 50),
    ("anciennete", "compagnie", "Pilier de la maison", "Rester 90 jours dans la même compagnie", 90),
    ("recompense", "compagnie", "Bien joué", "Recevoir une prime de son CEO", 1),
    ("collection", "compagnie", "Collectionneur", "Avoir 5 articles de la boutique", 5),
]
BY_KEY = {c[0]: c for c in CATALOGUE}
# Some badges also bring credits, once: the amounts are in lib/economy ("badges", "company_badges"). What was really
# received is kept in `badges_gain`, so that a later change of the amounts does not rewrite the past.


def _gift(doc: dict, key: str, part: str, cfg: dict | None = None) -> int:
    """Credits received for a badge already paid, otherwise what it brings today (without `cfg`: nothing, for a badge won
    but never paid)."""
    start = economy.DEFAULTS[part].get(key, 0)
    if key in (doc.get("badges_paid") or []):
        return (doc.get("badges_gain") or {}).get(key, start)
    return cfg[part].get(key, 0) if cfg else 0


_ONE_LETTER = {"K": "US", "C": "CA", "Y": "AU"}
_TWO_LETTERS = {"PA": "US", "PF": "US", "PG": "US", "PH": "US", "PO": "US", "PP": "US", "ET": "ED", "GC": "LE", "GE": "LE",
                "SD": "SB", "SI": "SB", "SJ": "SB", "SN": "SB", "SS": "SB", "SW": "SB", "RO": "RJ", "VE": "VI", "VA": "VI",
                "VO": "VI", "WI": "WA", "WQ": "WA", "WR": "WA", "TJ": "US"}


def country(icao: str) -> str | None:
    """Country of an airport from the first letters of its ICAO code (same key = same country)."""
    c = (icao or "").upper()
    if not re.fullmatch(r"[A-Z]{4}", c):
        return None
    if c[0] in _ONE_LETTER:
        return _ONE_LETTER[c[0]]
    p = c[:2]
    if p[0] == "Z" and p not in ("ZK", "ZM"):
        return "ZZ"  # China
    if p[0] == "U" and p not in ("UA", "UB", "UC", "UD", "UG", "UK", "UM", "UT"):
        return "UU"  # Russia
    return _TWO_LETTERS.get(p, p)


ENGLISH = {"EG", "EI", "US", "CA", "AU", "NZ", "FA", "MK", "MY", "TB"}  # United Kingdom, Ireland, United States, Canada, Australia, New Zealand, South Africa, Jamaica, Bahamas, Barbados
_EUROPE = {"BI", "BK", "UK", "UL", "UM", "UR", "UU", "UW"}  # the other B are Greenland, the other U are in Asia
_ISTANBUL = {"LTBA", "LTFM"}


def continent(icao: str) -> str | None:
    """One of the six: AF, AS, EU, NA, OC, SA. Antarctica does not count (asked by the user); its bases have the codes of other countries: their latitude tells."""
    c = (icao or "").upper()
    if not re.fullmatch(r"[A-Z]{4}", c):
        return None
    where = airport_coords(c)
    if where and where[0] < -60:
        return None
    p = c[:2]
    if c[0] in "BU":
        return "EU" if p in _EUROPE else "NA" if c[0] == "B" else "AS"
    if c[0] == "P":
        return "NA" if p in ("PA", "PF", "PO", "PP") else "OC"
    if c[0] == "L":
        return "AS" if p in ("LL", "LV", "LT") and c not in _ISTANBUL else "EU"
    return next((name for name, letters in {"EU": "E", "AF": "DFGH", "AS": "ORVWZ", "NA": "CKMT", "SA": "S", "OC": "ANY"}.items() if c[0] in letters), None)


def round_trips(flights: list[dict]) -> int:
    """There and back within 24 hours, from the first departure to the last arrival."""
    last, n = {}, 0
    for f in sorted(flights, key=lambda f: aware(f["block_off_at"])):
        way = (f["departure"], f["arrival"])
        out = last.get(way[::-1])
        if out and way[0] != way[1] and aware(out["block_on_at"]) <= aware(f["block_off_at"]) \
                and aware(f["block_on_at"]) - aware(out["block_off_at"]) <= timedelta(hours=24):
            n += 1
        last[way] = f
    return n


def crosses_atlantic(f: dict) -> bool:
    a, b = continent(f["departure"]), continent(f["arrival"])
    return (a in ("EU", "AF") and b in ("NA", "SA")) or (a in ("NA", "SA") and b in ("EU", "AF"))


async def sessions_of(user_id: str, controlled: set[str]) -> list[dict]:
    """The sessions of at least 1 hour (lib/atc_levels) with at least one flight really controlled (lib/atc_credit),
    perhaps finished after the closing. The older sessions do not say which flights they had: an aircraft of somebody
    else is enough."""
    return [r async for r in db.atc_sessions.find({"user_id": user_id}, {"_id": 0}) if "flights" not in r or controlled & set(r["flights"])]


async def attended(user_id: str, flights: list[dict], rows: list[dict]) -> int:
    """Community events (lib/meetings) the member signed up for, and where they really flew or controlled: at one of its
    airports, at some point between its start and its end."""
    ids = await db.event_signups.distinct("event_id", {"user_id": user_id})
    if not ids:
        return 0
    there = [({f["departure"], f["arrival"]}, f["block_off_at"], f["block_on_at"]) for f in flights]
    there += [({r["callsign"].split("_")[0]}, r["start"], r["end"]) for r in rows]
    return sum([any(places & set(e["airports"]) and aware(a) <= aware(e["end"]) and aware(b) >= aware(e["start"]) for places, a, b in there)
                async for e in db.community_events.find({"id": {"$in": ids}, "status": "active"}, {"_id": 0, "airports": 1, "start": 1, "end": 1})])


def held(rows: list[dict], big: set[str]) -> dict[str, int]:
    """Progress of the badges « Tenir une fréquence », from `sessions_of`. The language is the one chosen at the opening."""
    places = [(r, r["callsign"].split("_")[0]) for r in rows]
    english = [icao for r, icao in places if set(re.findall(r"[A-Z]{2}", r.get("languages") or "")) == {"EN"}]
    return {
        "anglais": len(english),
        "accent": sum(1 for icao in english if country(icao) in ENGLISH and continent(icao)),
        "frontieres": len({c for _, icao in places if (c := country(icao))}),
        "continents": len({c for _, icao in places if (c := continent(icao))}),
        "cour_grands": sum(1 for r, icao in places if icao in big and not r["callsign"].endswith("_CTR")),
        "veilleur": sum(1 for r, _ in places if any(h >= 22 or h < 5 for h in (aware(r["start"]).hour, aware(r["end"]).hour))),
        "habitue": len(rows),
        "marathon": sum(1 for r in rows if r["end"] - r["start"] >= timedelta(hours=3)),
    }


async def progress(u: dict) -> dict[str, int]:
    """How far the member is for each badge."""
    uid = u["id"]
    flights = await db.flights.find(
        {"pilot_id": uid, "phase": "termine", "training": {"$ne": True}, "returned_to_stand": {"$ne": True},
         "block_off_at": {"$ne": None}, "block_on_at": {"$ne": None}},
        {"_id": 0, "id": 1, "aircraft_type": 1, "departure": 1, "arrival": 1, "company_id": 1,
         "atc_done": 1, **PROJECTION}).to_list(5000)
    flights = [f for f in flights if counts(f)]
    ids = [f["id"] for f in flights]

    def night(f: dict) -> bool:
        h = aware(f.get("takeoff_at") or f["block_off_at"]).hour
        return h >= 22 or h < 5

    landed = {f["arrival"] for f in flights}
    controlled = await controlled_ids(uid)
    big, rows = (await atc_settings())["big"], await sessions_of(uid, controlled)
    kinds = set()
    async for e in db.events.find({"actor_id": uid, "label": "Ouverture de position ATC"}, {"_id": 0, "details": 1}):
        kinds.add(((e.get("details") or "").split(" ")[0]).rsplit("_", 1)[-1])
    rounds = set(await db.flights.distinct("id", {"go_around_atc": uid}))
    rounds |= set(await db.events.distinct("flight_id", {"actor_id": uid, "actor_role": "atc", "label": "Remise de gaz"}))  # before it was written on the flight
    paid_flights = [len(r.get("flights") or []) async for r in db.company_money.find({"user_id": uid, "kind": "controle"}, {"_id": 0, "flights": 1})]
    ratings = [r["rating"] async for r in db.reviews.find({"target_id": uid, "status": "accepted"}, {"_id": 0, "rating": 1})]
    n = len(flights)
    # those who controlled their part of the flight (lib/atc_credit); before that was recorded, those responsible for it
    guides = {c for f in flights for c in (f["atc_done"] if f.get("atc_done") is not None else f.get("controllers") or [])} - {uid}
    hours: dict[str, float] = {}  # flown for each company
    for f in flights:
        if c := f.get("company_id"):
            hours[c] = hours.get(c, 0.0) + counted_hours(f)
    missions = sum(1 for f in flights if f.get("company_id"))
    stays = [((aware(m.get("left_at")) or utcnow()) - aware(m["joined_at"])).days async for m in
             db.company_members.find({"user_id": uid}, {"_id": 0, "joined_at": 1, "left_at": 1})]
    return {
        "premiere_mission": missions, "fidele_maison": missions, "galons": int(max(hours.values(), default=0)),
        "anciennete": max(stays, default=0),
        "recompense": await db.company_money.count_documents({"user_id": uid, "kind": "prime"}, limit=1),
        "collection": len(set(u.get("items") or []) - {i[0] for i in shop.PRESTIGE_ITEMS}),  # not what euros buy
        "premier_vol": n, "equipage": n, "pilier": n, "centurion": n, "bien_guide": len(guides),
        "hexagone": sum(1 for a in landed if country(a) == "LF"),
        "globe": len({c for a in landed if (c := country(a))}),
        "tour_monde": len({c for a in landed if (c := continent(a))}), "hubs": len(landed & big),
        "aller_retour": round_trips(flights), "atlantique": sum(map(crosses_atlantic, flights)),
        "long_courrier": sum(1 for f in flights if float((f.get("route") or [{}])[-1].get("cum_nm") or 0) >= 3000),
        "gros_porteur": sum(1 for f in flights if HEAVY.match((f.get("aircraft_type") or "").upper())),
        "flotte": len({(f.get("aircraft_type") or "").upper() for f in flights} - {""}),
        "nuit": sum(1 for f in flights if night(f)),
        "remise_gaz": len(await db.events.distinct("flight_id", {"flight_id": {"$in": ids}, "label": "Remise de gaz"})) if ids else 0,
        "premier_contact": len(controlled), "aiguilleur": len(controlled), "maitre_ciel": len(controlled),
        "fidele": int((await atc_time.hours(uid)).get(uid, 0)),
        "polyvalent": len(kinds & ATC_KINDS), **held(rows, big),
        "releve": await db.events.count_documents({"actor_id": uid, "label": "Relève : position reprise"}, limit=1),
        "remise_gaz_atc": len(rounds & controlled), "heure_pointe": max(paid_flights, default=0),
        "double_casquette": min(n, len(controlled)), "rendez_vous": await attended(uid, flights, rows),
        "apprecie": min(len(ratings), 5 if ratings and sum(ratings) / len(ratings) >= 4.5 else 4),
        "bon_conseil": await db.reviews.count_documents({"author_id": uid, "status": "accepted"}),
    }


async def award(u: dict) -> tuple[dict[str, datetime], dict[str, int]]:
    """Writes down the badges just won, and pays them. Returns every badge of the member, and the progress."""
    done = await progress(u)
    first = "badges" not in u  # first time: everything already deserved is given at once
    have = dict(u.get("badges") or {})
    now = utcnow()
    now = now.replace(microsecond=now.microsecond // 1000 * 1000)  # as the database keeps it
    new = {k: now for k, _, _, _, goal in CATALOGUE if k not in have and done[k] >= goal}
    if first:
        await db.users.update_one({"id": u["id"], "badges": {"$exists": False}}, {"$set": {"badges": new}})
    elif new:
        for k in new:  # one by one: a badge won a moment ago by another request keeps its date
            await db.users.update_one({"id": u["id"], f"badges.{k}": {"$exists": False}}, {"$set": {f"badges.{k}": now}})
    won = {**new, **have}
    gifts = (await economy.settings())["badges"]
    for k in won.keys() & gifts.keys() - set(u.get("badges_paid") or []):
        if not gifts[k] or done[k] < BY_KEY[k][4]:
            continue
        # the mark and the money in one single step: a badge never pays twice
        r = await db.users.update_one({"id": u["id"], f"badges.{k}": {"$exists": True}, "badges_paid": {"$ne": k}},
                                      {"$push": {"badges_paid": k}, "$set": {f"badges_gain.{k}": gifts[k]}, "$inc": {"wallet": gifts[k]}})
        if r.modified_count:
            await db.company_money.insert_one({"id": str(uuid.uuid4()), "company_id": None, "kind": "badge", "cash": 0, "at": now,
                                               "user_id": u["id"], "pay": gifts[k], "detail": BY_KEY[k][2]})
    return won, done


_FIELDS = {"_id": 0, "id": 1, "badges": 1, "badges_paid": 1, "badges_gain": 1, "items": 1}


async def award_id(user_id: str) -> None:
    if world() is None and (u := await db.users.find_one({"id": user_id}, _FIELDS)):
        await award(u)


async def sweep(since: datetime, everyone: bool) -> None:
    """Called by the engine: members whose flight has just ended (pilot and controllers) or whose review has just been
    published; from time to time (`everyone`), controllers on position and members never looked at yet."""
    ids: set[str] = set()
    async for f in db.flights.find({"phase": "termine", "updated_at": {"$gte": since}}, {"_id": 0, "pilot_id": 1, "controllers": 1}):
        ids |= {f["pilot_id"], *(f.get("controllers") or [])}
    async for r in db.reviews.find({"status": "accepted", "decided_at": {"$gte": since}}, {"_id": 0, "author_id": 1, "target_id": 1}):
        ids |= {r["author_id"], r["target_id"]}
    ids |= set(await db.atc_sessions.distinct("user_id", {"end": {"$gte": since}}))  # a frequency has just closed
    if everyone:
        ids |= set(await db.atc_positions.distinct("user_id", {}))
        ids |= {u["id"] async for u in db.users.find({"badges": {"$exists": False}}, {"_id": 0, "id": 1}).limit(50)}
    async for u in db.users.find({"id": {"$in": list(ids)}}, _FIELDS):
        await award(u)


async def wall(u: dict) -> list[dict]:
    """Every badge, for the profile: the ones won with their date, the others with the progress."""
    have, done = await award(u)
    cfg = await economy.settings()
    u = await db.users.find_one({"id": u["id"]}, {"_id": 0, "badges_paid": 1, "badges_gain": 1}) or u  # just paid, perhaps
    return [{"key": k, "side": side, "name": name, "what": what, "goal": goal, "value": min(done[k], goal),
             "at": aware(have.get(k)), "reward": _gift(u, k, "badges", None if k in have else cfg)} for k, side, name, what, goal in CATALOGUE]


def notifications(user: dict) -> list[dict]:
    """Bell: the badges won in the last 30 days (those won together make one line)."""
    since, groups = utcnow() - timedelta(days=30), {}
    for k, at in (user.get("badges") or {}).items():
        if k in BY_KEY and aware(at) >= since:
            groups.setdefault(aware(at), []).append(k)
    seen = aware(user.get("badges_seen_at"))
    out = []
    for at, keys in groups.items():
        rows = [c for c in CATALOGUE if c[0] in keys]
        out.append({"id": f"badge-{int(at.timestamp() * 1000)}", "kind": "badge",
                    "title": "Nouveau badge gagné" if len(rows) == 1 else f"{len(rows)} badges gagnés",
                    "body": f"{rows[0][2]} - {rows[0][3]}" if len(rows) == 1 else " · ".join(c[2] for c in rows),
                    "badges": [{"key": c[0], "side": c[1], "name": c[2], "what": c[3], "reward": _gift(user, c[0], "badges")} for c in rows],
                    "fresh": not seen or at > seen, "at": at, "href": "/profile"})
    return out


# ---------- badges won by a whole company ----------

# key, name, what to do, how many
COMPANY: list[tuple[str, str, str, int]] = [
    ("envol", "Premier envol", "Terminer un premier vol contrôlé", 1),
    ("cent_vols", "Cent vols", "Terminer 100 vols contrôlés", 100),
    ("cinq_cents_heures", "Cinq cents heures", "Voler 500 heures contrôlées, tous pilotes confondus", 500),
    ("equipe", "Équipe au complet", "Réunir 10 pilotes", 10),
    ("petite_flotte", "Belle flotte", "Avoir 5 avions", 5),
    ("grande_flotte", "Grande flotte", "Avoir 20 avions", 20),
    ("reseau", "Réseau mondial", "Se poser dans 10 pays en vol contrôlé", 10),
    ("ligne_longue", "Ligne long-courrier", "Faire un vol contrôlé de 3000 NM ou plus", 1),
]


async def _company_progress(company_id: str) -> dict[str, int]:
    flights = [f async for f in db.flights.find({"company_id": company_id, "phase": "termine"}, {"_id": 0, "arrival": 1, **PROJECTION})
               if counts(f)]
    fleet = await db.company_aircraft.count_documents({"company_id": company_id, "active": True})
    return {"envol": len(flights), "cent_vols": len(flights), "cinq_cents_heures": int(sum(map(counted_hours, flights))),
            "equipe": await db.company_members.count_documents({"company_id": company_id, "active": True}),
            "petite_flotte": fleet, "grande_flotte": fleet,
            "reseau": len({x for f in flights if (x := country(f["arrival"]))}),
            "ligne_longue": sum(1 for f in flights if float((f.get("route") or [{}])[-1].get("cum_nm") or 0) >= 3000)}


async def award_company(company_id: str) -> list[dict]:
    """Same principle as the badges of a member: a badge that was won stays. Returns the wall of the company."""
    c = await db.companies.find_one({"id": company_id}, {"_id": 0, "badges": 1, "badges_paid": 1, "badges_gain": 1})
    if c is None:
        return []
    done = await _company_progress(company_id)
    goals = {k: goal for k, _, _, goal in COMPANY}
    have = dict(c.get("badges") or {})
    now = utcnow()
    for k, _, _, goal in COMPANY:
        if k not in have and done[k] >= goal:
            have[k] = now
            await db.companies.update_one({"id": company_id, f"badges.{k}": {"$exists": False}}, {"$set": {f"badges.{k}": now}})
    cfg = await economy.settings()
    for k in have.keys() & cfg["company_badges"].keys() - set(c.get("badges_paid") or []):
        gift = cfg["company_badges"][k]
        if not gift or done[k] < goals[k]:
            continue
        r = await db.companies.update_one({"id": company_id, "badges_paid": {"$ne": k}}, {"$push": {"badges_paid": k}, "$set": {f"badges_gain.{k}": gift}, "$inc": {"cash": gift}})
        if r.modified_count:
            await db.company_money.insert_one({"id": str(uuid.uuid4()), "company_id": company_id, "kind": "badge", "cash": gift, "at": now,
                                               "detail": next(b[1] for b in COMPANY if b[0] == k)})
    c = await db.companies.find_one({"id": company_id}, {"_id": 0, "badges_paid": 1, "badges_gain": 1}) or c
    return [{"key": k, "side": "compagnie", "name": name, "what": what, "goal": goal, "value": min(done[k], goal), "at": aware(have.get(k)),
             "reward": _gift(c, k, "company_badges", None if k in have else cfg)} for k, name, what, goal in COMPANY]


# ---------- once: badges given without a controller ----------

FLOWN = ("equipage", "pilier", "centurion", "bien_guide", "hexagone", "globe", "tour_monde", "hubs", "premiere_mission", "fidele_maison")
COMPANY_FLOWN = ("envol", "cent_vols", "reseau")


async def take_back() -> None:
    """Once: these badges were first given for flights without a controller, and only their credits waited for one. The badge
    now asks for the same flights: whoever has not flown them yet has it to win again. A badge that was paid stays, and what
    is taken back is kept in `badges_before`."""
    if await real_db.settings.find_one({"_id": "badges_controlled_only"}, {"_id": 1}):
        return
    total = {"members": 0, "companies": 0}
    for name, table, keys, far in (("members", real_db.users, FLOWN, progress), ("companies", real_db.companies, COMPANY_FLOWN, lambda c: _company_progress(c["id"]))):
        goals = {k: BY_KEY[k][4] for k in FLOWN} if name == "members" else {k: goal for k, _, _, goal in COMPANY}
        for doc in await table.find({"$or": [{f"badges.{k}": {"$exists": True}} for k in keys]}, _FIELDS).to_list(None):
            unpaid = [k for k in keys if k in doc["badges"] and k not in (doc.get("badges_paid") or [])]
            if not unpaid:
                continue
            try:
                done = await far(doc)
            except Exception:  # noqa: BLE001 - one strange account must not stop the site from starting
                logger.exception("badges_controlled_only %s", doc["id"])
                continue
            if lost := [k for k in unpaid if done[k] < goals[k]]:
                await table.update_one({"id": doc["id"]}, {"$rename": {f"badges.{k}": f"badges_before.{k}" for k in lost}})
                total[name] += 1
    await real_db.settings.update_one({"_id": "badges_controlled_only"}, {"$set": {"at": utcnow(), **total}}, upsert=True)
