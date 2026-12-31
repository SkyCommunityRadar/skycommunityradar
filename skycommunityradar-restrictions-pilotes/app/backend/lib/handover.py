"""Closing positions and the mandatory handover (relève).

A position that is closed, or whose controller lost the connection, is freed at once — the controller is never
blocked. On an airport the next position below must take it over (GND takes TWR, TWR takes APP): its controller
gets a blocking notice « Reprendre maintenant »; without an answer the takeover is automatic after 2 minutes.
"""

import json
import os
import time
import uuid
from datetime import timedelta
from functools import lru_cache
from pathlib import Path

from lib import airspace
from lib.control import AIRPORT_ORDER, ONLINE_S, airport_coords, tracon_area, zone_contains
from lib.db import db
from lib.engine import aware, utcnow
from lib.events import log_event
from lib import atc_levels, atc_pay, atc_time, atc_week, discord_bot_client, early_close

HANDOVER_S = 120
# after a restart of the site nobody has been able to give a sign of life: the open pages get this time to come back
RESTART_S = float(os.environ.get("ATC_RESTART_SECONDS", "120"))
_started, _started_at = time.monotonic(), utcnow()
FREQ_FILE = Path(__file__).resolve().parent.parent / "data" / "frequencies.json"


@lru_cache(maxsize=1)
def _freqs() -> dict[str, dict[str, str]]:
    try:
        return json.loads(FREQ_FILE.read_text())
    except FileNotFoundError:
        return {}


async def preset_frequency(icao: str, position: str) -> tuple[str | None, str | None]:
    """(frequency, source): the number corrected by an administrator first, then the OurAirports data, then a frequency
    already entered by a controller."""
    if d := await db.frequency_fixes.find_one({"key": f"{icao.upper()}_{position}"}, {"_id": 0}):
        return d["frequency"], "admin"
    return await original_frequency(icao, position)


async def original_frequency(icao: str, position: str) -> tuple[str | None, str | None]:
    f = _freqs().get(icao.upper(), {}).get(position)
    if f:
        return f, "ourairports"
    d = await db.frequencies.find_one({"key": f"{icao.upper()}_{position}"}, {"_id": 0})
    return (d["frequency"], "communaute") if d else (None, None)


async def remember_frequency(icao: str, position: str, frequency: str, user: dict) -> None:
    """A manually entered frequency is kept for the next openings (only when no published one exists)."""
    if _freqs().get(icao.upper(), {}).get(position) or await db.frequency_fixes.find_one({"key": f"{icao.upper()}_{position}"}, {"_id": 1}):
        return
    await db.frequencies.update_one({"key": f"{icao.upper()}_{position}"},
                                    {"$set": {"key": f"{icao.upper()}_{position}", "frequency": frequency,
                                              "set_by": user["display_name"], "set_at": utcnow()}}, upsert=True)


def _below(kind: str) -> tuple[str, ...]:
    return AIRPORT_ORDER[AIRPORT_ORDER.index(kind) + 1:] if kind in AIRPORT_ORDER else ()


