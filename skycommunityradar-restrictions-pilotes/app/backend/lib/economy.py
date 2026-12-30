"""Every figure of the credits (lib/money, lib/atc_pay, lib/rank_bonus, lib/badges, lib/shop), in one place. The Créateur changes them on the
administration page; what is written here is only the starting value.

A change is worth for what happens next: a flight is paid with the figures of the moment it is finished, an aircraft is
sold back according to the price really paid, a badge never pays twice. The protections against cheating (lib/hours,
lib/control) are not here: they cannot be changed from the site."""

import copy
import time
from datetime import datetime, timedelta

from lib.db import real_db
from lib.engine import aware, utcnow
from lib.shop import COLLECTIONS, ITEMS, STEP, STEPS

SIZES = {"leger": "Léger", "regional": "Régional", "moyen": "Moyen-courrier", "long": "Long-courrier", "geant": "Géant"}
GRADE_NAMES = {"eleve": "Élève", "copilote": "Copilote", "commandant": "Commandant"}
DEFAULTS: dict[str, dict[str, int]] = {
    "income": {"leger": 900, "regional": 2_100, "moyen": 3_600, "long": 6_600, "geant": 9_600},  # per hour under control
    "price": {"leger": 8_000, "regional": 25_000, "moyen": 50_000, "long": 120_000, "geant": 200_000},
    "grades": {"copilote": 10, "commandant": 50},  # hours in the company
    "pay": {"eleve": 300, "copilote": 400, "commandant": 500},  # per hour under control, until the CEO changes it
    # start_cash: cash of a new company; resale: % of the price paid; pay_share: % of what the flight brought, at most;
    # bonus_cap: bonuses per pilot and per calendar month; full_hours: paid in full each week, pilot and controller
    # together, then extra_pay % of the pay (`worth`)
    "rules": {"start_cash": 50_000, "resale": 50, "pay_min": 150, "pay_max": 600, "pay_share": 60, "bonus_cap": 2_000,
              "full_hours": 10, "extra_pay": 25},
    # Controllers (lib/atc_pay): per hour with traffic, by level; then for each flight controlled.
    "atc": {"debutant": 300, "confirme": 400, "expert": 500, "flight": 25},
    # Bonus of the ranking (lib/rank_bonus): per day spent at a place, pilots and controllers alike. The podium only.
    "rank": {"first": 40, "second": 25, "third": 15},
    # Badges of the members that bring credits, once. For the badges of the pilots, the credits come when the goal is
    # reached with flights that earn (lib/hours.earns: finished, flown for real, with a controller), even if the badge
    # itself was won before. Not here: what can be had by waiting, or with the frequency left open.
    "badges": {"bien_guide": 300, "equipage": 200, "pilier": 500, "centurion": 1_000, "hexagone": 300, "globe": 500,
               "tour_monde": 1_000, "hubs": 400,
               "premier_contact": 100, "aiguilleur": 400, "maitre_ciel": 1_200, "frontieres": 300,
               "continents": 1_200, "cour_grands": 100, "habitue": 500, "remise_gaz_atc": 100, "heure_pointe": 300,
               # 0: nothing proves the language really spoken; the Créateur may still give an amount
               "anglais": 0, "accent": 0, "veilleur": 0, "apprecie": 500, "bon_conseil": 200,
               "premiere_mission": 100, "fidele_maison": 500, "galons": 800},
    # The same for the cash of a company.
    "company_badges": {"envol": 2_000, "cent_vols": 15_000, "cinq_cents_heures": 20_000, "petite_flotte": 5_000,
                       "grande_flotte": 20_000, "reseau": 10_000},
    "shop": {k: price for k, _, _, price, _ in ITEMS},
    "shop_level": {c["key"]: STEP.get(c["key"], 0) for c in COLLECTIONS},  # level asked to buy (lib/shop.STEPS)
}
MOST = 10_000_000  # credits
MOST_HOURS = 10_000
WEEK_HOURS = 168  # hours in a week: paid in full whatever happens
CACHE_S = 3.0

_cache: dict = {"at": 0.0, "doc": None}


async def _doc(fresh: bool) -> dict:
    if fresh or _cache["doc"] is None or time.monotonic() - _cache["at"] > CACHE_S:
        _cache["doc"] = await real_db.settings.find_one({"_id": "economy"}) or {}
        _cache["at"] = time.monotonic()
    return _cache["doc"]


async def settings(fresh: bool = False) -> dict[str, dict[str, int]]:
    """The figures in force: the starting values, corrected by the Créateur."""
    changed = (await _doc(fresh)).get("values") or {}
    out = copy.deepcopy(DEFAULTS)
    for part, values in out.items():
        for k, v in (changed.get(part) or {}).items():
            if k in values:
                values[k] = v
    return out


