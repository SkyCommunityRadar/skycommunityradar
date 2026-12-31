"""Purchases in euros (Stripe): collections of the shop that credits cannot buy, and packs of credits for a member or for
the company of a CEO. Looks and credits only: no level, no advantage on the radar, no place in the ranking.

How a purchase goes: an order is written down here (`euro_orders`, « pending »), the member pays on the page of Stripe,
then Stripe itself is asked whether the order is paid (`settle`). What the browser says is never believed, and no card
number ever reaches this server. `settle` is called by the message of Stripe (routers/shop, signed) and when the member
comes back; it may run any number of times. What an order gives carries the mark of the order (`paid_orders` on the
account or on the company): never given twice, and given back after an account that was deleted or a reset of the site.

Keys: STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET in backend/.env, nowhere else. With a test key (sk_test_…) only the
Créateur can buy, with the test cards of Stripe. Orders are kept: they are accounting documents."""

import hashlib
import hmac
import logging
import os
import re
import time
import uuid
from datetime import datetime, time as clock, timedelta, timezone

import httpx

from lib import dm, shop
from lib.db import real_db
from lib.engine import aware, utcnow

log = logging.getLogger(__name__)
API = "https://api.stripe.com/v1"
TERMS = "30/12/2026"  # version of the terms (frontend: pages/Terms.tsx), written on each order
# Time to be paid back. A pack: 14 days, set by the law, as long as the credits are not spent (the right on a virtual currency cannot
# be waived). A collection: the buyer gives up the legal period by ticking the box (digital content delivered at once,
# Code de la consommation, L. 221-28), and we still pay back for 24 hours. The box, the message below and pages/Terms.tsx say so.
WITHDRAW_DAYS = 14
SET_HOURS = 24
CENTS = (100, 20_000)  # a price, at least and at most
CREDITS = (100, 10_000_000)

# key, kind, name, cents to begin with, credits to begin with
_P = [
    *((c["key"], "set", c["name"], cents, 0) for c, cents in zip(shop.PRESTIGE, (299, 399, 499, 599))),
    ("pack_1", "credits", "Décollage", 199, 10_000),
    ("pack_2", "credits", "Montée", 499, 30_000),
    ("pack_3", "credits", "Croisière", 999, 70_000),
    ("pack_4", "credits", "Stratosphère", 1_499, 110_000),
    ("flotte_1", "company", "Trésorerie", 499, 60_000),
    ("flotte_2", "company", "Expansion", 999, 140_000),
    ("flotte_3", "company", "Grande flotte", 1_499, 320_000),
]
PRODUCTS = {k: {"key": k, "kind": kind, "name": n, "cents": c, "credits": cr} for k, kind, n, c, cr in _P}
DEFAULTS = {"prices": {k: p["cents"] for k, p in PRODUCTS.items()}, "credits": {k: p["credits"] for k, p in PRODUCTS.items() if p["credits"]},
            "cap": 5_000}  # cap: spent at most by a member in 30 days, in cents
# The first figures. Settings saved at that time (without `changes_only`) hold every price, even those nobody had touched:
# these follow the new ones.
_FIRST = {"prices": {"obsidienne": 399, "supersonique": 499, "pack_4": 1_999, "flotte_3": 1_999},
          "credits": {"pack_1": 6_000, "pack_2": 17_000, "pack_3": 38_000, "pack_4": 85_000}}
# What the law asks to show about who sells (pages/Terms.tsx): key, label, needed
SELLER = [("name", "Nom et prénom, ou nom de l'association", True), ("status", "Statut", True), ("siren", "SIREN, SIRET ou numéro RNA", True),
          ("address", "Adresse", True), ("email", "E-mail de contact", True), ("phone", "Téléphone", True), ("vat", "TVA", True),
          ("host", "Hébergeur du site (nom, adresse, téléphone)", True), ("mediator", "Médiateur de la consommation (nom et site)", True)]
VAT = "TVA non applicable, article 293 B du CGI"
SITE = {"name": "SkyCommunity", "host": "M-Heberge AVON, Chemin de Riantbosson 19, 1217 Meyrin, Suisse, +41 79 954 77 71"}
NOTICE = ("name", "email", "host")  # all that is public while nothing is sold: the site of volunteers


