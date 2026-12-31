"""Background engine tick: logs estimated waypoint passages and performs automatic transitions.

Positions themselves are computed from timestamps on every read, so the state stays coherent
even if this loop is late or the server restarts — the tick only adds history + auto phase.
"""

import asyncio
import logging
import os
from datetime import timedelta

from lib import atc_week, badges, handover, money, training, transfer
from lib import pilot_notice
from lib.control import wanted, online_positions, record_controllers, responsible
from lib.tracks import record_tracks
from lib.db import db, set_world, world
from lib.engine import ABANDON_S, abandon_at, waiting_departure, ACTIVE, mark_ready, threshold_nm, end_holding, hold_entered_at, leave_holding_at, LINEUP_HOLD_S, PHASES, TRACK_OF, approach_target, compute_position, enter_phase, lined_up_since, utcnow
from lib.events import log_event
from lib.words import count

logger = logging.getLogger(__name__)
# after a restart of the site everybody has the whole time again: nobody could act while it was stopped
RESTART_S = float(os.environ.get("ABANDON_RESTART_SECONDS", ABANDON_S))
_started = utcnow()


async def _auto(f: dict, to: str, label: str, now, extra: str = "", started_at=None) -> None:
    """Automatic phase change, written only if nobody changed the flight meanwhile (version check).
    `started_at`: the movement really began at that moment (the aircraft loses no time waiting for this tick)."""
    v, before = f["version"], f["phase"]
    enter_phase(f, to, now)
    if started_at:
        f["progress"]["anchor_at"] = started_at
        f["takeoff_at"] = started_at
    f["version"], f["updated_at"] = v + 1, now
    res = await db.flights.replace_one({"id": f["id"], "version": v}, f)
    if res.matched_count:
        note = f" - {f['approach_note']}" if to == "approche" and f.get("approach_note") else extra
        await log_event("phase", label, None, f, f"{PHASES[before]} → {PHASES[f['phase']]}{note}")


async def _holding_tick(f: dict, now) -> None:
    """Holding pattern: entry recorded, exit at the fix at the end of the planned turns (or of the lap in progress when
    the exit was asked)."""
    h = f["holding"]
    v = f["version"]
    entered = hold_entered_at(f, now)
    label = None
    if entered and not h.get("entered_at"):
        h["entered_at"] = entered
        label = (f"Entrée en hold sur {h['ident']}", count(h["turns"], "tour prévu", "tours prévus") if h.get("turns") else "jusqu'à nouvel ordre")
    at = leave_holding_at(f, now)
    if at and at <= now:
        planned = not h.get("exit") and h.get("turns")
        end_holding(f, at)
        label = (f"Sortie du hold sur {h['ident']}",
                 f"{count(h['turns'], 'tour effectué', 'tours effectués')}, reprise de la route" if planned else "reprise de la route")
    if not label:
        return
    f["version"], f["updated_at"] = v + 1, now
    res = await db.flights.replace_one({"id": f["id"], "version": v}, f)
    if res.matched_count:
        await log_event("hold", label[0], None, f, label[1])


async def _transfers(now) -> None:
    """In flight: reminder to the controller at the limit of their airspace, then automatic transfer (lib/transfer)."""
    positions = await online_positions(now)
    # one that has just landed (or left the air) forgets its last transfer
    async for f in db.flights.find({"phase": {"$in": ACTIVE}, "$or": [{"phase": {"$in": [*transfer.AIR, "suspendu"]}},
                                                                     {"handoff": {"$type": "object"}}]}, {"_id": 0}):
        before = f.get("handoff")
        new, automatic = transfer.advance(f, positions, *wanted(f, positions, now), now)
        if new == before:
            continue
        res = await db.flights.update_one({"id": f["id"], "version": f["version"]},
                                          {"$set": {"handoff": new}, "$inc": {"version": 1 if automatic else 0}})
        if automatic and res.modified_count:
            await log_event("controle", "Transfert automatique", None, f,
                            f"{new['done']['from'] or transfer.UNICOM} → {new['pos'] or transfer.UNICOM} : pas de réponse {'du pilote' if before.get('ask') else 'du contrôleur'} en 3 minutes")


async def _contacts(now) -> None:
    """The pilot is told each time their controller changes: the new frequency, or UNICOM (lib/pilot_notice)."""
    positions = await online_positions(now)
    async for f in db.flights.find({"phase": {"$in": ACTIVE}}, {"_id": 0}):
        if new := pilot_notice.contact(f, responsible(f, positions, now), now):
            await db.flights.update_one({"id": f["id"], "version": f["version"]}, {"$set": new})


def _arrived(pos: dict) -> bool:
    return pos["total_nm"] > 0 and not pos["paused"] and pos["distance_nm"] >= pos["total_nm"] - 0.001