async def week_hours(user_id: str, now: datetime | None = None) -> float:
    """Hours already paid to this member since Monday (UTC), flown and controlled."""
    now = now or utcnow()
    monday = (now - timedelta(days=now.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
    rows = await real_db.company_money.aggregate([{"$match": {"user_id": user_id, "at": {"$gte": monday}, "kind": {"$in": ["vol", "controle"]}}},
                                                  {"$group": {"_id": None, "n": {"$sum": "$minutes"}}}]).to_list(1)
    return (rows[0]["n"] or 0) / 60 if rows else 0.0


def worth(hours: float, before: float, cfg: dict) -> float:
    """Hours to pay: in full up to `full_hours` in the week, the others at `extra_pay` %. Nobody earns the whole shop by
    leaving the site on all day, and controlling more always brings something more."""
    full = min(hours, max(0.0, cfg["rules"]["full_hours"] - before))
    return full + (hours - full) * cfg["rules"]["extra_pay"] / 100


async def last_change() -> dict:
    d = await _doc(False)
    return {"by": d.get("by"), "at": aware(d.get("at"))}


def _limits(part: str, key: str) -> tuple[int, int]:
    if part == "grades":
        return 1, MOST_HOURS
    if part == "shop_level":
        return 0, len(STEPS) - 1
    if key == "full_hours":
        return 1, WEEK_HOURS
    if key in ("resale", "pay_share", "extra_pay"):
        return 0, 100
    return (1 if part in ("price", "shop") else 0), MOST


def problem(v: dict[str, dict[str, int]]) -> str | None:
    """None when these figures can be used, otherwise why not."""
    if v.keys() != DEFAULTS.keys() or any(v[p].keys() != DEFAULTS[p].keys() for p in DEFAULTS):
        return "Réglages incomplets : rechargez la page."
    for part, values in v.items():
        for k, n in values.items():
            low, high = _limits(part, k)
            if not low <= n <= high:
                return f"Montant hors limites : entre {low} et {high}."
    if v["grades"]["copilote"] >= v["grades"]["commandant"]:
        return "Le grade Commandant doit demander plus d'heures que le grade Copilote."
    r, pay = v["rules"], v["pay"]
    if r["pay_min"] > r["pay_max"]:
        return "Le salaire minimum ne peut pas dépasser le salaire maximum."
    if not pay["eleve"] <= pay["copilote"] <= pay["commandant"]:
        return "Un grade plus élevé ne peut pas être moins payé."
    if pay["eleve"] < r["pay_min"] or pay["commandant"] > r["pay_max"]:
        return "Les salaires de départ doivent rester entre le minimum et le maximum."
    if not v["atc"]["debutant"] <= v["atc"]["confirme"] <= v["atc"]["expert"]:
        return "Un niveau ATC plus élevé ne peut pas être moins payé."
    if not v["rank"]["first"] >= v["rank"]["second"] >= v["rank"]["third"]:
        return "Une meilleure place ne peut pas être moins payée."
    return None


ATC_NAMES = {"debutant": "Débutant", "confirme": "Confirmé", "expert": "Expert", "flight": "par vol contrôlé"}
RANK_NAMES = {"first": "1re place", "second": "2e place", "third": "3e place"}
_PARTS = {"atc": "paie ATC", "rank": "prime de classement", "income": "gain par heure", "price": "prix d'achat", "grades": "heures pour le grade", "pay": "salaire de départ",
          "badges": "badge", "company_badges": "badge de compagnie", "shop": "boutique", "shop_level": "niveau demandé"}
_RULES = {"start_cash": "caisse de départ", "resale": "revente (%)", "pay_min": "salaire minimum", "pay_max": "salaire maximum",
          "pay_share": "part maximum du pilote (%)", "bonus_cap": "primes par mois",
          "full_hours": "heures payées en entier par semaine", "extra_pay": "paie au-delà (%)"}


def differences(old: dict, new: dict, names: dict[str, str]) -> list[str]:
    """What changed, in words, for the journal."""
    names = {**SIZES, **GRADE_NAMES, **ATC_NAMES, **RANK_NAMES, **names}
    levels = ["tous"] + [s[0] for s in STEPS[1:]]
    return [f"{_PARTS[part]} {next(c['name'] for c in COLLECTIONS if c['key'] == k)} : {levels[old[part][k]]} → {levels[n]}" if part == "shop_level" else
            f"{_RULES[k] if part == 'rules' else f'{_PARTS[part]} {names.get(k, k)}'} {old[part][k]} → {n}"
            for part, values in new.items() for k, n in values.items() if old[part][k] != n]


async def save(v: dict[str, dict[str, int]], user: dict) -> None:
    """Only what differs from the starting values is written down."""
    changed = {p: d for p, values in v.items() if (d := {k: n for k, n in values.items() if n != DEFAULTS[p][k]})}
    await real_db.settings.update_one({"_id": "economy"}, {"$set": {"values": changed, "by": user["display_name"], "at": utcnow()}}, upsert=True)
    await _doc(True)
