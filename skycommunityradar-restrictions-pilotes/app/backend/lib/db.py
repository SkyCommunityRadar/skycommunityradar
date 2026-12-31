"""Shared Mongo handle — import `client`/`db` from here (server.py, routers, seed.py)."""

import logging
import os
from contextvars import ContextVar
from pathlib import Path

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING, IndexModel

load_dotenv(Path(__file__).parent.parent / ".env")

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
real_db = client[os.environ["DB_NAME"]]

# ---------- espace de formation (lib/training) ----------
# While a trainer is in a training profile, these collections are replaced by their own (« formation_<id>_flights »…).
# Everything not listed here is shared with the real site: accounts, settings, airport data, frequencies known…
SANDBOXED = frozenset({
    "flights", "events", "flight_tracks", "atc_positions", "atc_handovers", "preopenings", "planning",
    "planning_requests", "reviews", "review_snoozes", "review_dismissals", "reports", "absences", "announcements",
    "bot_outbox", "notepad_pages"})
_world: ContextVar[str | None] = ContextVar("training_world", default=None)


def sandbox_name(user_id: str, name: str) -> str:
    return f"formation_{user_id.replace('-', '')}_{name}"


def set_world(user_id: str | None) -> None:
    """None: the real site; a member id: their fictive space. Valid for the current request / task only."""
    _world.set(user_id)


def world() -> str | None:
    return _world.get()


class _Database:
    """The database handle used everywhere: real collections, or those of the current fictive space."""

    def __getitem__(self, name: str):
        w = _world.get()
        return real_db[sandbox_name(w, name) if w and name in SANDBOXED else name]

    def __getattr__(self, name: str):
        return self[name] if name in SANDBOXED else getattr(real_db, name)


db = _Database()

logger = logging.getLogger(__name__)

