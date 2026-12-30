"""Signalements dans les deux sens : un contrôleur signale un pilote (HRP, phraséologie, vitesse de roulage…), un pilote
signale un contrôleur (non-respect des procédures, phraséologie…).

Qui voit et traite quoi :
  - le Responsable Pilotes : tous les signalements visant des pilotes ;
  - le Responsable ATC : tous les signalements visant des contrôleurs ;
  - les administrateurs (et le Créateur) : tous ;
  - chaque membre : ceux qu'il a déposés et ceux qui le visent.
Traiter = accepter (motif facultatif) ou refuser (motif obligatoire) ; il s'affiche dans « Traités »,
et part en notification à l'auteur et à la personne visée seulement en cas de refus."""

from __future__ import annotations

import logging
import uuid
from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from lib import auto_reports
from lib import dm as private_messages
from lib.activity import can_manage
from lib.auth import is_creator, require
from lib.db import db, world
from lib.engine import aware, utcnow
from lib.events import log_event

router = APIRouter(prefix="/reports", tags=["reports"])

# kind = who is reported
CATEGORIES: dict[str, dict[str, str]] = {
    "pilote": {"hrp": "HRP", "phraseologie": "Phraséologie", "vitesse_roulage": "Vitesse de roulage",
               "non_respect_clairance": "Non-respect clairance", "autre": "Autre"},
    "atc": {"non_respect_procedures": "Non-respect des procédures", "phraseologie": "Phraséologie",
            "instructions": "Instructions erronées ou dangereuses", "comportement": "Comportement / HRP", "autre": "Autre"},
}
KIND_FR = {"pilote": "pilote", "atc": "contrôleur"}


class ReportIn(BaseModel):
    flight_id: str = Field(min_length=1, max_length=64)
    target_id: str = Field(min_length=1, max_length=64)
    kind: Literal["pilote", "atc"] = "pilote"
    category: str = Field(min_length=2, max_length=40)
    comment: str = Field(default="", max_length=1000)


class CloseIn(BaseModel):
    decision: Literal["accept", "refuse"]
    comment: str = Field(default="", max_length=500)  # the reason: required to refuse


def _kind(d: dict) -> str:
    return d.get("kind") or "pilote"  # older reports: always a controller reporting a pilot


def _managed(user: dict) -> list[str]:
    return [k for k in ("pilote", "atc") if can_manage(user, k)]


def _kind_query(kinds: list[str]) -> list[dict]:
    out: list[dict] = []
    for k in kinds:
        out.append({"kind": k})
        if k == "pilote":
            out.append({"kind": {"$exists": False}})
    return out


async def flight_controllers(flight_id: str) -> dict[str, str]:
    """Controllers of the flight: those who acted on it (journal entries written in ATC role) AND those who were
    responsible for it at some point (flight["controllers"], recorded by the engine tick) — e.g. the approach /
    tower at the arrival, who often control without clicking anything on the site. Same rule as the reviews."""
    out: dict[str, str] = {}
    async for e in db.events.find({"flight_id": flight_id, "actor_role": "atc", "actor_id": {"$ne": None}},
                                  {"_id": 0, "actor_id": 1, "actor_name": 1}):
        out[e["actor_id"]] = e["actor_name"]
    f = await db.flights.find_one({"id": flight_id}, {"_id": 0, "controllers": 1})
    missing = [c for c in ((f or {}).get("controllers") or []) if c not in out]
    if missing:
        async for u in db.users.find({"id": {"$in": missing}}, {"_id": 0, "id": 1, "display_name": 1}):
            out[u["id"]] = u["display_name"]
    return out


def _label(d: dict) -> str | None:
    c = d.get("category")
    return auto_reports.label(d) if d.get("auto") else CATEGORIES[_kind(d)].get(c, c)


def _can_close(d: dict, user: dict) -> bool:
    """Nobody handles a report they wrote or that is about them, even a responsable (the Créateur can)."""
    if user["id"] in (d["target_id"], d.get("author_id")) and not is_creator(user):
        return False
    return can_manage(user, _kind(d))


def _out(d: dict, user: dict) -> dict:
    kind = _kind(d)
    if a := d.get("auto"):
        d = {**d, "auto": {**a, **{k: aware(a[k]) for k in ("since", "closed_at", "deadline") if a.get(k)}}}
    return {**d, "kind": kind, "category_label": _label(d),
            "created_at": aware(d.get("created_at")), "closed_at": aware(d.get("closed_at")),
            "can_close": d.get("status") == "open" and _can_close(d, user)}