async def close_positions(docs: list[dict], reason: str, actor: dict | None) -> list[dict]:
    """Frees the given positions immediately and opens the handovers they require. Returns the sessions paid (lib/atc_pay)."""
    paid = []
    now = utcnow()
    closing = {d["id"] for d in docs}
    # highest first (APP, TWR, GND, then CTR) so the positions below are still there to receive the handover
    docs = sorted(docs, key=lambda d: AIRPORT_ORDER.index(d["type"]) if d["type"] in AIRPORT_ORDER else 9)
    for d in docs:
        last = await db.atc_positions.find_one_and_delete({"id": d["id"]}, {"_id": 0})
        if not last:
            continue  # already closed by a concurrent request
        d = {**d, **{k: last[k] for k in ("traffic", *atc_pay.KEPT) if last.get(k)}}  # up to this second
        # opened by itself at the time of a pre-opening, and its controller never came: no activity, no session, no report
        absent = reason == "connexion" and bool(d.get("auto")) and aware(d["last_seen"]) <= aware(d["opened_at"])
        # activity on the network (lib/activity): the controller was on position until now
        if not absent:
            await db.users.update_one({"id": d["user_id"]}, {"$set": {"atc_last_active": min(now, aware(d["last_seen"]) or now)}})
        # hours of control: from the opening to the closing (connection lost: until the last sign of life)
        end = min(now, aware(d["last_seen"]) or now) if reason == "connexion" else now
        if not absent:
            excused = bool(RESTART_S) and end < _started_at  # the site itself was down
            early = await atc_pay.too_early({**d, "excused": excused}, reason, actor, now, end)
            await atc_time.record(d, end, reason, early)
            if p := await atc_pay.settle(d, reason, actor, now, early):
                paid.append(p)
            await atc_levels.add_session(d, end)
            await atc_week.opened(d, end)
        else:
            await db.preopenings.update_one({"user_id": d["user_id"], "callsign": d["callsign"], "status": "ouverte", "opened_at": d["opened_at"]},
                                            {"$set": {"status": "expiree"}})
        if reason == "connexion" and not absent:
            await db.users.update_one({"id": d["user_id"]}, {"$set": {"atc_lost": await early_close.lost(d, now, end, excused)}})
        who = actor or {"id": d["user_id"], "display_name": d["controller"], "role": "atc"}
        label = ("Fermeture de position ATC" if reason == "fermeture"
                 else "Position ATC fermée (relève : le contrôleur passe sur la position reprise)" if reason == "releve"
                 else "Position ATC fermée : contrôleur absent à l'heure de sa pré-ouverture" if absent
                 else "Position ATC libérée (connexion perdue)")
        await log_event("atc", label, who, None, d["callsign"])
        await db.atc_handovers.delete_many({"to_position_id": d["id"]})  # it can no longer take anything over

        # Synchronise fermeture côté bot Discord (suppression des salons)
        freq_id = d.get("discord_freq_id")
        if freq_id is not None:
            by_id = None
            if actor and actor.get("discord_id"):
                by_id = actor["discord_id"]
            else:
                # récupère le discord_id du contrôleur si possible
                u = await db.users.find_one({"id": d["user_id"]}, {"discord_id": 1})
                if u:
                    by_id = u.get("discord_id")
            await discord_bot_client.close_frequency(freq_id, by_discord_id=by_id)

        if not d.get("airport") or d["type"] not in AIRPORT_ORDER:
            continue
        # the next open position below, held by another controller, must take over
        since = now - timedelta(seconds=ONLINE_S)
        for t in _below(d["type"]):
            q = await db.atc_positions.find_one({"airport": d["airport"], "type": t, "last_seen": {"$gte": since},
                                                 "id": {"$nin": list(closing)}}, {"_id": 0})
            if not q:
                continue  # not open (or closing in the same batch): look further below
            if q["user_id"] != d["user_id"]:
                await db.atc_handovers.update_one(
                    {"airport": d["airport"], "position": d["type"]},
                    {"$set": {"id": str(uuid.uuid4()), "airport": d["airport"], "position": d["type"],
                              "callsign": d["callsign"], "frequency": d["frequency"],
                              "from_controller": d["controller"], "to_user_id": q["user_id"],
                              "to_position_id": q["id"],
                              "reason": "fermeture" if reason in ("fermeture", "releve") else "connexion perdue",
                              "created_at": now, "deadline": now + timedelta(seconds=HANDOVER_S)}},
                    upsert=True)
            break
    return paid


def handover_rank(h: dict) -> int:
    """One frequency per controller: when several positions wait for the same controller, the highest is taken."""
    return AIRPORT_ORDER.index(h["position"]) if h.get("position") in AIRPORT_ORDER else 9


def _codes(f: dict) -> set[str]:
    return {f["properties"]["id"].split("~")[0], *f["properties"]["prefixes"]}


@lru_cache(maxsize=1)
def _shared_tracons() -> list[dict]:
    """Zones that serve a whole region and belong to no airport in particular (Chicago « C90 », Toronto, Rome…)."""
    def owner(f: dict) -> bool:
        for code in _codes(f):
            code = code.split("_")[0].split("-")[0]
            c = airport_coords("K" + code if len(code) == 3 else code)
            if c and zone_contains("tracon", f["properties"]["id"], *c):
                return True
        return False
    return [f for f in airspace.features("tracon") if not owner(f)]


@lru_cache(maxsize=4000)
def tracon_id_for(icao: str) -> str | None:
    """Real approach boundary (SimAware TRACON) of an airport: its own, else the regional one it is in. None (30 NM
    circle) when there is none, or when the one found does not even contain the airport (a partial sector)."""
    c = airport_coords(icao)
    if not c:
        return None
    every = [f for f in airspace.features("tracon") if not f["properties"]["name"].endswith("Information")]
    named = [f for f in every if any(code.startswith(icao + "-") for code in _codes(f))]  # « LFST-RW »
    for group in ([f for f in every if icao in _codes(f)], [f for f in every if icao[1:] in _codes(f)],
                  [f for f in named if "Approach" in f["properties"]["name"]], named, _shared_tracons()):
        if ids := [f["properties"]["id"] for f in group if zone_contains("tracon", f["properties"]["id"], *c)]:
            return max(ids, key=tracon_area)  # « Approach » rather than its final « Arrival » sector
    return None