# One entry per collection: every field a route filters, sorts, or dedupes on. Applied by ensure_indexes() at startup.
INDEXES: dict[str, list[IndexModel]] = {
    "users": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("email", ASCENDING)], name="email_unique", unique=True,
                   partialFilterExpression={"email": {"$type": "string"}}),
        IndexModel([("discord_id", ASCENDING)], name="discord_id", unique=True,
                   partialFilterExpression={"discord_id": {"$type": "string"}}),
    ],
    "flights": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("phase", ASCENDING), ("updated_at", DESCENDING)], name="phase_updated"),
        IndexModel([("pilot_id", ASCENDING), ("updated_at", DESCENDING)], name="pilot_updated"),
        IndexModel([("callsign", ASCENDING), ("phase", ASCENDING)], name="callsign_phase"),
        IndexModel([("controllers", ASCENDING)], name="controllers"),
        IndexModel([("atc_done", ASCENDING)], name="atc_done"),
        IndexModel([("atc_parts.uid", ASCENDING)], name="atc_parts"),
        IndexModel([("company_id", ASCENDING), ("created_at", DESCENDING)], name="company",
                   partialFilterExpression={"company_id": {"$type": "string"}}),
    ],
    "events": [
        IndexModel([("actor_id", ASCENDING), ("at", DESCENDING)], name="actor_at"),
        IndexModel([("flight_id", ASCENDING), ("at", DESCENDING)], name="flight_at"),
        IndexModel([("at", DESCENDING)], name="at_desc"),
    ],
    "frequency_fixes": [  # frequency numbers corrected by an administrator (lib/handover)
        IndexModel([("key", ASCENDING)], name="key", unique=True),
    ],
    "app_ceilings": [  # corrections of the approach ceilings (lib/ceilings)
        IndexModel([("key", ASCENDING)], name="key", unique=True),
    ],
    "password_resets": [
        IndexModel([("hash", ASCENDING)], name="hash", unique=True),
        IndexModel([("expires_at", ASCENDING)], name="ttl", expireAfterSeconds=0),
    ],
    "oauth_states": [
        IndexModel([("state", ASCENDING)], name="state", unique=True),
        IndexModel([("expires_at", ASCENDING)], name="ttl", expireAfterSeconds=0),
    ],
    "notepad_pages": [
        IndexModel([("user_id", ASCENDING), ("id", ASCENDING)], name="user_page", unique=True),
    ],
    # virtual companies: one name, one code, one CEO; one company at a time for a member; one aircraft per registration
    "companies": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        *(IndexModel([(k, ASCENDING)], name=f"active_{k}", unique=True, partialFilterExpression={"active": True})
          for k in ("name_key", "code")),
        # several companies may be waiting for their CEO (ceo_id: null)
        IndexModel([("ceo_id", ASCENDING)], name="active_ceo", unique=True,
                   partialFilterExpression={"active": True, "ceo_id": {"$type": "string"}}),
    ],
    "company_members": [
        IndexModel([("user_id", ASCENDING)], name="active_user", unique=True, partialFilterExpression={"active": True}),
        IndexModel([("company_id", ASCENDING), ("active", ASCENDING)], name="company_active"),
        IndexModel([("user_id", ASCENDING), ("joined_at", DESCENDING)], name="user_joined"),
    ],
    "company_aircraft": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("reg", ASCENDING)], name="active_reg", unique=True, partialFilterExpression={"active": True}),
        IndexModel([("company_id", ASCENDING), ("active", ASCENDING)], name="company_active"),
    ],
    # money of the companies (lib/money): one single payment per flight, whatever happens
    "company_money": [
        IndexModel([("flight_id", ASCENDING)], name="one_per_flight", unique=True, partialFilterExpression={"flight_id": {"$type": "string"}}),
        IndexModel([("company_id", ASCENDING), ("at", DESCENDING)], name="company_at"),
        IndexModel([("user_id", ASCENDING), ("at", DESCENDING)], name="user_at"),
        IndexModel([("at", DESCENDING)], name="at"),
    ],
    # purchases in euros (lib/premium): accounting documents, never deleted with an account nor by a reset
    "euro_orders": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_created"),
        IndexModel([("discord_id", ASCENDING)], name="discord"),
        IndexModel([("payment", ASCENDING)], name="payment"),
        IndexModel([("paid_at", DESCENDING)], name="paid"),
    ],
    "reviews": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("author_id", ASCENDING), ("flight_id", ASCENDING), ("target_id", ASCENDING)], name="one_per_interaction", unique=True),
        IndexModel([("target_id", ASCENDING), ("status", ASCENDING)], name="target_status"),
    ],
    "revoked_tokens": [
        IndexModel([("jti", ASCENDING)], name="jti", unique=True),
        IndexModel([("exp", ASCENDING)], name="ttl", expireAfterSeconds=0),
    ],
    "atc_positions": [  # several positions per controller (APP + TWR + GND on one airport)
        IndexModel([("user_id", ASCENDING)], name="user_multi"),
        IndexModel([("callsign", ASCENDING)], name="callsign"),
        IndexModel([("airport", ASCENDING), ("type", ASCENDING)], name="airport_type"),
        IndexModel([("last_seen", ASCENDING)], name="last_seen"),
    ],
    "atc_sessions": [IndexModel([("user_id", ASCENDING), ("start", ASCENDING)], name="user_start", unique=True)],
    "atc_time": [IndexModel([("user_id", ASCENDING), ("start", ASCENDING)], name="user_start", unique=True)],
    # community events: a member signs up once, a position has one controller (lib/meetings)
    "community_events": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("end", ASCENDING)], name="end"),
    ],
    "event_signups": [
        IndexModel([("event_id", ASCENDING), ("user_id", ASCENDING)], name="event_user", unique=True),
        IndexModel([("event_id", ASCENDING), ("post", ASCENDING)], name="event_post", unique=True,
                   partialFilterExpression={"post": {"$type": "string"}}),
        IndexModel([("user_id", ASCENDING)], name="user"),
    ],
    "training_spaces": [IndexModel([("user_id", ASCENDING)], name="user_id", unique=True)],
    "atc_handovers": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("airport", ASCENDING), ("position", ASCENDING)], name="airport_position", unique=True),
        IndexModel([("to_user_id", ASCENDING)], name="to_user"),
    ],
    "frequencies": [IndexModel([("key", ASCENDING)], name="key", unique=True)],
    "planning": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("date", ASCENDING), ("start", ASCENDING)], name="date_start"),
        IndexModel([("callsign", ASCENDING), ("date", ASCENDING)], name="callsign_date"),
        IndexModel([("user_id", ASCENDING), ("date", ASCENDING)], name="user_date"),
    ],
    "planning_requests": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("slot_id", ASCENDING), ("status", ASCENDING)], name="slot_status"),
        IndexModel([("status", ASCENDING), ("requested_at", DESCENDING)], name="status_at"),
    ],
    "bot_outbox": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("sent_at", ASCENDING), ("created_at", ASCENDING)], name="pending"),
        IndexModel([("created_at", ASCENDING)], name="ttl", expireAfterSeconds=30 * 86400),
    ],
    "absences": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_created"),
        IndexModel([("kinds", ASCENDING), ("status", ASCENDING), ("start", ASCENDING)], name="kind_status_start"),
    ],
    "preopenings": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("status", ASCENDING), ("start_at", ASCENDING)], name="status_start"),
        IndexModel([("user_id", ASCENDING), ("status", ASCENDING)], name="user_status"),
    ],
    "ground": [IndexModel([("icao", ASCENDING)], name="icao", unique=True)],
    # replay: the recorded positions of each flight, read in time order (lib/tracks)
    "flight_tracks": [IndexModel([("flight_id", ASCENDING), ("t", ASCENDING)], name="flight_t")],
    "simbrief_drafts": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("created_at", ASCENDING)], name="ttl", expireAfterSeconds=3600),
    ],
}


