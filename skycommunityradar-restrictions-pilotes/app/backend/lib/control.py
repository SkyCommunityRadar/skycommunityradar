"""Who controls what — computed by the server only, never chosen in the browser ("Prendre en charge" no longer exists).

Positions: APP, TWR, GND on an airport (opened in this order: APP, then TWR, then GND) and CTR on a centre.
Service needed by a flight depends on its phase (sol = GND, tour = TWR, approche = APP, en route = CTR).
Delegation on an airport:
  - APP alone handles APP + TWR + GND;  APP + TWR: TWR also handles GND;  APP + TWR + GND: each its own service.
  - No airport position open: the CTR whose sector contains the airport handles the three services.
En route: the APP whose zone contains the aircraft, under its ceiling (approach_for, lib/ceilings), otherwise the CTR
whose sector contains it. In flight the aircraft does not change controller at once: see lib/transfer.
"""

from datetime import datetime, timedelta
from functools import lru_cache
from math import cos, radians

from lib import airspace, ceilings, transfer
from lib.db import db
from lib.engine import arrival_taxi_open, aware, compute_position, current_distance, track_length
from lib.geo import haversine_nm

ONLINE_S = 600  # a position without sign of life (POST /atc/alive, every 30 s from any page, hidden or not) for 10 min has lost its connection
AIRPORT_ORDER = ("APP", "TWR", "GND")  # mandatory opening order
APP_RADIUS_NM = 30.0  # airports without a real approach boundary
# Positions able to provide each airport service, best first.
CHAIN = {"GND": ("GND", "TWR", "APP"), "TWR": ("TWR", "APP"), "APP": ("APP",)}

# phase -> (which airport, which service); en route has no airport.
PHASE_SERVICE = {
    "preparation": ("dep", "GND"), "repoussage": ("dep", "GND"),
    "roulage": ("dep", "GND"), "point_attente": ("dep", "TWR"), "alignement": ("dep", "TWR"), "decollage": ("dep", "TWR"),
    "en_route": (None, "CTR"), "approche": ("arr", "APP"), "atterrissage": ("arr", "TWR"),
    "roulage_arrivee": ("arr", "GND"), "parking": ("arr", "GND"), "retour_parking": ("dep", "GND"),
}


async def online_positions(now: datetime, user: dict | None = None) -> list[dict]:
    """Positions ATC ouvertes : les vraies, ou celles de l'espace fictif du formateur (lib/training)."""
    since = now - timedelta(seconds=ONLINE_S)
    await ceilings.refresh()
    return await db.atc_positions.find({"last_seen": {"$gte": since}}, {"_id": 0}).to_list(500)


# ---------- geometry ----------

def _in_ring(lat: float, lon: float, ring: list) -> bool:
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-12) + xi:
            inside = not inside
        j = i
    return inside


def _in_polygon(lat: float, lon: float, poly: list) -> bool:
    return bool(poly) and _in_ring(lat, lon, poly[0]) and not any(_in_ring(lat, lon, h) for h in poly[1:])


@lru_cache(maxsize=2)
def _by_id(kind: str) -> dict[str, dict]:
    return {f["properties"]["id"]: f for f in airspace.features(kind)}


def fir_contains(fir_id: str | None, lat: float, lon: float) -> bool:
    return zone_contains("fir", fir_id, lat, lon)


@lru_cache(maxsize=2000)
def tracon_area(tracon_id: str) -> float:
    """Relative size of an approach zone."""
    f = _by_id("tracon")[tracon_id]
    g = f["geometry"]
    total = 0.0
    for poly in [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]:
        r = poly[0]
        total += abs(sum(r[i - 1][0] * r[i][1] - r[i][0] * r[i - 1][1] for i in range(len(r)))) / 2
    return total * cos(radians((f["bbox"][0] + f["bbox"][2]) / 2))


def zone_contains(kind: str, zone_id: str | None, lat: float, lon: float) -> bool:
    f = _by_id(kind).get(zone_id or "")
    if not f:
        return False
    s, w, n, e = f["bbox"]
    if not (s <= lat <= n and w <= lon <= e):
        return False
    g = f["geometry"]
    polys = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
    return any(_in_polygon(lat, lon, p) for p in polys)


def airport_coords(icao: str) -> tuple[float, float] | None:
    from routers.airports import ref_lookup  # local import: routers depend on lib, not the other way round
    ref = ref_lookup(icao)
    return (ref[1], ref[2]) if ref else None


