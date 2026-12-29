"""Who keeps an aircraft in flight when it goes from one controller to the next (approach -> centre, centre -> approach,
approach -> approach, or nobody).

The altitude and the place seen on the radar come from the flight plan: in the simulator the aircraft may still be lower,
or not there yet. So the radar never takes an aircraft away from its controller at once: the controller transfers it with
a button, a little before or after; when it reaches the limit on the radar they are reminded, and without an answer it is
transferred after AUTO_S. « Garder » gives KEEP_S more.

Entering an approach (from another one, from the centre or from uncontrolled airspace) the pilot, who alone knows the
altitude of the simulator, is asked whether the aircraft is at the ceiling of that approach or below. Yes: with the
approach at once. No: for the site the aircraft is above it, so with the centre or nobody (its controller is reminded, as
at any limit); the pilot keeps a button to say when it is under, and is asked again after RETRY_S. No answer at all:
automatic after AUTO_S. Whatever the radar says, what a controller decides wins.

Stored in flight["handoff"]: pos (callsign in charge, None: nobody), skip (who the radar would choose, put aside by a
controller or the pilot until the radar changes its mind; UNICOM: nobody), giver (who released it), to / since (reminder
in progress), keep_until, done (last transfer, shown a minute), ask (question to the pilot: id, to, fl, no: times
they said to be above, again: when to ask again)."""

import uuid
from datetime import datetime, timedelta

from lib import ceilings
from lib.engine import aware

AUTO_S = 180
KEEP_S = 300
RETRY_S = (120, 300)  # asked again after 2 minutes, then every 5
DONE_S = 60
AIR = ("en_route", "approche")
UNICOM = "UNICOM"


def airborne(f: dict) -> bool:
    return (f["phase"] if f["phase"] != "suspendu" else f.get("prev_phase")) in AIR


def find(positions: list[dict], callsign: str | None) -> dict | None:
    return next((p for p in positions if p["callsign"] == callsign), None) if callsign else None


def asks(f: dict, want: dict | None) -> bool:
    """Entering an approach: its pilot first says whether the aircraft really is under the ceiling."""
    return bool(want) and want["type"] == "APP" and want["user_id"] != f["pilot_id"]


def _no(f: dict, want: dict | None) -> bool:
    a = (f.get("handoff") or {}).get("ask")
    return bool(a and a["no"] and asks(f, want) and a["to"] == want["callsign"])


def in_charge(f: dict, positions: list[dict], want: dict | None, above: dict | None) -> dict | None:
    """`want`: who the radar would choose from the place and the altitude; `above`: the centre there, if any."""
    h = f.get("handoff")
    if not h or not airborne(f):  # no memory yet: it has just taken off
        return want
    if _no(f, want):
        want = above
    holder = find(positions, h["pos"])
    if holder:
        return want if want and want["user_id"] == holder["user_id"] else holder
    if h["pos"] is None and want and want["callsign"] == h.get("skip"):  # released on purpose
        return None
    return None if asks(f, want) else want


def _fresh(callsign: str | None, **more) -> dict:
    return {"pos": callsign, "skip": None, "giver": None, "to": None, "since": None, "keep_until": None, "done": None, "ask": None, **more}


def give(f: dict, callsign: str | None, holder: str | None, now: datetime, by: str | None, positions: list[dict],
         want: dict | None, above: dict | None) -> None:
    target, w = callsign or UNICOM, want["callsign"] if want else UNICOM
    to = find(positions, callsign)
    ask = skip = None
    if w not in (target, holder) and asks(f, want) and not (to and to["type"] == "APP"):
        # not given to the approach the radar shows: it is still above, the pilot will say when it gets there
        old = (f.get("handoff") or {}).get("ask") or {}
        ask = old if _no(f, want) else _question(want, no=1, again=now + timedelta(seconds=RETRY_S[0]))
        w = above["callsign"] if above else UNICOM
    if w != target:
        skip = w
    f["handoff"] = _fresh(callsign, skip=skip, ask=ask, giver=holder if callsign is None else None,
                          done={"at": now, "from": holder, "to": callsign, "by": by})


def keep(f: dict, now: datetime) -> None:
    f["handoff"].update(since=None, to=None, keep_until=now + timedelta(seconds=KEEP_S), ask=None)


def _question(want: dict, no: int = 0, again: datetime | None = None) -> dict:
    return {"id": str(uuid.uuid4()), "to": want["callsign"], "fl": ceilings.of(want), "no": no, "again": again}


def question(f: dict) -> dict | None:
    """Asked to the pilot about the approach being entered. `again` set: they said no and will tell when they are there."""
    return (f.get("handoff") or {}).get("ask") if airborne(f) else None


