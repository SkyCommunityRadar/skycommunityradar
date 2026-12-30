"""Client AirportDB.io — données terrain stables (pistes, fréquences, nom, élévation).

Variable d'environnement : AIRPORT_DB_TOKEN
Doc : https://airportdb.io/api/v1/airport/{ICAO}?apiToken=...
"""

from __future__ import annotations

import logging
import os
import time
from typing import Any

import httpx

log = logging.getLogger(__name__)

AIRPORT_DB_TOKEN = (os.getenv("AIRPORT_DB_TOKEN") or "").strip()
_BASE = "https://airportdb.io/api/v1/airport"
_cache: dict[str, tuple[float, dict[str, Any]]] = {}
_TTL = 6 * 3600  # 6 h — données terrain stables


def configured() -> bool:
    return bool(AIRPORT_DB_TOKEN)


async def fetch_airport(icao: str) -> dict[str, Any] | None:
    code = (icao or "").upper().strip()[:4]
    if len(code) < 4:
        return None
    now = time.monotonic()
    hit = _cache.get(code)
    if hit and now - hit[0] < _TTL:
        return hit[1]
    if not AIRPORT_DB_TOKEN:
        log.debug("AIRPORT_DB_TOKEN absent - AirportDB ignoré pour %s", code)
        return None
    url = f"{_BASE}/{code}"
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            r = await client.get(url, params={"apiToken": AIRPORT_DB_TOKEN})
            if r.status_code != 200:
                log.warning("AirportDB %s → HTTP %s", code, r.status_code)
                return None
            data = r.json()
            if not isinstance(data, dict) or not data.get("ident"):
                return None
            _cache[code] = (now, data)
            return data
    except Exception as e:
        log.warning("AirportDB %s: %s", code, e)
        return None


def _heading(raw: Any, ident: str) -> float:
    """Cap vrai de la piste : valeur AirportDB si elle existe, sinon déduit de l'identifiant (08L → 80°).
    Un cap absent ne doit JAMAIS valoir 0° (sinon le calcul de vent choisit des pistes fausses)."""
    try:
        if raw not in (None, ""):
            return float(raw) % 360
    except (TypeError, ValueError):
        pass
    digits = "".join(c for c in ident if c.isdigit())
    return (int(digits) * 10 % 360) if digits else 0.0


def runway_ends(airport: dict[str, Any]) -> list[dict[str, Any]]:
    """Liste des extrémités de piste utilisables (ident + heading)."""
    out: list[dict[str, Any]] = []
    for rw in airport.get("runways") or []:
        if str(rw.get("closed") or "0") in ("1", "true", "True"):
            continue
        for side, hdg_key, ident_key in (
            ("le", "le_heading_degT", "le_ident"),
            ("he", "he_heading_degT", "he_ident"),
        ):
            ident = (rw.get(ident_key) or "").strip()
            if not ident:
                continue
            hdg = _heading(rw.get(hdg_key), ident)
            try:
                length = int(float(rw.get("length_ft") or 0))
            except (TypeError, ValueError):
                length = 0
            out.append(
                {
                    "ident": ident.upper(),
                    "heading": hdg,
                    "length_ft": length,
                    "surface": rw.get("surface"),
                }
            )
    return out


def local_runway_ends(icao: str) -> list[dict[str, Any]]:
    """Repli hors-ligne : pistes OurAirports de data/runways.json (même format que runway_ends)."""
    from lib import runways as _rw

    out = []
    for r in _rw.runway_ends(icao):
        if r["length_nm"] < 0.4:  # héliports / petites bandes
            continue
        out.append({"ident": str(r["ident"]).upper(), "heading": float(r["hdg"]),
                    "length_ft": int(r["length_nm"] * _rw.FT_PER_NM), "surface": None})
    return out


def best_runways(airport: dict[str, Any] | None, wind_deg: float, wind_kt: float = 0,
                 ends: list[dict[str, Any]] | None = None) -> dict[str, list[str]]:
    """Pistes au vent (max composante face au vent). Départs = pistes les plus longues dans le vent, arrivées = les plus courtes. Vent calme → idem sur 2 axes."""
    ends = ends if ends is not None else runway_ends(airport or {})
    if not ends:
        return {"departures": [], "arrivals": []}
    if wind_kt < 3:
        # vent calme : départs sur la piste la plus longue ; arrivées sur la plus courte allant dans le même sens
        by_len = sorted(ends, key=lambda e: e["length_ft"], reverse=True)
        dep = by_len[0]

        def _same_way(e):
            d = abs((e["heading"] - dep["heading"] + 180) % 360 - 180)
            return d <= 45

        shorter = [e for e in by_len if _same_way(e) and e["length_ft"] < 0.95 * dep["length_ft"]]
        arr = min(shorter, key=lambda e: e["length_ft"]) if shorter else dep
        return {"departures": [dep["ident"]], "arrivals": [arr["ident"]]}

    def headwind(e: dict) -> float:
        # composante face au vent : cos(wind - runway_hdg)
        import math
        diff = math.radians((wind_deg - e["heading"] + 180) % 360 - 180)
        return wind_kt * math.cos(diff)

    ranked = sorted(ends, key=headwind, reverse=True)
    best = headwind(ranked[0])
    # pistes bien dans le vent (≈ ±30° de la meilleure)
    top = [e for e in ranked if headwind(e) >= best * 0.97] or [ranked[0]]
    ref = max(top, key=lambda e: e["length_ft"])  # référence : la plus longue parmi les mieux au vent

    def _near_ref(e):
        return abs((e["heading"] - ref["heading"] + 180) % 360 - 180) <= 25

    usable = [e for e in ranked if headwind(e) > 0 and _near_ref(e)] or [ref]
    # les plus longues = départs, les plus courtes = arrivées (une seule piste / même longueur : les deux)
    longest = max(e["length_ft"] for e in usable)
    deps = [e for e in usable if e["length_ft"] >= 0.95 * longest] or usable
    arrs = [e for e in usable if e not in deps] or deps
    deps = sorted(deps, key=lambda e: (-e["length_ft"], -headwind(e)))
    arrs = sorted(arrs, key=lambda e: (e["length_ft"], -headwind(e)))
    return {
        "departures": list(dict.fromkeys(e["ident"] for e in deps))[:3],
        "arrivals": list(dict.fromkeys(e["ident"] for e in arrs))[:3],
    }


def frequencies(airport: dict[str, Any]) -> dict[str, str]:
    """type (ATIS/TWR/GND/APP/…) → fréquence MHz."""
    out: dict[str, str] = {}
    for f in airport.get("freqs") or []:
        typ = (f.get("type") or "").strip().upper()
        mhz = f.get("frequency_mhz")
        if not typ or mhz is None:
            continue
        try:
            val = f"{float(mhz):g}"
        except (TypeError, ValueError):
            val = str(mhz)
        # première occurrence par type
        if typ not in out:
            out[typ] = val
    return out


def terrain_summary(airport: dict[str, Any]) -> dict[str, Any]:
    return {
        "name": airport.get("name"),
        "iata": airport.get("iata_code"),
        "municipality": airport.get("municipality"),
        "country": airport.get("iso_country"),
        "elevation_ft": _to_int(airport.get("elevation_ft")),
        "lat": airport.get("latitude_deg"),
        "lon": airport.get("longitude_deg"),
        "frequencies": frequencies(airport),
        "runway_count": len(airport.get("runways") or []),
    }


def _to_int(v) -> int | None:
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return None