class StripeError(Exception):
    """Stripe refused or did not answer; `code`: its own word for it."""

    def __init__(self, text: str, code: str = ""):
        super().__init__(text)
        self.code = code


# ---------- settings ----------

def secret() -> str:
    return os.environ.get("STRIPE_SECRET_KEY", "").strip()


def hook_secret() -> str:
    return os.environ.get("STRIPE_WEBHOOK_SECRET", "").strip()


def testing() -> bool:
    return secret().startswith(("sk_test_", "rk_test_"))


async def settings() -> dict:
    d = await real_db.settings.find_one({"_id": "euros"}) or {}
    first = {} if d.get("changes_only") else _FIRST
    out = {k: {**DEFAULTS[k], **{x: v for x, v in (d.get(k) or {}).items() if x in DEFAULTS[k] and v != first.get(k, {}).get(x)}} for k in ("prices", "credits")}
    return {**out, "cap": d.get("cap", DEFAULTS["cap"]), "open": bool(d.get("open")), "seller": {"vat": VAT, **SITE, **(d.get("seller") or {})}}


def changes(v: dict) -> dict:
    """What is written down: only the prices that differ from the starting ones."""
    return {**v, "changes_only": True, **{k: {x: n for x, n in v[k].items() if n != DEFAULTS[k][x]} for k in ("prices", "credits")}}


def problem(v: dict) -> str | None:
    """Why these settings cannot be saved."""
    for part, (low, high) in (("prices", CENTS), ("credits", CREDITS)):
        if set(v[part]) != set(DEFAULTS[part]) or any(not low <= n <= high for n in v[part].values()):
            return "Un prix va de 1 à 200 € et un pack de 100 à 10 000 000 crédits."
    if not 500 <= v["cap"] <= 100_000:
        return "Le plafond va de 5 à 1 000 €."
    s = v["seller"]
    if s.get("siren") and not re.fullmatch(r"\d{9}|\d{14}|[Ww]\d{9}", re.sub(r"[\s.]", "", s["siren"])):
        return "SIREN : 9 chiffres, SIRET : 14 chiffres, RNA d'une association : W et 9 chiffres."
    if s.get("email") and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", s["email"]):
        return "L'e-mail de contact n'est pas complet."
    return None


def notice(cfg: dict) -> dict:
    """Who keeps the site, when nothing is sold. What is empty is not shown."""
    return {k: v for k in NOTICE if (v := (cfg["seller"].get(k) or SITE.get(k, "")).strip())}


def missing(cfg: dict) -> list[str]:
    """What is still needed before anyone can buy."""
    out = []
    if not secret():
        out.append("La clé secrète de Stripe (STRIPE_SECRET_KEY)")
    elif testing():
        out.append("La clé secrète réelle de Stripe : celle en place est une clé de test")
    if not hook_secret():
        out.append("Le secret du webhook de Stripe (STRIPE_WEBHOOK_SECRET)")
    return out + [label for k, label, need in SELLER if need and not (cfg["seller"].get(k) or "").strip()]


def may_buy(cfg: dict, creator: bool) -> bool:
    if not secret():
        return False
    return creator if testing() else cfg["open"] and not missing(cfg)


# ---------- Stripe ----------

async def _stripe(method: str, path: str, data: dict | None = None, once: str | None = None) -> dict:
    """`once`: the same request sent twice with the same word counts once at Stripe."""
    try:
        async with httpx.AsyncClient(timeout=20) as c:
            r = await c.request(method, f"{API}{path}", data=data, auth=(secret(), ""), headers={"Idempotency-Key": once} if once else None)
        body = r.json()
    except (httpx.HTTPError, ValueError) as e:
        raise StripeError(type(e).__name__) from e
    if r.status_code >= 400:
        err = body.get("error") or {}
        raise StripeError(f"{r.status_code} {err.get('type', '')} {err.get('code', '')}".strip(), err.get("code") or "")
    return body


