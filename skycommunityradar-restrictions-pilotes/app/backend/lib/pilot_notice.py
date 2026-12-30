"""What the pilot must not miss while busy in the simulator: every instruction of the controller, every change of
frequency, and the call of a controller who no longer hears them. A sound and a banner on every page of the site
(PilotAlert.tsx, through GET /flights/next-step), until the pilot answers « Bien reçu »; the controller sees the answer.

flight["notices"]: [{id, group, code, args, by, at, ack}], one per group (a newer heading replaces the older one).
flight["contact"]: {to, new, since}, last controller announced to the pilot.
flight["call"]: {id, by, frequency, user_id, at, seen, silent, ack}.
flight["atc_call"]: the other way round, the pilot calls the controller {id, to, user_id, at, seen, silent, ack}
(AtcCallAlert.tsx, through GET /flights/calls).
Written without changing the version of the flight: an answer never makes an action of the controller fail."""

import uuid
from datetime import datetime

from lib.engine import aware

KEEP_S = 600  # not answered: no longer shown after that
ACKED_S = 120  # the answer stays visible to the controller
CALL_AGAIN_S = 30
CONTACT_S = 5  # a controller who only changes page or hands over does not ring
AIRBORNE = ("decollage", "en_route", "approche")


def _age(t: datetime, now: datetime) -> float:
    return (now - aware(t)).total_seconds()


def _fresh(f: dict, now: datetime) -> list[dict]:
    return [n for n in f.get("notices") or [] if _age(n["at"], now) < KEEP_S and not (n["ack"] and _age(n["ack"], now) > ACKED_S)
            and not (n["group"] == "taxi" and f["phase"] in AIRBORNE)]


def put(f: dict, group: str, code: str, by: str | None, now: datetime, **args) -> None:
    f["notices"] = [n for n in _fresh(f, now) if n["group"] != group][-5:] + [
        {"id": uuid.uuid4().hex, "group": group, "code": code, "args": args, "by": by, "at": now, "ack": None}]


def tell(f: dict, user: dict, holder: dict | None, group: str, code: str, now: datetime, **args) -> None:
    """An instruction given by `user`: to be saved with the flight. Nothing when pilots act on their own flight."""
    if user["role"] in ("atc", "instructeur", "admin") and f["pilot_id"] != user["id"]:
        put(f, group, code, holder["callsign"] if holder and holder["user_id"] == user["id"] else user["display_name"], now, **args)


def waiting(f: dict, now: datetime) -> list[dict]:
    return [{k: n[k] for k in ("id", "group", "code", "args", "by")} for n in _fresh(f, now) if not n["ack"]]


def given(f: dict, now: datetime) -> list[dict]:
    """For the controller: has the pilot answered?"""
    return [{"id": n["id"], "code": n["code"], "args": n["args"], "ack": bool(n["ack"])} for n in _fresh(f, now) if n["group"] != "contact"]


def calling(f: dict, now: datetime) -> dict | None:
    c = f.get("call")
    return c if c and _age(c["at"], now) < KEEP_S else None


def calling_atc(f: dict, holder: dict | None, now: datetime) -> dict | None:
    """The call of the pilot, as long as it is still for the controller in charge of the flight."""
    c = f.get("atc_call")
    if not c or not holder or _age(c["at"], now) >= KEEP_S or (holder["user_id"] != c["user_id"] and holder["callsign"] != c["to"]):
        return None
    return c


def atc_call_view(f: dict, holder: dict | None, now: datetime) -> dict | None:
    """For the pilot: has the controller seen it, answered it?"""
    c = calling_atc(f, holder, now)
    return {**_state(c), "to": holder["callsign"]} if c and not (c["ack"] and _age(c["ack"], now) > ACKED_S) else None


def _state(c: dict) -> dict:
    return {"id": c["id"], "at": aware(c["at"]), "seen": bool(c["seen"]), "silent": bool(c["silent"]), "ack": bool(c["ack"])}


def call_view(f: dict, now: datetime) -> dict | None:
    c = calling(f, now)
    if not c or (c["ack"] and _age(c["ack"], now) > ACKED_S):
        return None
    return _state(c)


def contact(f: dict, holder: dict | None, now: datetime) -> dict | None:
    """Engine: fields to store when the controller of the flight has changed, for CONTACT_S at least; None: nothing to do."""
    to = holder["callsign"] if holder and holder["user_id"] != f["pilot_id"] else None
    c = f.get("contact")
    if not c:
        if to is None or f["phase"] != "preparation":  # already flying when the site was updated: nothing new to say
            return {"contact": {"to": to, "new": None, "since": None}}
        c = {"to": None, "new": None, "since": None}
    if to == c["to"]:
        return {"contact": {**c, "new": None, "since": None}} if c["since"] else None
    if not c["since"] or c["new"] != to:
        return {"contact": {**c, "new": to, "since": now}}
    if _age(c["since"], now) < CONTACT_S:
        return None
    put(f, "contact", "contact", None, now, to=to, frequency=holder["frequency"] if to else None)
    same = bool(to and (f.get("atc_call") or {}).get("user_id") == holder["user_id"])  # one person holding both frequencies: the pilot still waits for them
    return {"contact": {"to": to, "new": None, "since": None}, "notices": f["notices"], "call": None, **({} if same else {"atc_call": None})}