async def tick_once() -> None:
    now = utcnow()
    async for f in db.flights.find({"phase": {"$in": ACTIVE}}, {"_id": 0}):  # since when can the pilot confirm each step
        if mark_ready(f, now):
            await db.flights.update_one({"id": f["id"], "version": f["version"]}, {"$set": {"ready_at": f["ready_at"]}})
        gone = abandon_at(f) if world() is None else None
        if gone and now >= max(gone, _started + timedelta(seconds=RESTART_S)):
            at_departure = waiting_departure(f)
            parked = f["phase"] == "parking"
            f["abandoned_at"], f["abandoned_dep"] = now, at_departure
            await _auto(f, "annule", "Vol annulé automatiquement", now,
                        " : toujours au départ, sans aucune action depuis 1 heure" if at_departure
                        else " : arrivé au poste, mais pas terminé par son pilote depuis 10 minutes" if parked
                        else " : posé, mais plus aucun mouvement depuis 10 minutes")
    await _transfers(now)
    await _contacts(now)
    moving = [p for p in TRACK_OF]
    async for f in db.flights.find({"phase": {"$in": moving}}, {"_id": 0}):
        if f.get("holding") and not f.get("manual_position"):  # placed by hand and frozen: the hold waits too
            await _holding_tick(f, now)
        if f["phase"] == "alignement" and f.get("takeoff_cleared"):
            since = lined_up_since(f, now)
            if since is not None and since >= LINEUP_HOLD_S:
                await _auto(f, "decollage", "Aligné, début du roulement au décollage (automatique)", now,
                            started_at=now - timedelta(seconds=since))
            continue
        pos = compute_position(f, now)
        if pos["track"] == "air":
            last = int(f.get("last_wp_index", 0))
            idx = pos["wp_index"]
            if idx > last:
                res = await db.flights.update_one({"id": f["id"], "last_wp_index": last}, {"$set": {"last_wp_index": idx}})
                if res.modified_count:
                    f["last_wp_index"] = idx
                    for i in range(last + 1, idx + 1):
                        if f["route"][i].get("synthetic"):
                            continue  # turns and runway thresholds added to the line (lib/runways): not points of the plan
                        await log_event("passage", f"Passage estimé du point {f['route'][i]['ident']}", None, f)
            if f["phase"] == "decollage" and pos["distance_nm"] >= min(5.0, pos["total_nm"] * 0.05):
                await _auto(f, "en_route", "Montée initiale terminée (automatique)", now)
            elif f["phase"] == "approche" and not pos["paused"] and pos["distance_nm"] >= threshold_nm(f) - 0.02:
                await _auto(f, "atterrissage", "Atterrissage (automatique, passage du seuil de piste)", now)
            elif f["phase"] == "en_route" and not pos["paused"]:
                # first fix of the arrival STAR reached (or the top of descent when the plan has no STAR)
                target, _ = approach_target(f)
                if 0 < target <= pos["distance_nm"]:
                    await _auto(f, "approche", "Entrée en approche (automatique)", now)
        elif f["phase"] == "roulage" and pos["track"] == "taxi_out" and _arrived(pos):
            await _auto(f, "point_attente", "Arrivé au point d'attente (automatique)", now)
        elif f["phase"] == "roulage_arrivee" and pos["track"] == "taxi_in" and _arrived(pos):
            await _auto(f, "parking", "Arrivé au parking (automatique)", now)
        elif f["phase"] == "retour_parking" and pos["track"] == "taxi_back" and _arrived(pos):
            await _auto(f, "parking", "Retour au poste de stationnement (automatique)", now)


async def tick_training() -> None:
    """The aircraft of each training space (lib/training) move like the real ones, in their own collections."""
    for uid in await training.spaces():
        set_world(uid)
        try:
            await tick_once()
            await record_tracks(utcnow())
        finally:
            set_world(None)


SWEEP_S = float(os.environ.get("ACTIVITY_SWEEP_SECONDS", "600"))
BADGES_S = 20.0  # flights just ended, reviews just published (lib/badges)


async def slow_sweep() -> None:
    """Every 10 min: inactivity warnings / suspensions announced once, past pre-openings expired."""
    from routers.activity import sweep
    from routers.atc import expire_preopenings
    await expire_preopenings()
    await sweep()
    from lib import rank_bonus
    await rank_bonus.sweep()  # places of the day, paid on Mondays
    await atc_week.sweep()  # nothing on the planning, or announced and not opened


_opening: asyncio.Task | None = None


def open_preopened() -> None:
    """Apart from the engine: the Discord bot may take several seconds to answer, the aircraft keep moving."""
    global _opening
    if _opening and not _opening.done():
        return
    from routers.atc import open_preopened as run

    async def safe() -> None:
        try:
            await run()
        except Exception as exc:
            logger.exception("pre-openings failed: %s", exc)
    _opening = asyncio.create_task(safe())


async def run_forever() -> None:
    interval = float(os.environ.get("ENGINE_TICK_SECONDS", "3"))
    last_sweep = 0.0
    last_badges, badge_rounds, badges_since = 0.0, 0, utcnow() - timedelta(minutes=10)
    loop = asyncio.get_running_loop()
    while True:
        if loop.time() - last_sweep >= SWEEP_S:
            last_sweep = loop.time()
            try:
                await slow_sweep()
            except Exception as exc:
                logger.exception("activity sweep failed: %s", exc)
        try:
            await tick_once()
        except Exception as exc:  # never let the loop die
            logger.exception("engine tick failed: %s", exc)
        try:
            await tick_training()
        except Exception as exc:
            logger.exception("training tick failed: %s", exc)
        open_preopened()
        try:
            await handover.process()  # lost connections freed + automatic handover after 2 min
            await record_controllers(utcnow())  # « vols contrôlés » of each controller
        except Exception as exc:
            logger.exception("ATC handover tick failed: %s", exc)
        try:
            await record_tracks(utcnow())  # positions for the replay of the flights
        except Exception as exc:
            logger.exception("track recording failed: %s", exc)
        if loop.time() - last_badges >= BADGES_S:
            last_badges, start = loop.time(), utcnow()
            try:
                await money.sweep(badges_since - timedelta(seconds=5))  # company flights whose payment failed
            except Exception as exc:
                logger.exception("company pay failed: %s", exc)
            try:
                await badges.sweep(badges_since - timedelta(seconds=5), badge_rounds % 15 == 0)
                badges_since, badge_rounds = start, badge_rounds + 1
            except Exception as exc:
                logger.exception("badges failed: %s", exc)
        await asyncio.sleep(interval)
