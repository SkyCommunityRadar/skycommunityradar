"""Every figure of the credits (lib/money, lib/badges, lib/shop), in one place. The Créateur changes them on the
administration page; what is written here is only the starting value.

A change is worth for what happens next: a flight is paid with the figures of the moment it is finished, an aircraft is
sold back according to the price really paid, a badge never pays twice. The protections against cheating (lib/hours,
lib/control) are not here: they cannot be changed from the site."""

import copy
import time

from lib.db import real_db
from lib.engine import aware, utcnow
from lib.shop import ITEMS

SIZES = {"leger": "Léger", "regional": "Régional", "moyen": "Moyen-courrier", "long": "Long-courrier", "geant": "Géant"}
GRADE_NAMES = {"eleve": "Élève", "copilote": "Copilote", "commandant": "Commandant"}
DEFAULTS: dict[str, dict[str, int]] = {
    "income": {"leger": 900, "regional": 2_100, "moyen": 3_600, "long": 6_600, "geant": 9_600},  # per hour under control
    "price": {"leger": 8_000, "regional": 25_000, "moyen": 50_000, "long": 120_000, "geant": 200_000},
    "grades": {"copilote": 10, "commandant": 50},  # hours in the company
    "pay": {"eleve": 300, "copilote": 450, "commandant": 750},  # per hour under control, until the CEO changes it
    # start_cash: cash of a new company; resale: % of the price paid; pay_share: % of what the flight brought, at most;
    # bonus_cap: bonuses per pilot and per calendar month
    "rules": {"start_cash": 150_000, "resale": 50, "pay_min": 150, "pay_max": 1_200, "pay_share": 60, "bonus_cap": 2_000},
    # Badges of the members that bring credits, once. For the badges of the pilots, the credits come when the goal is
    # reached with flights that earn (lib/hours.earns: finished, flown for real, with a controller), even if the badge
    # itself was won before. Not here: what can be had by waiting, or with the frequency left open.
    "badges": {"bien_guide": 300, "equipage": 200, "pilier": 500, "centurion": 1_000, "hexagone": 300, "globe": 500,
               "premier_contact": 100, "aiguilleur": 400, "maitre_ciel": 1_200, "apprecie": 500, "bon_conseil": 200,
               "premiere_mission": 100, "fidele_maison": 500, "galons": 800},
    # The same for the cash of a company.
    "company_badges": {"envol": 2_000, "cent_vols": 15_000, "cinq_cents_heures": 20_000, "petite_flotte": 5_000,
                       "grande_flotte": 20_000, "reseau": 10_000},
    "shop": {k: price for k, _, _, price in ITEMS},
}
MOST = 10_000_000  # credits
MOST_HOURS = 10_000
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


async def last_change() -> dict:
    d = await _doc(False)
    return {"by": d.get("by"), "at": aware(d.get("at"))}


def _limits(part: str, key: str) -> tuple[int, int]:
    if part == "grades":
        return 1, MOST_HOURS
    if key in ("resale", "pay_share"):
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
    return None


_PARTS = {"income": "gain par heure", "price": "prix d'achat", "grades": "heures pour le grade", "pay": "salaire de départ",
          "badges": "badge", "company_badges": "badge de compagnie", "shop": "boutique"}
_RULES = {"start_cash": "caisse de départ", "resale": "revente (%)", "pay_min": "salaire minimum", "pay_max": "salaire maximum",
          "pay_share": "part maximum du pilote (%)", "bonus_cap": "primes par mois"}


def differences(old: dict, new: dict, names: dict[str, str]) -> list[str]:
    """What changed, in words, for the journal."""
    names = {**SIZES, **GRADE_NAMES, **names}
    return [f"{_RULES[k] if part == 'rules' else f'{_PARTS[part]} {names.get(k, k)}'} {old[part][k]} → {n}"
            for part, values in new.items() for k, n in values.items() if old[part][k] != n]


async def save(v: dict[str, dict[str, int]], user: dict) -> None:
    """Only what differs from the starting values is written down."""
    changed = {p: d for p, values in v.items() if (d := {k: n for k, n in values.items() if n != DEFAULTS[p][k]})}
    await real_db.settings.update_one({"_id": "economy"}, {"$set": {"values": changed, "by": user["display_name"], "at": utcnow()}}, upsert=True)
    await _doc(True)