# ---------- responsibility ----------

def airport_controller(positions: list[dict], icao: str, service: str) -> dict | None:
    """Position providing `service` (GND/TWR/APP) at `icao`, following the delegation rules."""
    at = {p["type"]: p for p in positions if p.get("airport") == icao}
    for t in CHAIN[service]:
        if t in at:
            return at[t]
    c = airport_coords(icao)
    if c:
        for p in positions:
            if p["type"] == "CTR" and fir_contains(p.get("fir_id"), c[0], c[1]):
                return p
    return None


def service_of(f: dict) -> tuple[str | None, str]:
    phase = f["phase"] if f["phase"] != "suspendu" else (f.get("prev_phase") or "preparation")
    side, service = PHASE_SERVICE.get(phase, ("dep", "GND"))
    if phase == "parking" and f.get("returned_to_stand"):
        side = "dep"  # back at its departure stand after an interrupted take-off
    icao = f["departure"] if side == "dep" else f["arrival"] if side == "arr" else None
    return icao, service


def approach_for(f: dict, positions: list[dict], lat: float, lon: float, now: datetime, alt_ft: float = 0.0) -> dict | None:
    """The approach in charge of an aircraft en route, never above its ceiling. The real boundaries are flat and a large one can cover a smaller
    one entirely (Orly inside Roissy), so where several open zones cover the aircraft:
      1. it stays with the approach of its own airport: departure in the first half of the flight, then arrival;
      2. an aircraft only passing through goes to the smallest zone; the larger one keeps the rest, and all of it when
         it is open alone (the map always shows the whole zones);
      3. an airport without a boundary (30 NM circle) comes after every real zone.
    The order in which the frequencies were opened never matters."""
    zones, circles = [], []
    for p in positions:
        if p["type"] != "APP" or p.get("lat") is None or not ceilings.under(p, alt_ft):
            continue
        dist = haversine_nm(lat, lon, p["lat"], p["lon"])
        if p.get("tracon_id") in _by_id("tracon"):
            if zone_contains("tracon", p["tracon_id"], lat, lon):
                zones.append(((tracon_area(p["tracon_id"]), dist, p["callsign"]), p))
        elif dist <= APP_RADIUS_NM:
            circles.append(((dist, p["callsign"]), p))
    if not zones and not circles:
        return None
    ends = [f["departure"], f["arrival"]]
    if current_distance(f, now) > track_length(f, "air") / 2:
        ends.reverse()
    for icao in ends:
        for _, p in zones + circles:
            if p.get("airport") == icao:
                return p
    return min(zones or circles, key=lambda x: x[0])[1]


def by_radar(f: dict, positions: list[dict], now: datetime) -> dict | None:
    """The position the flight belongs to from its phase, its place and its altitude on the radar."""
    if f["phase"] in ("termine", "annule") or not positions:
        return None
    icao, service = service_of(f)
    pos = None
    if icao:
        p = airport_controller(positions, icao, service)
        if service != "APP" or not p or p["type"] != "APP":
            return p
        pos = compute_position(f, now)
        if ceilings.under(p, pos["alt_ft"]):
            return p
        # descent started, still above the ceiling of the arrival: with whoever has the airspace there
    pos = pos or compute_position(f, now)
    lat, lon = pos["lat"], pos["lon"]
    if app := approach_for(f, positions, lat, lon, now, pos["alt_ft"] or 0.0):
        return app
    return centre_at(positions, lat, lon)


def centre_at(positions: list[dict], lat: float, lon: float) -> dict | None:
    return next((p for p in positions if p["type"] == "CTR" and fir_contains(p.get("fir_id"), lat, lon)), None)


def wanted(f: dict, positions: list[dict], now: datetime) -> tuple[dict | None, dict | None]:
    """(who the radar would choose, the centre above when that is an approach)."""
    want = by_radar(f, positions, now)
    if not want or want["type"] != "APP" or not transfer.airborne(f):
        return want, None
    pos = compute_position(f, now)
    return want, centre_at(positions, pos["lat"], pos["lon"])


def responsible(f: dict, positions: list[dict], now: datetime) -> dict | None:
    """The one position responsible for this flight right now, or None (uncontrolled)."""
    return transfer.in_charge(f, positions, *wanted(f, positions, now))


AHEAD_MIN = (0, 3, 6, 10, 15)
AROUND_MIN = AHEAD_MIN[:4]  # … or already further along
ALT_ERROR_FT = 10000  # the simulator may be this much lower than the radar


