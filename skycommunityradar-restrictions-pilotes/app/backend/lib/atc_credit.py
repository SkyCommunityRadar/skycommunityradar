"""« Vols contrôlés »: each controller is judged on their own part of the flight, not on what the pilot does afterwards.

  - departure: the aircraft has taken off and left the airspace of the controller;
  - crossing: it has entered their airspace, then left it;
  - arrival: it is at its stand, whether or not the pilot presses « Terminer le vol ».
A flight cancelled before that does not count. A controller who closes their frequency on the way keeps their part: it
is judged in the same way, from where the aircraft goes. At the stand only (nothing has moved yet), there is no part.

Stored in the flight: `atc_parts`, the parts in progress (the position held, `seen`: the aircraft really was in that
airspace, `arr`: arrival), and `atc_done`, the controllers whose part is finished. A flight that has no `atc_done` was
controlled before this rule: it counts once finished, as before (lib/atc_levels.controlled_ids)."""

from datetime import datetime

from lib.control import AIRBORNE, ON_GROUND, by_radar

AIR = ("en_route", "approche")
ARRIVAL = ("approche", "atterrissage", "roulage_arrivee")
FLOWN = ("decollage", "en_route", "approche", "atterrissage", "roulage_arrivee", "parking")  # from the take-off on
KEYS = ("callsign", "type", "airport", "lat", "lon", "tracon_id", "fir_id")


def at_stand(f: dict) -> bool:
    return f["phase"] == "parking" and not f.get("returned_to_stand")


def _left(f: dict, part: dict, holder: dict | None, inside: bool) -> bool:
    """The aircraft, in flight, is no longer in the airspace of this part."""
    if f["phase"] not in AIR or part["arr"] or not part["seen"]:
        return False
    if part["type"] == "CTR" and holder and holder["type"] == "APP" and holder["user_id"] != part["uid"]:
        return True  # a centre covers the approaches too: its part ends when one of them takes the aircraft
    return not inside


def advance(f: dict, holder: dict | None, now: datetime) -> dict | None:
    """What changes in the flight, from its present controller (None: nobody). None when nothing does."""
    if f.get("atc_done") is None and f.get("controllers"):
        return None  # already controlled before this rule
    done, parts = list(f.get("atc_done") or []), [dict(p) for p in f.get("atc_parts") or []]
    moving = f["phase"] in AIRBORNE or f["phase"] in ON_GROUND
    if holder and moving and holder["user_id"] != f["pilot_id"] and holder["user_id"] not in done \
            and not any(p["uid"] == holder["user_id"] and p["callsign"] == holder["callsign"] for p in parts):
        parts.append({"uid": holder["user_id"], **{k: holder.get(k) for k in KEYS}, "seen": False,
                      "arr": bool(holder.get("airport")) and holder.get("airport") == f["arrival"]
                      and (f["departure"] != f["arrival"] or f["phase"] in ARRIVAL)})
    if at_stand(f):
        done += [p["uid"] for p in parts]
    elif moving:
        for p in parts:
            inside = by_radar(f, [{**p, "user_id": p["uid"]}], now) is not None
            if _left(f, p, holder, inside):
                done.append(p["uid"])
            p["seen"] = p["seen"] or inside
    done = list(dict.fromkeys(done))
    parts = [p for p in parts if p["uid"] not in done]
    if holder is None and f.get("atc_done") is None:
        return None  # nobody has controlled it yet
    if done == f.get("atc_done") and parts == (f.get("atc_parts") or []):
        return None
    return {"atc_done": done, "atc_parts": parts}


def may_review(f: dict, uid: str) -> bool:
    """Flight still going on, frequency of this controller closed: do they and the pilot give their opinion now? They
    had the aircraft at least until its take-off (`atc_air`); as the arrival, once it is at its stand. The others
    (delivery, ground before the take-off) are asked when the flight ends."""
    if f.get("returned_to_stand") or uid == f["pilot_id"]:
        return False
    if any(p["uid"] == uid and p.get("arr") for p in f.get("atc_parts") or []) and not at_stand(f):
        return False
    return uid in (f.get("atc_air") or []) or uid in (f.get("atc_done") or [])


def counted(user_id: str) -> dict:
    """Mongo filter: the flights whose part is finished. The last line: finished in the few seconds before the engine looks."""
    return {"pilot_id": {"$ne": user_id}, "$or": [
        {"atc_done": user_id},
        {"atc_parts.uid": user_id, "phase": {"$in": ["parking", "termine"]}, "returned_to_stand": {"$ne": True}}]}