async def ensure_indexes() -> None:
    try:  # MP Discord (lib/dm) : un message par clé
        await db.dm_sent.create_index("key", unique=True)
    except Exception as exc:
        logger.error("index dm_sent: %s", exc)
    # migration: the « Prêt au départ » phase no longer exists -> back to « Préparation »
    try:
        await db.flights.update_many({"phase": "pret_depart"}, {"$set": {"phase": "preparation"}})
        await db.flights.update_many({"prev_phase": "pret_depart"}, {"$set": {"prev_phase": "preparation"}})
    except Exception as exc:
        logger.error("migration pret_depart: %s", exc)
    # migration: training flights used to be mixed with the real ones; they now live in their own space (lib/training)
    try:
        await db.flights.update_many({"training": True, "phase": {"$nin": ["termine", "annule"]}},
                                     {"$set": {"phase": "annule"}, "$inc": {"version": 1}})
    except Exception as exc:
        logger.error("migration training flights: %s", exc)
    # migration: one controller used to hold a single position (unique index "user") — now several are allowed
    try:
        if "user" in await db.atc_positions.index_information():
            await db.atc_positions.drop_index("user")
    except Exception as exc:
        logger.error("drop atc_positions.user: %s", exc)
    # a company may now wait for its CEO: the old index refused a second one without a CEO
    try:
        if "active_ceo_id" in await db.companies.index_information():
            await db.companies.drop_index("active_ceo_id")
    except Exception as exc:
        logger.error("drop companies.active_ceo_id: %s", exc)
    # companies created before the money existed receive the starting amount
    try:
        from lib.economy import settings  # local import: lib.economy needs this module
        await db.companies.update_many({"cash": {"$exists": False}}, {"$set": {"cash": (await settings())["rules"]["start_cash"]}})
    except Exception as exc:
        logger.error("companies cash: %s", exc)
    for collection, models in INDEXES.items():
        for model in models:  # one at a time so a bad spec skips only itself
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:  # never block boot on an index; the log line names what to fix
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)