def approaches_at(f: dict, positions: list[dict], when: datetime) -> list[dict]:
    """Every open approach around the aircraft (arrival, departure or only crossed), even when the radar shows it somewhat
    above the ceiling; at any altitude for the arrival, once the approach phase has begun."""
    pos = compute_position(f, when)
    lat, lon, alt_ft = pos["lat"], pos["lon"], pos["alt_ft"] or 0.0
    landing = f["arrival"] if "approche" in (f["phase"], f.get("prev_phase")) else None
    return [p for p in positions if p["type"] == "APP" and p.get("lat") is not None and
            (p.get("airport") == landing or ceilings.under(p, alt_ft - ALT_ERROR_FT)) and
            (zone_contains("tracon", p["tracon_id"], lat, lon) if p.get("tracon_id") in _by_id("tracon")
             else haversine_nm(lat, lon, p["lat"], p["lon"]) <= APP_RADIUS_NM)]


def pilot_entry(f: dict, positions: list[dict], now: datetime) -> list[dict]:
    """Approaches the pilot may join by saying they are at the ceiling or below: the one being entered on the radar, and
    while nobody controls the flight any approach around it (the simulator may be lower than the radar)."""
    if not transfer.airborne(f) or not (h := f.get("handoff")):
        return []
    q = transfer.question(f)
    out = [p for p in positions if q and p["callsign"] == q["to"]]
    if not responsible(f, positions, now):
        for m in AROUND_MIN:
            out += [p for p in approaches_at(f, positions, now + timedelta(minutes=m)) if p not in out]
    return [p for p in out if p["callsign"] != h.get("giver") and p["user_id"] != f["pilot_id"]]


def transfer_options(f: dict, positions: list[dict], holder: dict, now: datetime) -> list[dict | None]:
    """Who the controller in charge may give the aircraft to, most likely first: where it is or will soon be, the next
    approach directly (never forced through the centre), the centre. Always possible: None = nobody (UNICOM)."""
    out: list[dict | None] = []
    want, above = wanted(f, positions, now)
    if (q := transfer.question(f)) and q["no"]:
        want = above

    def add(p: dict | None) -> None:
        if (p is None and None not in out) or (p and p["user_id"] != holder["user_id"] and all(not q or q["callsign"] != p["callsign"] for q in out)):
            out.append(p)
    add(want)
    for m in AHEAD_MIN:
        if p := by_radar(f, positions, now + timedelta(minutes=m)):
            add(p)
    for m in AROUND_MIN:
        for p in approaches_at(f, positions, now + timedelta(minutes=m)):
            add(p)
    pos = compute_position(f, now)
    if c := centre_at(positions, pos["lat"], pos["lon"]):
        add(c)
    out = out[:4]
    if back := transfer.find(positions, ((f.get("handoff") or {}).get("done") or {}).get("from")):  # it came too early
        add(back)
    return out if None in out else [*out, None]


def covers_airport(user_positions: list[dict], icao: str) -> bool:
    """Does one of these positions control `icao` (airport position there, or the CTR of its sector)?"""
    c = None
    for p in user_positions:
        if p.get("airport") == icao:
            return True
        if p["type"] == "CTR":
            c = c or airport_coords(icao)
            if c and fir_contains(p.get("fir_id"), c[0], c[1]):
                return True
    return False


def strip_side(f: dict, now: datetime, ends: tuple[bool, bool], inside) -> str | None:
    """Section of the strip board for one zone. `ends`: does the flight leave from / arrive in it; `inside(lat, lon)`.
    A departure leaves the board with the zone; an aircraft only crossing it is there while it is inside."""
    dep, arr = ends
    pos = compute_position(f, now)
    phase = f["phase"] if f["phase"] != "suspendu" else (f.get("prev_phase") or "preparation")
    before = phase in ("preparation", "repoussage", "roulage", "point_attente", "alignement", "decollage", "retour_parking") \
        or bool(f.get("returned_to_stand"))
    if dep and before:
        return "dep"
    if arr:
        return "arr"
    if before or pos["on_ground"] or not inside(pos["lat"], pos["lon"]):
        return None  # on the ground somewhere else, or outside
    return "dep" if dep else "transit"