def above_now(f: dict, now: datetime) -> None:
    """The pilot is still above: the timer of the controller starts again, for the centre or nobody (advance)."""
    a = f["handoff"]["ask"]
    a.update(no=a["no"] + 1, again=now + timedelta(seconds=RETRY_S[min(a["no"], 1)]))


def advance(f: dict, positions: list[dict], want: dict | None, above: dict | None, now: datetime) -> tuple[dict | None, bool]:
    """(new flight["handoff"], automatic transfer done). Called by the engine at each tick."""
    h = f.get("handoff")
    if not airborne(f):
        return None, False
    w = want["callsign"] if want else None
    if not h:  # just taken off
        return _fresh(w), False
    holder = find(positions, h["pos"])
    keeping = bool(holder and h.get("keep_until") and aware(h["keep_until"]) > now)
    ask = h.get("ask")
    if not asks(f, want) or keeping or w == h.get("skip") or (holder and want["user_id"] == holder["user_id"]):
        ask = None
    elif not ask or ask["to"] != w:
        ask = _question(want)
    elif ask["again"] and aware(ask["again"]) <= now:
        ask = _question(want, no=ask["no"])
    if ask and ask["no"]:
        want, w = above, above["callsign"] if above else None
    if holder:
        if want and want["user_id"] == holder["user_id"]:
            return _fresh(w, done=h.get("done"), ask=ask), False
        if (w or UNICOM) == h.get("skip"):  # given early: the radar will follow
            return {**h, "since": None, "to": None, "ask": ask}, False
        if keeping:
            return {**h, "ask": None}, False
    else:
        if h["pos"] is None and w and w == h.get("skip"):  # released: stays released while the radar would give it back
            return {**h, "since": None, "to": None, "ask": ask}, False
        if not asks(f, want):
            done = h.get("done") if h["pos"] is None and not want else None
            return _fresh(w, done=done if done and not _over(done, now) else None, ask=ask,
                          giver=h.get("giver") if not want else None), False
        if h["pos"] is not None:  # its controller has gone
            h = _fresh(None)
    if not h.get("since") or h.get("to") != w:
        return {**h, "since": now, "to": w, "keep_until": None, "ask": ask}, False
    if (now - aware(h["since"])).total_seconds() < AUTO_S:
        return {**h, "ask": ask}, False
    return _fresh(w, done={"at": now, "from": h["pos"], "to": w, "by": None}, ask=ask if ask and ask["no"] else None), True


def _over(done: dict, now: datetime) -> bool:
    return (now - aware(done["at"])).total_seconds() > DONE_S


def reminder(f: dict, positions: list[dict], holder: dict | None, now: datetime) -> dict | None:
    """For the controller in charge: the aircraft has reached the limit on the radar."""
    h = f.get("handoff")
    if not holder or not h or not airborne(f) or h["pos"] != holder["callsign"] or not h.get("since"):
        return None
    to = find(positions, h.get("to"))
    return {"to": h.get("to"), "frequency": to["frequency"] if to else None, "auto_at": aware(h["since"]) + timedelta(seconds=AUTO_S)}


def ask_state(f: dict, user_id: str, positions: list[dict], holder: dict | None) -> dict | None:
    """For the controller in charge and the one of the approach: the question asked to the pilot, or their « no »."""
    a = question(f)
    to = find(positions, a["to"]) if a else None
    mine = bool(holder and holder["user_id"] == user_id)
    if not to or not (mine or to["user_id"] == user_id):
        return None
    return {"to": a["to"], "fl": a["fl"], "above": bool(a["no"]), "mine": mine}


def last(f: dict, positions: list[dict], user: dict, holder: dict | None, now: datetime) -> dict | None:
    """Transfer just done: told to the controller who receives the aircraft, to its pilot, and to the controller who had
    it when someone else decided (the pilot, or no answer)."""
    d = (f.get("handoff") or {}).get("done")
    if not d or not airborne(f) or _over(d, now):
        return None
    pilot = f["pilot_id"] == user["id"] and user["role"] in ("pilote", "formation_pilote")
    was = find(positions, d["from"])
    left = bool(was and was["user_id"] == user["id"] and d["by"] != user["display_name"])
    if not pilot and not left and not (holder and holder["user_id"] == user["id"] and holder["callsign"] == d["to"]):
        return None
    to = find(positions, d["to"])
    return {"id": f"{f['id']}:{aware(d['at']).isoformat()}", "from": d["from"], "to": d["to"],
            "frequency": to["frequency"] if to else None, "mine": pilot, "left": left and not pilot}