@router.get("/targets")
async def report_targets(flight_id: str = Query(min_length=1, max_length=64), user: dict = Depends(require("flight:read"))):
    """The pilot of a flight can report the controllers who handled it."""
    f = await db.flights.find_one({"id": flight_id}, {"_id": 0, "pilot_id": 1})
    if not f:
        raise HTTPException(404, "Vol introuvable.")
    if f["pilot_id"] != user["id"]:
        return []
    return [{"id": i, "name": n} for i, n in (await flight_controllers(flight_id)).items() if i != user["id"]]


@router.post("")
async def create_report(body: ReportIn, user: dict = Depends(require("flight:read"))):
    cats = CATEGORIES[body.kind]
    if body.category not in cats:
        raise HTTPException(422, f"Catégorie invalide. Choisir parmi : {', '.join(cats.values())}")
    f = await db.flights.find_one({"id": body.flight_id}, {"_id": 0})
    if not f:
        raise HTTPException(404, "Vol introuvable.")
    if body.target_id == user["id"]:
        raise HTTPException(422, "Impossible de se signaler soi-même.")
    if body.kind == "pilote":  # a controller reports the pilot of the flight
        # in ATC mode, or a controller of this very flight who has gone back to flying since (offered after a review)
        if user.get("role") not in ("atc", "admin") and user["id"] not in await flight_controllers(f["id"]):
            raise HTTPException(403, "Seuls les contrôleurs signalent un pilote.")
        if body.target_id != f["pilot_id"]:
            raise HTTPException(422, "La personne signalée doit être le pilote de ce vol.")
        target_name = f.get("pilot_name")
    else:  # the pilot reports a controller who handled the flight
        if f["pilot_id"] != user["id"] and user.get("role") != "admin":
            raise HTTPException(403, "Seul le pilote du vol peut signaler un contrôleur de ce vol.")
        controllers = await flight_controllers(f["id"])
        if body.target_id not in controllers:
            raise HTTPException(422, "Ce contrôleur n'a pas géré ce vol.")
        target_name = controllers[body.target_id]
    if await db.reports.find_one({"author_id": user["id"], "target_id": body.target_id, "flight_id": body.flight_id, "status": "open"}, {"_id": 1}):
        raise HTTPException(409, "Vous avez déjà signalé ce membre pour ce vol : votre signalement est en cours de traitement.")
    doc = {
        "id": str(uuid.uuid4()), "kind": body.kind, "flight_id": body.flight_id, "callsign": f.get("callsign"),
        "author_id": user["id"], "author_name": user["display_name"], "target_id": body.target_id,
        "target_name": target_name, "category": body.category, "comment": (body.comment or "").strip(),
        "status": "open", "created_at": utcnow(), "closed_at": None, "closed_by": None, "close_comment": None,
    }
    if is_creator(user):  # the Créateur's reports are valid at once: nobody has to handle them
        doc |= {"status": "closed", "closed_at": doc["created_at"], "closed_by": user["display_name"],
                "closed_by_id": user["id"], "direct": True, "decision": "accept"}
    await db.reports.insert_one(dict(doc))
    await log_event("signalement", f"Signalement d'un {KIND_FR[body.kind]} : {cats[body.category]}", user, f,
                    f"{target_name} — {doc['comment'] or 'sans commentaire'}")
    return _out(doc, user)


@router.get("")
async def list_reports(status: Literal["open", "closed", "all"] = "all", user: dict = Depends(require("flight:read"))):
    """What this member may see: the ones they wrote or that concern them, plus every report of the kind they manage."""
    visible = [{"author_id": user["id"]}, {"target_id": user["id"]}] + _kind_query(_managed(user))
    q: dict = {"$or": visible}
    if status != "all":
        q["status"] = status
    docs = await db.reports.find(q, {"_id": 0}).sort("created_at", -1).to_list(300)
    return [_out(d, user) for d in docs]


@router.patch("/{report_id}")
async def close_report(report_id: str, body: CloseIn, user: dict = Depends(require("flight:read"))):
    d = await db.reports.find_one({"id": report_id}, {"_id": 0})
    if not d:
        raise HTTPException(404, "Signalement introuvable.")
    kind = _kind(d)
    if not can_manage(user, kind):
        raise HTTPException(403, "Réservé au Responsable Pilotes (signalements de pilotes), au Responsable ATC "
                                 "(signalements de contrôleurs) et aux administrateurs.")
    if not _can_close(d, user):
        raise HTTPException(403, "Ce signalement vous concerne, ou vient de vous : un autre responsable doit le traiter.")
    if d.get("status") != "open":
        raise HTTPException(409, "Ce signalement est déjà traité.")
    ok, reason = body.decision == "accept", body.comment.strip()
    if not ok and len(reason) < 3:
        raise HTTPException(422, "Indiquez le motif du refus.")
    upd = {"status": "closed", "decision": body.decision, "closed_at": utcnow(), "closed_by": user["display_name"], "closed_by_id": user["id"],
           "close_comment": reason or None}
    res = await db.reports.update_one({"id": report_id, "status": "open"}, {"$set": upd})
    if not res.modified_count:
        raise HTTPException(409, "Ce signalement est déjà traité.")
    await log_event("signalement", "Signalement accepté" if ok else "Signalement refusé", user, None,
                    f"{d.get('author_name')} → {d.get('target_name')} ({d.get('callsign') or '—'})"
                    + (f" — {upd['close_comment']}" if upd["close_comment"] else ""))
    if world() is None:  # pas de MP pour les signalements d'une formation
        try:
            await private_messages.report_closed({**d, **upd})
        except Exception:  # le balayage de lib/dm réessaiera
            logging.getLogger(__name__).exception("MP décision signalement %s", report_id)
    return _out({**d, **upd}, user)


