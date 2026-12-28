"""Reports written by the site itself (no author): one record per member, and one message for the staff.

The message goes to the Discord channel of the ATC validations through the outbox (lib/bot), as the planning requests do:
the staff handles the report on the site, then puts it on the Discord server. `payload.reports` holds the same as data."""

import logging

from lib.bot import notify
from lib.db import db
from lib.engine import utcnow
from lib.events import log_event

AUTHOR = "SkyRadar"
LABELS = {"fermeture_anticipee": "Fréquence fermée trop tôt",
          "planning_absent": "Aucune fréquence au planning",
          "planning_non_tenu": "Fréquence du planning pas ouverte"}
INACTIVE = "Fréquence fermée pour inactivité"  # same category as « fermée trop tôt », but not closed by the controller


def label(d: dict) -> str | None:
    return INACTIVE if (d.get("auto") or {}).get("lost") else LABELS.get(d.get("category"))


async def create(key: str, user: dict, category: str, text: str, auto: dict, callsign: str | None = None) -> dict | None:
    """The report, for the Responsable ATC and the administrators. The controller sees it too. None if it already existed."""
    d = {"id": f"auto-{key}", "kind": "atc", "flight_id": None, "callsign": callsign, "author_id": None, "author_name": AUTHOR,
         "target_id": user["id"], "target_name": user["display_name"], "category": category, "comment": text, "auto": auto,
         "status": "open", "created_at": utcnow(), "closed_at": None, "closed_by": None, "close_comment": None}
    res = await db.reports.update_one({"id": d["id"]}, {"$setOnInsert": d}, upsert=True)
    if res.upserted_id is None:
        return None
    await log_event("signalement", f"Signalement automatique : {label(d).lower()}", None, None, f"{user['display_name']} — {text}")
    return {**d, "discord_id": user.get("discord_id")}


async def alert(reports: list[dict]) -> None:
    """One message for all the reports of the same reason written together."""
    if not reports:
        return
    reason = label(reports[0])
    many = len(reports) > 1
    lines = [f"• {r['target_name']}" + (f" (<@{r['discord_id']}>)" if r["discord_id"] else "") + f" : {r['comment']}" for r in reports]
    shown, size = [], 0
    for line in lines:  # a Discord message holds 2000 characters
        size += len(line) + 1
        if size > 1400:
            shown.append(f"… et {len(lines) - len(shown)} autre(s), à voir sur le site")
            break
        shown.append(line)
    text = (f"🚨 **{len(reports)} signalements automatiques** : {reason}\n" if many else f"🚨 **Signalement automatique** : {reason}\n") \
        + "\n".join(shown) + "\nÀ traiter sur le site. Si le signalement est accepté, il faut aussi le mettre sur le serveur Discord."
    try:
        await notify("signalement_auto", "validation_atc", text, {"category": reports[0]["category"], "reason": reason, "reports": [
            {"report_id": r["id"], "user_id": r["target_id"], "discord_id": r["discord_id"], "name": r["target_name"], "detail": r["comment"]}
            for r in reports]}, path="/signalements")
    except Exception:  # the reports are on the site anyway
        logging.getLogger(__name__).exception("alert of the automatic reports")
