"""What the pilot has to do now on SkyRadar: the alert (sound and banner) shown on every page of the site.

The site moves the aircraft by itself, except at a few moments where it waits for its pilot, who is busy in the simulator:
the pushback and the taxi given by the controller, the line-up and the take-off, the taxi to the stand and the end of the
flight. `now`: everything is given, only the confirmation is missing. `when`: depends on what the pilot does in the
simulator, which the site cannot know: the pilot is only reminded."""

from datetime import datetime, timedelta

from lib.engine import PUSH_S, RUNWAY_STEPS, PUSH_SPEED, allowed_actions, aware, lined_up_since, push_distance_m, taxi_waits

ROLLOUT_S = 30  # the pilot is still braking
STEPS = {
    "preparation": ("repoussage", "roulage"),
    "repoussage": ("roulage",),
    "point_attente": ("alignement", "remonter_piste", "decollage"),
    "alignement": ("decollage",),
    "atterrissage": ("roulage_arrivee",),
    "parking": ("terminer",),
}


def next_step(f: dict, controlled: bool, now: datetime) -> dict | None:
    """The step waiting for the pilot of this flight, or None. `ready_at` is kept by the engine (engine.mark_ready)."""
    phase = f["phase"]
    if phase not in STEPS or (phase == "parking" and f.get("returned_to_stand")):
        return None
    ready = {c: aware(t) for c in STEPS[phase] if (t := (f.get("ready_at") or {}).get(f"{phase}:{c}"))}
    out = {"flight_id": f["id"], "callsign": f["callsign"], "version": f["version"], "controlled": controlled,
           "push_dir": None, "to": None, "runway": None}
    if phase in ("point_attente", "alignement") and not controlled:  # the pilot chooses
        if f.get("takeoff_cleared") or (phase == "alignement" and lined_up_since(f, now) is None):
            return None
        codes = [a["code"] for a in allowed_actions(f, "pilote", True) if a["code"] in RUNWAY_STEPS]
        if "remonter_piste" in codes:
            codes.append("remonter_decoller")  # the take-off with `backtrack`
        return {**out, "key": f"{f['id']}:{phase}", "codes": codes, "tone": "when"} if codes else None
    if phase == "atterrissage" and not ready:
        if controlled or now - aware(f["updated_at"]) < timedelta(seconds=ROLLOUT_S):
            return None  # the controller traces the taxi
        return {**out, "key": f"{f['id']}:gate", "codes": ["choose_gate"], "tone": "now"}
    if phase == "preparation":
        if not controlled:
            return None  # leaves whenever they want
        ready = {c: ready[c] for c in ("repoussage", "roulage") if c in ready and (c == "repoussage" or not f.get("push_plan"))}
    if controlled:
        ready = {c: t for c, t in ready.items() if not taxi_waits(f, c)}  # nothing to do until the controller authorises it
    if not ready:
        return None
    code, since = next(iter(ready.items()))
    tone = "now"
    if phase in ("point_attente", "alignement"):
        out["runway"] = f.get("runway_plan")
    elif code == "roulage":
        pushed = aware(f.get("pushback_at")) if phase == "repoussage" else None
        to = f.get("pushback_to")
        if pushed and (now - pushed).total_seconds() < (push_distance_m(f, to["lat"], to["lon"]) / PUSH_SPEED if to else PUSH_S):
            return None  # still being pushed
        if not controlled:  # otherwise the controller has just authorised it
            tone = "when"
        out["to"] = (f.get("holding_point") or {}).get("ref")
    elif code == "roulage_arrivee":
        if now - since < timedelta(seconds=ROLLOUT_S):
            return None
        out["to"] = (f.get("arr_gate") or {}).get("ref")
    elif code == "repoussage":
        out["push_dir"] = f["push_plan"]["dir"]
    return {**out, "key": f"{f['id']}:{phase}:{code}:{since.timestamp():.0f}", "codes": list(ready), "tone": tone}