DONE = {"accept": "accepté", "refuse": "refusé"}  # no decision: reports handled before version 2.0


def _week(d: dict) -> str | None:
    w = (d.get("auto") or {}).get("week")
    return f"Semaine du {w[8:10]}/{w[5:7]}" if w else None


async def _weekly_todo(user: dict) -> list[dict]:
    """The weekly reports (lib/atc_week) come all together: one line for the responsable, not one per controller."""
    groups: dict[str, list[dict]] = {}
    # the batch is complete a few seconds after its first report
    async for s in db.reports.find({"status": "open", "auto.week": {"$ne": None}, "target_id": {"$ne": user["id"]},
                                    "created_at": {"$lte": utcnow() - timedelta(seconds=15)}}, {"_id": 0}).sort("created_at", 1):
        # those written later (absence request refused since) make their own line
        groups.setdefault(f"{s['category']}-{s['auto']['week']}-{int(aware(s['created_at']).timestamp()) // 300}", []).append(s)
    return [{"id": f"report-week-{k}", "kind": "report", "title": "Signalements à traiter" if len(g) > 1 else "Signalement à traiter",
             "body": f"{_label(g[0])} · {_week(g[0])} · {', '.join(s['target_name'] for s in g[:15])}" + (f" +{len(g) - 15}" if len(g) > 15 else ""),
             "at": g[0]["created_at"], "href": "/signalements"} for k, g in list(groups.items())[-6:]]


def _notice(d: dict, author: bool) -> dict:
    """What the author, or the member reported, reads in the bell: first that the report is being handled, then the
    result as a NEW notification. The reason written by the responsable is sent only with a refusal."""
    about = [d.get("target_name"), _label(d)] if author else [f"Raison : {_label(d)}"]
    about.append(d.get("callsign") or _week(d))
    direct = d.get("direct") and not author  # the Créateur's own reports: received and accepted at the same time
    if d.get("status") == "open" or direct:
        title = "Signalement envoyé" if author else "Signalement reçu"
        about.append("Accepté" if direct else "À traiter" if author else "En cours de traitement")
        key, at = "sent" if author else "received", d.get("created_at")
    else:
        done = DONE.get(d.get("decision"), "traité")
        title = f"Votre signalement a été {done}" if author else f"Le signalement contre vous a été {done}"
        if d.get("close_comment") and d.get("decision") != "accept":
            about.append(f"Motif : « {d['close_comment']} »")
        key, at = "closed", d.get("closed_at")
    return {"id": f"report-{key}-{d['id']}", "kind": "report", "title": title,
            "body": " · ".join(x for x in about if x), "at": at, "href": "/signalements"}


async def report_notifications(user: dict) -> list[dict]:
    """Bell: the reports this member wrote or received (being handled, then handled) and, for responsables, those to handle."""
    items: list[dict] = []
    mine = {"$or": [{"author_id": user["id"]}, {"target_id": user["id"]}]}
    async for s in db.reports.find({"status": "open", **mine}, {"_id": 0}).sort("created_at", -1).limit(20):
        items.append(_notice(s, s.get("author_id") == user["id"]))
    since = utcnow() - timedelta(days=7)
    async for s in db.reports.find({"status": "closed", "closed_at": {"$gte": since}, **mine},
                                   {"_id": 0}).sort("closed_at", -1).limit(10):
        items.append(_notice(s, s.get("author_id") == user["id"]))
    managed = _managed(user)
    if managed:
        if "atc" in managed:
            items += await _weekly_todo(user)
        async for s in db.reports.find({"status": "open", "auto.week": None, "$or": _kind_query(managed), "target_id": {"$ne": user["id"]}, "author_id": {"$ne": user["id"]}},
                                       {"_id": 0}).sort("created_at", -1).limit(10):
            items.append({"id": f"report-todo-{s['id']}", "kind": "report", "title": "Signalement à traiter",
                          "body": f"{s.get('author_name')} → {s.get('target_name')} · {s.get('callsign') or ''}",
                          "at": s.get("created_at"), "href": "/signalements"})
    return items