async def accept_handover(h: dict, automatic: bool) -> dict | None:
    """The receiving controller moves to the position taken over: his previous frequency is closed (one frequency
    at a time, as on Discord) and the new one keeps its real approach boundary."""
    if not await db.atc_handovers.find_one_and_delete({"id": h["id"]}):
        return None
    now = utcnow()
    since = now - timedelta(seconds=ONLINE_S)
    if await db.atc_positions.find_one({"callsign": h["callsign"], "last_seen": {"$gte": since}}, {"_id": 1}):
        return None  # someone reopened it meanwhile
    holder = await db.atc_positions.find_one({"id": h["to_position_id"], "last_seen": {"$gte": since}}, {"_id": 0})
    if not holder:
        return None
    doc = {**{k: holder[k] for k in ("user_id", "controller", "airport", "lat", "lon")},
           "id": str(uuid.uuid4()), "callsign": h["callsign"], "type": h["position"], "frequency": h["frequency"],
           "radius_nm": {"APP": 30.0, "TWR": 8.0, "GND": 3.0}.get(h["position"], 0.0), "fir_id": None,
           "tracon_id": tracon_id_for(h["airport"]) if h["position"] == "APP" else None,
           "languages": holder.get("languages"), "opened_at": now, "last_seen": now,
           "since": holder.get("since") or holder["opened_at"], "traffic": holder.get("traffic") or [], "mine": now, "held": atc_time.start_of(holder), **atc_pay.carried(holder)}
    u = await db.users.find_one({"id": holder["user_id"]}, {"_id": 0, "id": 1, "display_name": 1, "discord_id": 1})
    actor = {"id": holder["user_id"], "display_name": holder["controller"], "role": "atc",
             "discord_id": (u or {}).get("discord_id")}
    # 1) the previous frequency is closed first (Discord: one frequency per controller); the position below it, if
    #    held by someone else, is offered to them in turn.
    await close_positions([holder], "releve", actor)
    # 2) the position taken over is opened on Discord like a normal opening
    if actor["discord_id"]:
        bot_freq = await discord_bot_client.open_frequency(
            atc_discord_id=actor["discord_id"], icao=h["airport"], position=h["position"],
            frequency_mhz=str(h["frequency"]), languages=holder.get("languages") or "🇫🇷 FR")
        if bot_freq and bot_freq.get("id") is not None:
            doc["discord_freq_id"] = bot_freq["id"]
    await db.atc_positions.insert_one(dict(doc))
    await log_event("atc", "Relève automatique (2 min)" if automatic else "Relève : position reprise",
                    {"id": holder["user_id"], "display_name": holder["controller"], "role": "atc"}, None,
                    f"{holder['callsign']} reprend {h['callsign']}")
    return doc


async def process(now=None) -> None:
    """Background (engine tick): positions without heartbeat are freed, expired handovers are applied."""
    now = now or utcnow()
    stale = await db.atc_positions.find({"last_seen": {"$lt": now - timedelta(seconds=ONLINE_S)}},
                                        {"_id": 0}).to_list(200)
    if stale and time.monotonic() - _started >= RESTART_S:
        await close_positions(stale, "connexion", None)
    await early_close.sweep(now)
    due = await db.atc_handovers.find({"deadline": {"$lte": now}}, {"_id": 0}).to_list(100)
    for h in sorted(due, key=handover_rank):  # highest position first (APP before TWR before GND)
        await accept_handover(h, automatic=True)
    # handovers whose position was reopened by someone else are pointless
    async for h in db.atc_handovers.find({}, {"_id": 0}):
        if await db.atc_positions.find_one({"callsign": h["callsign"]}, {"_id": 1}):
            await db.atc_handovers.delete_one({"id": h["id"]})


def handover_out(h: dict) -> dict:
    return {**{k: h[k] for k in ("id", "airport", "position", "callsign", "frequency", "from_controller", "reason")},
            "created_at": aware(h["created_at"]), "deadline": aware(h["deadline"])}