class Ctx:
    """Control context of one request: online positions + the requesting user."""

    def __init__(self, positions: list[dict], user: dict, now: datetime):
        self.positions, self.user, self.now = positions, user, now
        self.mine = [p for p in positions if p["user_id"] == user["id"]]

    @property
    def is_admin(self) -> bool:
        return self.user.get("role") == "admin"

    @property
    def is_controller(self) -> bool:
        """ATC réel ou profil formation ATC (instructeur)."""
        return self.user.get("role") in ("atc", "instructeur", "admin")

    def responsible(self, f: dict) -> dict | None:
        return responsible(f, self.positions, self.now)

    def can_take_back(self, f: dict) -> bool:
        return bool(self.taking(f))

    def taking(self, f: dict) -> str | None:
        """Position of this user that may take an aircraft nobody has: the one that released it, or one whose airspace it is in, or will soon be."""
        h = f.get("handoff") or {}
        if not self.mine or not self.is_controller or not transfer.airborne(f) or f["pilot_id"] == self.user["id"] or self.responsible(f):
            return None
        near = {h.get("giver")}
        for m in AROUND_MIN:
            t = self.now + timedelta(minutes=m)
            want = by_radar(f, self.positions, t)
            near |= {want and want["callsign"], *(p["callsign"] for p in approaches_at(f, self.positions, t))}
        return next((p["callsign"] for p in self.mine if p["callsign"] in near), None)

    def is_responsible(self, f: dict) -> bool:
        r = self.responsible(f)
        return bool(r and r["user_id"] == self.user["id"])

    def can_manage(self, f: dict) -> bool:
        """Status, progression, corrections: admin, or the ATC responsible for the flight right now."""
        return self.is_admin or (self.user.get("role") in ("atc", "instructeur") and self.is_responsible(f))

    def concerns_me(self, f: dict) -> bool:
        """Departs from / arrives at one of my airports (or my sector), or crosses my zone under my responsibility."""
        return self.is_responsible(f) or covers_airport(self.mine, f["departure"]) or covers_airport(self.mine, f["arrival"])

    def can_edit_strip(self, f: dict) -> bool:
        return self.is_admin or (self.user.get("role") in ("atc", "instructeur") and self.concerns_me(f))

    def pilot_can_edit_arr_rwy(self, f: dict) -> bool:
        """Vol non contrôlé : le pilote du vol choisit lui-même sa piste d'arrivée, tant qu'aucun contrôleur ne gère
        le vol en ce moment et qu'aucune position en ligne ne couvre l'aéroport d'arrivée."""
        if self.user.get("role") not in ("pilote", "formation_pilote") or f.get("pilot_id") != self.user["id"]:
            return False
        return not self.responsible(f) and not covers_airport(self.positions, f["arrival"])

    def can_taxi(self, f: dict, kind: str) -> bool:
        """Taxi routes: the controller providing the ground service of that airport (or admin). At the arrival, from the landing on."""
        if kind == "taxi_in" and not arrival_taxi_open(f):
            return False
        if self.is_admin:
            return True
        if self.user.get("role") in ("pilote", "formation_pilote"):  # vol non contrôlé : le pilote saisit son taxi
            return f.get("pilot_id") == self.user["id"] and not self.responsible(f)
        if self.user.get("role") not in ("atc", "instructeur"):
            return False
        icao = f["departure"] if kind == "taxi_out" else f["arrival"]
        g = airport_controller(self.positions, icao, "GND")
        return bool(g and g["user_id"] == self.user["id"]) or self.is_responsible(f)

    def can_gate(self, f: dict, which: str) -> bool:
        if self.is_admin:
            return True
        if self.user.get("role") not in ("atc", "instructeur"):
            return False
        return self.is_responsible(f) or covers_airport(self.mine, f["departure" if which == "dep" else "arrival"])


async def ctx_for(user: dict, now: datetime) -> Ctx:
    return Ctx(await online_positions(now, user), user, now)


# Time under control: what earns credits (lib/money, lib/badges). Nothing at the stand (preparation, parking) nor while
# the flight is suspended; in the air only while the aircraft moves (never frozen by hand or paused); on the ground at
# most GROUND_MAX_S for the whole flight, so waiting on a taxiway brings nothing more.
AIRBORNE = {"decollage", "en_route", "approche"}
ON_GROUND = {"repoussage", "roulage", "point_attente", "alignement", "atterrissage", "roulage_arrivee"}
GROUND_MAX_S = 20 * 60
CONTROL_EVERY_S = 10.0
_counted_at: datetime | None = None