def signed(body: bytes, header: str, now: float | None = None) -> bool:
    """The message really comes from Stripe, and has just been sent (5 minutes)."""
    parts = [p.split("=", 1) for p in header.split(",") if "=" in p]
    t = next((v for k, v in parts if k.strip() == "t"), "")
    if not hook_secret() or not t.isdigit() or abs((now or time.time()) - int(t)) > 300:
        return False
    good = hmac.new(hook_secret().encode(), t.encode() + b"." + body, hashlib.sha256).hexdigest()
    return any(hmac.compare_digest(good.encode(), v.strip().encode()) for k, v in parts if k.strip() == "v1")


# ---------- orders ----------

def _mine(user: dict) -> dict:
    """Orders of a member, found again by their Discord account after an account that was deleted."""
    who = [{"user_id": user["id"]}, *([{"discord_id": user["discord_id"]}] if user.get("discord_id") else [])]
    return {"$or": who, "live": not testing()} if secret() else {"$or": who}


def number(o: dict) -> str:
    return f"SR-{o['id'][:8].upper()}"


def euros(cents: int) -> str:
    return f"{cents // 100},{cents % 100:02d} €"


def until(o: dict) -> datetime:
    """Last moment to be paid back. A pack: midnight, in Paris, at the end of the 14th day after the purchase."""
    if o["kind"] == "set":
        return aware(o["paid_at"]) + timedelta(hours=SET_HOURS)
    day = aware(o["paid_at"]).astimezone(shop.PARIS).date() + timedelta(days=WITHDRAW_DAYS + 1)
    return datetime.combine(day, clock(), shop.PARIS).astimezone(timezone.utc)


def public(o: dict) -> dict:
    """An order as its buyer sees it."""
    now = utcnow()
    return {"id": o["id"], "number": number(o), "product": o["product"], "kind": o["kind"], "name": o["name"], "credits": o["credits"], "cents": o["cents"],
            "status": o["status"], "at": aware(o.get("paid_at") or o["created_at"]), "refunded_at": aware(o.get("refunded_at")), "test": not o["live"], "terms": o["terms"],
            "until": until(o) if o.get("paid_at") else None, "can_withdraw": bool(o["status"] in ("paid", "refunding") and now < until(o))}


async def spent(user: dict) -> int:
    """Paid in the last 30 days, in cents."""
    since = utcnow() - timedelta(days=30)
    return sum([o["cents"] async for o in real_db.euro_orders.find({**_mine(user), "status": {"$in": ["paid", "disputed"]}, "paid_at": {"$gte": since}}, {"cents": 1})])


async def company_of(user_id: str) -> dict | None:
    return await real_db.companies.find_one({"ceo_id": user_id, "active": True}, {"_id": 0, "id": 1, "name": 1, "cash": 1})


async def catalogue(user: dict, creator: bool) -> dict:
    """What this member can buy in euros today, and what they have bought."""
    cfg = await settings()
    buy, company = may_buy(cfg, creator), await company_of(user["id"])
    rows = [{"key": k, "kind": p["kind"], "name": p["name"], "cents": cfg["prices"][k], "credits": cfg["credits"].get(k, 0)}
            for k, p in PRODUCTS.items() if buy and (p["kind"] != "company" or company)]
    orders = await real_db.euro_orders.find({**_mine(user), "paid_at": {"$ne": None}}, {"_id": 0}).sort("paid_at", -1).to_list(200)
    return {"open": buy, "test": buy and testing(), "products": rows, "orders": [public(o) for o in orders], "company": company and company["name"],
            "left": max(0, cfg["cap"] - await spent(user)) if buy else 0, "cap": cfg["cap"],
            "rate": max((cfg["prices"][k] / n for k, n in cfg["credits"].items() if PRODUCTS[k]["kind"] == "credits"), default=0) if buy else 0}


