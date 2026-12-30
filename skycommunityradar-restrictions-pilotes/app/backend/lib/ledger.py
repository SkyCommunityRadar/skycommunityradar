"""History of the credits of the members: every line of `company_money` that changed a wallet (`pay`: received, or spent
when negative). Each member reads their own, the administrators read everybody's.

What was bought before the purchases were written down (30/12/2026) is not lost: `spent` is what was received minus what is
left, and `unlisted` is the part of it that has no line."""

import unicodedata

from lib.db import db
from lib.engine import aware

KINDS = ("vol", "controle", "classement", "badge", "prime", "achat", "pack")
PAGE = 40
_MOVES = {"user_id": {"$type": "string"}, "pay": {"$nin": [None, 0]}}


def _plain(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s.casefold()) if not unicodedata.combining(c)).strip()


async def totals(user_id: str) -> dict:
    u = await db.users.find_one({"id": user_id}, {"_id": 0, "wallet": 1}) or {}
    g = await db.company_money.aggregate([{"$match": {**_MOVES, "user_id": user_id}},
                                          {"$group": {"_id": {"$gt": ["$pay", 0]}, "n": {"$sum": "$pay"}}}]).to_list(2)
    won, listed = (next((x["n"] for x in g if x["_id"] is side), 0) for side in (True, False))
    wallet = u.get("wallet", 0)
    return {"wallet": wallet, "won": won, "spent": max(0, won - wallet), "unlisted": max(0, won + listed - wallet)}


async def page(user_id: str | None = None, search: str = "", kind: str | None = None, skip: int = 0) -> dict:
    """The movements, latest first; everybody's when `user_id` is None, with who each one belongs to."""
    q: dict = {**_MOVES, **({"kind": kind} if kind in KINDS else {})}
    if user_id:
        q["user_id"] = user_id
    elif word := _plain(search):
        names = db.users.find({}, {"_id": 0, "id": 1, "display_name": 1})
        q["user_id"] = {"$in": [u["id"] async for u in names if word in _plain(u.get("display_name") or "")]}
    rows = await db.company_money.find(q, {"_id": 0}).sort([("at", -1), ("id", -1)]).skip(skip).to_list(PAGE + 1)
    shown = rows[:PAGE]
    companies = {c["id"]: c["name"] async for c in db.companies.find({"id": {"$in": [r["company_id"] for r in shown if r.get("company_id")]}}, {"_id": 0, "id": 1, "name": 1})}
    members = {} if user_id else {u["id"]: u["display_name"] async for u in db.users.find({"id": {"$in": [r["user_id"] for r in shown]}}, {"_id": 0, "id": 1, "display_name": 1})}
    out = [{"id": r["id"], "kind": r["kind"], "amount": r["pay"], "detail": r.get("detail"), "company": companies.get(r.get("company_id")),
            "minutes": r.get("minutes"), "flights": len(r["flights"]) if "flights" in r else None, "days": r.get("days"), "at": aware(r["at"]),
            **({} if user_id else {"user_id": r["user_id"] if r["user_id"] in members else None, "user_name": members.get(r["user_id"], "Ancien membre")})}
           for r in shown]
    return {"rows": out, "next": skip + PAGE if len(rows) > PAGE else None, "totals": await totals(user_id) if user_id else None}
