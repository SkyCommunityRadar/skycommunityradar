"""Espace de formation : un monde fictif, propre à chaque formateur (Formation Pilote et Formation ATC).

Tant qu'un membre est dans un des deux profils de formation, ses vols, fréquences, strips, journaux, planning… sont lus
et écrits dans des collections à part (« formation_<membre>_flights », …) : voir `db` dans lib/db.py. Rien à filtrer
dans les routes, donc rien à oublier : le vrai radar ne voit jamais un vol fictif, et le formateur ne voit jamais le
trafic réel. Les messages préparés pour le bot tombent eux aussi dans l'espace fictif : ils ne partent jamais.

Les deux profils partagent le même espace : on crée le vol côté pilote, on passe côté contrôleur, on revient. Il est vidé
en entrant en formation, en la quittant, à la déconnexion, et tout seul après 8 h sans visite."""

from __future__ import annotations

from datetime import timedelta

from lib.db import SANDBOXED, db, real_db, sandbox_name, set_world
from lib.engine import aware, utcnow

TRAINING_ROLES = ("formation_pilote", "instructeur")
IDLE = timedelta(hours=8)
TOUCH_S = 60
MAX_FLIGHTS = 6  # vols fictifs en même temps


def is_training(user: dict | None) -> bool:
    return bool(user) and user.get("role") in TRAINING_ROLES


async def enter_world(user: dict) -> None:
    """Every request: selects the fictive space of a trainer, or the real site for everybody else."""
    if not is_training(user):
        set_world(None)
        return
    set_world(user["id"])
    now = utcnow()
    space = await db.training_spaces.find_one({"user_id": user["id"]}, {"_id": 0, "last_seen": 1})
    if not space or (now - aware(space["last_seen"])).total_seconds() > TOUCH_S:
        await db.training_spaces.update_one({"user_id": user["id"]}, {"$set": {"last_seen": now}}, upsert=True)


async def clear_space(user_id: str) -> None:
    """Empties the fictive space of this member (only collections named after it: never the real ones)."""
    for name in SANDBOXED:
        await real_db.drop_collection(sandbox_name(user_id, name))


async def leave_training(user_id: str) -> None:
    await clear_space(user_id)
    await db.training_spaces.delete_many({"user_id": user_id})


async def spaces() -> list[str]:
    """Members whose fictive space is alive (the engine moves their aircraft); the forgotten ones are deleted."""
    limit = utcnow() - IDLE
    out = []
    async for s in db.training_spaces.find({}, {"_id": 0}):
        if aware(s["last_seen"]) < limit:
            await leave_training(s["user_id"])
        else:
            out.append(s["user_id"])
    return out


__all__ = ["TRAINING_ROLES", "MAX_FLIGHTS", "is_training", "enter_world", "clear_space", "leave_training", "spaces"]