async def checkout(user: dict, product: str, base: str, lang: str) -> str:
    """Writes the order down and returns the address of the page of Stripe where it is paid."""
    p, cfg, now = PRODUCTS[product], await settings(), utcnow()
    company = await company_of(user["id"]) if p["kind"] == "company" else None
    cents, n = cfg["prices"][product], cfg["credits"].get(product, 0)
    same = {"user_id": user["id"], "product": product, "status": "pending", "cents": cents, "credits": n, "live": not testing(), "lang": lang,
            "company_id": company and company["id"]}
    if (o := await real_db.euro_orders.find_one({**same, "url": {"$type": "string"}, "created_at": {"$gte": now - timedelta(minutes=25)}}, sort=[("created_at", -1)])):
        return o["url"]  # two clicks, or a page left and opened again: the same payment
    oid = str(uuid.uuid4())
    await real_db.euro_orders.insert_one({**same, "id": oid, "discord_id": user.get("discord_id"), "buyer": user["display_name"], "kind": p["kind"], "name": p["name"],
                                          "terms": TERMS, "waived": p["kind"] == "set", "created_at": now, "paid_at": None, "url": None, "session": None, "payment": None})
    en = lang == "en"
    title = {"set": f"SkyRadar - Collection {p['name']}", "credits": f"SkyRadar - {n:,} {'credits' if en else 'crédits'}".replace(",", " "),
             "company": f"SkyRadar - {n:,} {'credits for' if en else 'crédits pour'} {company['name'] if company else ''}".replace(",", " ")}[p["kind"]]
    back = f"{base}/{'compagnie' if p['kind'] == 'company' else 'boutique'}"
    s = await _stripe("POST", "/checkout/sessions", {
        "mode": "payment", "client_reference_id": oid, "metadata[order]": oid, "locale": "en" if en else "fr", "submit_type": "pay",
        "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": "eur", "line_items[0][price_data][unit_amount]": str(cents),
        "line_items[0][price_data][product_data][name]": title, "payment_intent_data[description]": f"{title} ({number({'id': oid})})",
        "payment_intent_data[metadata][order]": oid, "expires_at": str(int(now.timestamp()) + 31 * 60),
        "success_url": f"{back}?achat={oid}", "cancel_url": f"{back}?achat=annule",
        "custom_text[submit][message]": "Order with obligation to pay." if en else "Commande avec obligation de paiement."}, once=f"order-{oid}")
    await real_db.euro_orders.update_one({"id": oid}, {"$set": {"session": s["id"], "url": s["url"]}})
    return s["url"]


# ---------- what an order gives ----------

def _where(o: dict, user_id: str):
    return (real_db.companies, o["company_id"], "cash") if o["kind"] == "company" else (real_db.users, user_id, "wallet")


async def _line(o: dict, user_id: str, sign: int) -> None:
    """The movement, in the history of the credits (lib/ledger) or in the accounts of the company (lib/money)."""
    mine = o["kind"] == "credits"
    await real_db.company_money.insert_one({"id": str(uuid.uuid4()), "company_id": None if mine else o["company_id"], "kind": "pack", "at": utcnow(), "detail": o["name"],
                                            "cash": 0 if mine else sign * o["credits"], **({"user_id": user_id, "pay": sign * o["credits"]} if mine else {})})


async def _give(o: dict, user_id: str) -> bool:
    """True when it has just been given; an order already given changes nothing."""
    col, key, purse = _where(o, user_id)
    change: dict = {"$push": {"paid_orders": o["id"]}}
    if o["kind"] == "set":
        pieces = shop.pieces(o["product"])
        change |= {"$addToSet": {"items": {"$each": [i[0] for i in pieces]}}, "$set": {f"style.{i[1]}": i[0] for i in pieces}}
    else:
        change["$inc"] = {purse: o["credits"]}
    r = await col.update_one({"id": key, "paid_orders": {"$ne": o["id"]}}, change)
    if r.modified_count and o["kind"] != "set":
        await _line(o, user_id, 1)
    return bool(r.modified_count)