def _control_step(now: datetime) -> float:
    """Seconds to add to the flights under control, once every CONTROL_EVERY_S (0 in between). A stop of the server
    adds nothing for the time it lasted."""
    global _counted_at
    before = _counted_at
    if before is not None and 0 <= (now - before).total_seconds() < CONTROL_EVERY_S:
        return 0.0
    _counted_at = now
    return 0.0 if before is None else min(max(0.0, (now - before).total_seconds()), 3 * CONTROL_EVERY_S)


async def record_controllers(now: datetime) -> None:
    """Engine tick: remembers every controller who was responsible for a flight, whose part of it is finished
    (« vols contrôlés », lib/atc_credit), and for how long each flight was under control. Nobody controls their own flight."""
    from lib import atc_credit, atc_pay, atc_time
    from lib.engine import ACTIVE, is_moving
    step = _control_step(now)
    positions = await online_positions(now)
    paid: dict[str, tuple[dict, float]] = {}  # controller -> (their first position, seconds with traffic), lib/atc_pay
    q = {} if positions else {"atc_parts.0": {"$exists": True}}  # nobody left: only the parts still in progress
    async for f in db.flights.find({"phase": {"$in": ACTIVE}, **q}, {"_id": 0}):
        r = responsible(f, positions, now)
        if part := atc_credit.advance(f, r, now):
            if not (await db.flights.update_one({"id": f["id"], "phase": f["phase"]}, {"$set": part})).matched_count:
                continue  # it has just changed (cancelled…): looked at again at the next tick
            for uid in set(part["atc_done"]) - set(f.get("atc_done") or []):
                await atc_pay.flight_done(f, uid)
                await atc_time.part_done(f["id"], uid)
        if not r:
            continue
        if r["user_id"] != f["pilot_id"] and all(t["id"] != f["id"] for t in r.get("traffic") or []):  # lib/early_close
            await db.atc_positions.update_one({"id": r["id"]}, {"$addToSet": {"traffic": {"id": f["id"], "callsign": f["callsign"]}}})
        if r["user_id"] not in (f.get("controllers") or []):
            await db.flights.update_one({"id": f["id"]}, {"$addToSet": {"controllers": r["user_id"]}})
        if f["phase"] in atc_credit.FLOWN and r["user_id"] != f["pilot_id"] and r["user_id"] not in (f.get("atc_air") or []):
            await db.flights.update_one({"id": f["id"]}, {"$addToSet": {"atc_air": r["user_id"]}})  # opinions: routers/community
        if not step or r["user_id"] == f["pilot_id"]:
            continue
        more = 0.0
        if f["phase"] in AIRBORNE and is_moving(f):
            more = step
            await db.flights.update_one({"id": f["id"]}, {"$inc": {"control_s": step, f"atc_s.{r['user_id']}": step}})
        elif f["phase"] in ON_GROUND:  # GROUND_MAX_S for the flight, and for each controller on their side
            uid = r["user_id"]
            more = max(0.0, min(step, GROUND_MAX_S - float((f.get("atc_ground_s") or {}).get(uid) or 0)))
            pilot = max(0.0, min(step, GROUND_MAX_S - float(f.get("control_ground_s") or 0)))
            if more or pilot:
                await db.flights.update_one({"id": f["id"]}, {"$inc": {"control_s": pilot, "control_ground_s": pilot, f"atc_s.{uid}": more, f"atc_ground_s.{uid}": more}})
        if more > 0:
            first = min((p for p in positions if p["user_id"] == r["user_id"]), key=lambda p: aware(p["opened_at"]), default=r)
            paid[r["user_id"]] = (first, max(more, paid.get(r["user_id"], (first, 0.0))[1]))
    await atc_pay.add_time(paid)
    # finished by its pilot within the few seconds between two looks: the parts still in progress end here
    async for f in db.flights.find({"phase": "termine", "atc_parts.0": {"$exists": True}, "returned_to_stand": {"$ne": True}}, {"_id": 0}).limit(20):
        uids = [p["uid"] for p in f["atc_parts"] if p["uid"] not in (f.get("atc_done") or [])]
        if (await db.flights.update_one({"id": f["id"], "atc_parts.0": {"$exists": True}},
                                        {"$addToSet": {"atc_done": {"$each": uids}}, "$set": {"atc_parts": []}})).modified_count:
            for uid in dict.fromkeys(uids):
                await atc_pay.flight_done(f, uid)
                await atc_time.part_done(f["id"], uid)