async def _take_back(o: dict, only_unspent: bool = False) -> bool:
    """`only_unspent`: a pack of credits is taken back only if it is all there."""
    col, key, purse = _where(o, o["user_id"])
    q: dict = {"id": key, "paid_orders": o["id"]}
    change: dict = {"$pull": {"paid_orders": o["id"]}}
    if o["kind"] == "set":
        if not await real_db.euro_orders.find_one({"user_id": o["user_id"], "product": o["product"], "status": "paid", "id": {"$ne": o["id"]}}, {"_id": 1}):
            earned = await real_db.company_money.distinct("detail", {"user_id": o["user_id"], "kind": "achat"})  # a piece once paid in credits stays
            change["$pull"]["items"] = {"$in": [i[0] for i in shop.pieces(o["product"]) if i[2] not in earned]}
    else:
        change["$inc"] = {purse: -o["credits"]}
        if only_unspent:
            q[purse] = {"$gte": o["credits"]}
    r = await col.update_one(q, change)
    if r.modified_count and o["kind"] != "set":
        await _line(o, o["user_id"], -1)
    return bool(r.modified_count)


async def restore(user: dict) -> None:
    """Gives again what was paid and is no longer on the account: account deleted, reset of the site, or server that stopped
    just after a payment."""
    async for o in real_db.euro_orders.find({**_mine(user), "status": "paid"}, {"_id": 0}):
        if o["user_id"] != user["id"]:
            await real_db.euro_orders.update_one({"id": o["id"]}, {"$set": {"user_id": user["id"]}})
        await _give(o, user["id"])


# ---------- payment, refund ----------

async def settle(oid: str) -> dict | None:
    """Asks Stripe whether this order is paid, and gives what was bought. Safe to call again."""
    o = await real_db.euro_orders.find_one({"id": oid}, {"_id": 0})
    if not o or o["status"] != "pending" or not o["session"]:
        if o and o["status"] == "paid":
            await _give(o, o["user_id"])  # the server may have stopped between the two
        return o
    s = await _stripe("GET", f"/checkout/sessions/{o['session']}")
    if s.get("payment_status") != "paid":
        return o
    if (s.get("metadata") or {}).get("order") != oid or s.get("amount_total") != o["cents"] or s.get("currency") != "eur" or bool(s.get("livemode")) != o["live"]:
        log.error("Paiement qui ne correspond pas à la commande %s", number(o))
        return o
    r = await real_db.euro_orders.update_one({"id": oid, "status": "pending"}, {"$set": {"status": "paid", "paid_at": utcnow(), "payment": s.get("payment_intent")}})
    o = await real_db.euro_orders.find_one({"id": oid}, {"_id": 0})
    if not r.modified_count:
        return o
    if o["kind"] == "set":  # bought twice in two windows: the second one is paid back at once
        first = await real_db.euro_orders.find_one({"user_id": o["user_id"], "product": o["product"], "status": "paid", "live": o["live"]}, sort=[("paid_at", 1), ("id", 1)])
        if first and first["id"] != oid:
            await refund(o)
            return await real_db.euro_orders.find_one({"id": oid}, {"_id": 0})
    await _give(o, o["user_id"])
    what = {"set": f"la collection {o['name']}", "credits": f"{o['credits']:,} crédits".replace(",", " "), "company": f"{o['credits']:,} crédits pour votre compagnie".replace(",", " ")}[o["kind"]]
    seller = (await settings())["seller"]
    asked, button = ("Vous avez demandé à recevoir votre achat tout de suite et renoncé au délai légal de rétractation de 14 jours. SkyRadar vous rembourse quand même si vous changez d'avis,",
                     "Me faire rembourser") if o["kind"] == "set" else ("Vous avez demandé à recevoir vos crédits tout de suite. Vous pouvez renoncer à cet achat et être remboursé", "Renoncer au contrat ici")
    rule = "" if o["kind"] == "set" else ", tant que ces crédits ne sont pas dépensés"
    await _tell(o, "achat", "Merci pour votre achat", f"Vous avez reçu {what}.\nCommande {number(o)} · {euros(o['cents'])} TTC · payée le {aware(o['paid_at']).astimezone(shop.PARIS):%d/%m/%Y à %H:%M}\n"
                f"Vendeur : {seller.get('name') or 'SkyRadar'}{', ' + seller['email'] if seller.get('email') else ''}. {seller.get('vat', '')}\n"
                f"{asked} jusqu'au {until(o).astimezone(shop.PARIS) - timedelta(seconds=o["kind"] != "set"):%d/%m/%Y à %H:%M}{rule} : Boutique, « Mes achats en euros », « {button} ».\nConditions de vente du {o['terms']}.", "/conditions-de-vente")
    return o


async def _tell(o: dict, key: str, title: str, body: str, path: str) -> None:
    try:
        await dm.push(f"{key}-{o['id']}", o.get("discord_id"), title, body, path)
    except Exception:  # a private message that fails never stops a purchase
        log.exception("MP d'achat")


async def refund(o: dict) -> bool:
    """Pays an order back through Stripe, True when it has just been done. Raises StripeError when it could not."""
    if o["live"] == (not testing()) and o["payment"]:  # an order of the test mode is not known by the real key
        try:
            await _stripe("POST", "/refunds", {"payment_intent": o["payment"], "reason": "requested_by_customer", "metadata[order]": o["id"]}, once=f"refund-{o['id']}")
        except StripeError as e:
            if e.code != "charge_already_refunded":
                raise
    r = await real_db.euro_orders.update_one({"id": o["id"], "status": {"$ne": "refunded"}}, {"$set": {"status": "refunded", "refunded_at": utcnow()}})
    return bool(r.modified_count)


async def withdraw(o: dict) -> str | None:
    """The buyer changes their mind: what was bought is taken back, then paid back. None when done, otherwise why not."""
    r = await real_db.euro_orders.update_one({"id": o["id"], "status": "paid"}, {"$set": {"status": "refunding"}})
    if r.modified_count and not await _take_back(o, only_unspent=o["kind"] != "set"):
        await real_db.euro_orders.update_one({"id": o["id"], "status": "refunding"}, {"$set": {"status": "paid"}})
        return "spent"
    try:
        done = await refund(o)
    except StripeError as e:
        log.error("Remboursement refusé par Stripe (%s) : %s", number(o), e)
        # given again at once: nobody is left without the purchase and without the money
        if (await real_db.euro_orders.update_one({"id": o["id"], "status": "refunding"}, {"$set": {"status": "paid"}})).modified_count:
            await _give(o, o["user_id"])
        return "stripe"
    if not done:  # another click, at the same moment, has done it
        return None
    now = utcnow().astimezone(shop.PARIS)
    await _tell(o, "retractation", "Achat remboursé", f"Nous avons bien reçu votre demande le {now:%d/%m/%Y à %H:%M} : commande {number(o)}, {o['name']}, {euros(o['cents'])}.\n"
                "Le remboursement est parti vers votre moyen de paiement. Il apparaît en général sous 5 à 10 jours.", "/boutique")
    return None


async def event(e: dict) -> None:
    """A message of Stripe whose signature is good."""
    kind, x = e.get("type", ""), (e.get("data") or {}).get("object") or {}
    if kind in ("checkout.session.completed", "checkout.session.async_payment_succeeded"):
        if oid := (x.get("metadata") or {}).get("order"):
            await settle(oid)
        return
    if kind not in ("charge.refunded", "charge.dispute.created", "charge.dispute.closed") or not x.get("payment_intent"):
        return
    o = await real_db.euro_orders.find_one({"payment": x["payment_intent"]}, {"_id": 0})
    if not o:
        return
    if kind == "charge.refunded":
        if x.get("refunded"):  # all of it, from the site or from the page of Stripe
            r = await real_db.euro_orders.update_one({"id": o["id"], "status": {"$ne": "refunded"}}, {"$set": {"status": "refunded", "refunded_at": utcnow()}})
            if r.modified_count:
                await _take_back(o)
    elif kind == "charge.dispute.created":  # the bank takes the money back while it looks into it
        if (await real_db.euro_orders.update_one({"id": o["id"], "status": "paid"}, {"$set": {"status": "disputed"}})).modified_count:
            await _take_back(o)
    elif x.get("status") == "won":
        if (await real_db.euro_orders.update_one({"id": o["id"], "status": "disputed"}, {"$set": {"status": "paid"}})).modified_count:
            await _give(o, o["user_id"])
