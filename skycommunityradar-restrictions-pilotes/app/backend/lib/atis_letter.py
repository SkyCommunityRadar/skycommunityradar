"""ATIS letter A–Z: advances only when weather changes significantly."""

from __future__ import annotations

import asyncio
import logging
import re
import time

import httpx

from lib.db import db
from lib.engine import utcnow

log = logging.getLogger(__name__)
_ATIS_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
_metar_cache: dict[str, tuple[float, dict]] = {}


def weather_sig(metar: dict) -> tuple:
    wind = metar.get("wind") or {}
    wind_deg = int(wind.get("degrees") or wind.get("dir") or 0)
    wind_speed = int(wind.get("speed_kts") or wind.get("speed") or 0)
    vis_raw = (metar.get("visibility") or {}).get("meters") if isinstance(metar.get("visibility"), dict) else metar.get("visib")
    try:
        vis_m = int(float(str(vis_raw or 9999).replace("+", "")))
    except Exception:
        vis_m = 9999
    qnh = 0
    bar = metar.get("barometer") or metar.get("altim_in_hg")
    if isinstance(bar, dict):
        qnh = round(float(bar.get("hpa") or 0))
    elif bar:
        try:
            qnh = round(float(bar) * 33.8639)
        except Exception:
            qnh = 0
    raw = str(metar.get("rawOb") or metar.get("raw_text") or "")
    vis_cat = 0 if vis_m < 1000 else 1 if vis_m < 5000 else 2 if vis_m < 10000 else 3
    return (
        (wind_deg // 10) * 10,
        (wind_speed // 5) * 5,
        qnh,
        vis_cat,
        any(x in raw for x in ("TS", "RA", "SN", "FG", "BR")),
    )


def _from_noaa(m: dict) -> dict:
    """Convertit un METAR NOAA au format utilisé par le reste du code (ancien format CheckWX)."""
    raw = m.get("rawOb") or "N/A"
    # Visibilité : en mètres depuis le METAR brut (hors tendances), sinon en miles terrestres (champ visib)
    obs = re.split(r" (?:RMK|BECMG|TEMPO|NOSIG)", raw)[0]
    found = re.search(r" (\d{4})(?:NDV)?(?= |$)", obs)
    if "CAVOK" in obs:
        meters = 10000
    elif found:
        meters = 10000 if found.group(1) == "9999" else int(found.group(1))
    else:
        try:
            meters = round(float(str(m.get("visib")).rstrip("+")) * 1609.34)
        except ValueError:
            meters = 0
    wdir = m.get("wdir")
    metar = {
        "raw_text": raw,
        "wind": {"degrees": wdir if isinstance(wdir, int) else 0, "speed_kts": m.get("wspd") or 0},
        "visibility": {"meters": meters},
        "barometer": {"hpa": m.get("altim") or 0},
    }
    if m.get("temp") is not None:
        metar["temperature"] = {"celsius": round(m["temp"])}
    return metar


async def fetch_metar(icao: str) -> dict:
    """METAR via la NOAA (même source que le bot Discord), gardé 10 min en cache."""
    code = icao.upper().strip()[:4]
    now = time.monotonic()
    cached = _metar_cache.get(code)
    if cached and now - cached[0] < 600:
        return cached[1]

    empty = {
        "raw_text": "N/A",
        "wind": {"degrees": 0, "speed_kts": 0},
        "visibility": {"meters": 0},
        "temperature": {"celsius": None},
        "barometer": {"hpa": 0},
    }
    for attempt in (1, 2):
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                r = await client.get(
                    "https://aviationweather.gov/api/data/metar",
                    params={"ids": code, "format": "json"},
                    headers={"User-Agent": "SkyCommunityRadar/1.0"},
                )
            r.raise_for_status()
            data = r.json() if r.status_code != 204 else []  # 204 = aucun METAR
            metar = _from_noaa(data[0]) if data else empty
            _metar_cache[code] = (now, metar)
            return metar
        except Exception as e:
            log.warning("METAR NOAA %s (essai %d) : %r", code, attempt, e)

    # panne : dernier METAR connu, et nouvel essai dans 30 s (pas 10 min)
    metar = cached[1] if cached else empty
    _metar_cache[code] = (time.monotonic() - 570, metar)
    return metar


async def atis_letter(icao: str | None) -> str | None:
    if not icao:
        return None
    code = icao.upper().strip()[:4]
    if len(code) < 4:
        return None
    metar = await fetch_metar(code)
    sig = weather_sig(metar) if metar.get("raw_text") != "N/A" else None
    doc = await db.atis_letters.find_one({"icao": code}, {"_id": 0}) or {}
    letter_index = doc.get("letter_index")
    if letter_index is None:
        # Même règle que SkyBot (cogs/atis.py) : 1re lettre stable par OACI
        letter_index = sum(ord(c) for c in code) % 26
        await db.atis_letters.update_one(
            {"icao": code},
            {
                "$set": {
                    "icao": code,
                    "letter_index": letter_index,
                    "weather_sig": list(sig) if sig else None,
                    "updated_at": utcnow(),
                }
            },
            upsert=True,
        )
    elif sig is not None and doc.get("weather_sig") is not None and tuple(doc.get("weather_sig") or ()) != sig:
        letter_index = (int(letter_index) + 1) % 26
        await db.atis_letters.update_one(
            {"icao": code},
            {"$set": {"letter_index": letter_index, "weather_sig": list(sig), "updated_at": utcnow()}},
            upsert=True,
        )
    elif sig is not None and doc.get("weather_sig") is None:
        await db.atis_letters.update_one(
            {"icao": code},
            {"$set": {"weather_sig": list(sig), "updated_at": utcnow()}},
            upsert=True,
        )
    return _ATIS_LETTERS[int(letter_index) % 26]


_updating: dict[str, asyncio.Task] = {}


async def atis_letters_now(codes: set[str]) -> dict[str, str]:
    """Letters already known, without ever waiting for the weather service: the strips are asked every 3 s, and one slow
    or silent answer used to leave the whole board empty. The weather is asked behind, for the next time."""
    codes = {c.upper().strip()[:4] for c in codes if c and len(c.strip()) >= 4}
    for c in codes:
        cached = _metar_cache.get(c)
        if c not in _updating and not (cached and time.monotonic() - cached[0] < 600):
            _updating[c] = t = asyncio.create_task(atis_letter(c))
            t.add_done_callback(lambda t, c=c: (_updating.pop(c, None), t.cancelled() or t.exception()))
    known = {d["icao"]: d.get("letter_index") async for d in db.atis_letters.find({"icao": {"$in": list(codes)}}, {"_id": 0, "icao": 1, "letter_index": 1})}
    return {c: _ATIS_LETTERS[int(i if (i := known.get(c)) is not None else sum(ord(x) for x in c)) % 26] for c in codes}


def metar_summary(metar: dict) -> dict:
    """Short fields for the SkyRadar banner."""
    wind = metar.get("wind") or {}
    wind_deg = int(wind.get("degrees") or wind.get("dir") or 0)
    wind_speed = int(wind.get("speed_kts") or wind.get("speed") or 0)
    vis_raw = (metar.get("visibility") or {}).get("meters") if isinstance(metar.get("visibility"), dict) else metar.get("visib")
    try:
        vis_m = int(float(str(vis_raw or 0).replace("+", "")))
    except Exception:
        vis_m = 0
    qnh = 0
    bar = metar.get("barometer") or metar.get("altim_in_hg")
    if isinstance(bar, dict):
        qnh = round(float(bar.get("hpa") or 0))
    elif bar:
        try:
            qnh = round(float(bar) * 33.8639)
        except Exception:
            qnh = 0
    temp = (metar.get("temperature") or {}).get("celsius") if isinstance(metar.get("temperature"), dict) else metar.get("temp")
    try:
        temp_c = int(float(temp)) if temp is not None else None
    except Exception:
        temp_c = None
    raw = str(metar.get("rawOb") or metar.get("raw_text") or "")
    return {
        "wind_deg": wind_deg,
        "wind_speed_kt": wind_speed,
        "visibility_m": vis_m,
        "qnh": qnh,
        "temp_c": temp_c,
        "raw": raw[:120] if raw else None,
    }


async def build_atis(icao: str) -> dict | None:
    """Assemble ATIS : METAR live (météo) + AirportDB (terrain / pistes / fréquences)."""
    from lib import airportdb

    code = icao.upper().strip()[:4]
    if len(code) < 4:
        return None
    letter = await atis_letter(code)
    metar = await fetch_metar(code)
    summary = metar_summary(metar) if metar else {}

    airport = await airportdb.fetch_airport(code)
    terrain: dict = {}
    runways = {"departures": [], "arrivals": []}
    freqs: dict = {}
    wdeg = float(summary.get("wind_deg") or 0)
    wkt = float(summary.get("wind_speed_kt") or 0)
    if airport:
        terrain = airportdb.terrain_summary(airport)
        freqs = terrain.get("frequencies") or {}
        runways = airportdb.best_runways(airport, wdeg, wkt)
    if not (runways.get("departures") or runways.get("arrivals")):
        # AirportDB absent / sans pistes : repli sur la base locale (runways.json)
        runways = airportdb.best_runways(None, wdeg, wkt, ends=airportdb.local_runway_ends(code))

    name = terrain.get("name") or code
    elev = terrain.get("elevation_ft")
    dep = ", ".join(runways.get("departures") or []) or "-"
    arr = ", ".join(runways.get("arrivals") or []) or "-"
    atis_freq = freqs.get("ATIS") or freqs.get("INFO")

    lines = [
        f"{code} Information {letter or '-'}",
        name + (f" · élév. {elev} ft" if elev is not None else ""),
    ]
    if atis_freq:
        lines.append(f"Fréquence ATIS {atis_freq} MHz")
    lines.append(f"Vent {summary.get('wind_deg', 0)}° {summary.get('wind_speed_kt', 0)} kt")
    lines.append(f"Visibilité {max(0, int((summary.get('visibility_m') or 0) / 1000))} km")
    lines.append(f"Piste départ: {dep}")
    lines.append(f"Piste arrivée: {arr}")
    if summary.get("temp_c") is not None:
        lines.append(f"Température {summary['temp_c']}°C")
    lines.append(f"QNH {summary.get('qnh') or '-'} hPa")
    for typ in ("GND", "TWR", "APP"):
        if freqs.get(typ):
            lines.append(f"{typ} {freqs[typ]} MHz")
    lines.append(f"Confirmez information {letter or '-'} au premier contact")
    text = chr(10).join(lines)

    # Nom phonétique (Alpha…Zulu) — identique à la liste du bot Discord
    _phonetic = (
        "Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot",
        "Golf", "Hotel", "India", "Juliet", "Kilo", "Lima",
        "Mike", "November", "Oscar", "Papa", "Quebec", "Romeo",
        "Sierra", "Tango", "Uniform", "Victor", "Whiskey",
        "Xray", "Yankee", "Zulu",
    )
    letter_name = _phonetic[_ATIS_LETTERS.index(letter)] if letter in _ATIS_LETTERS else letter

    return {
        "icao": code,
        "letter": letter,  # A–Z (bandeau site)
        "letter_name": letter_name,  # Alpha–Zulu (bot Discord /atis)
        "text": text,
        "name": name,
        "elevation_ft": elev,
        "iata": terrain.get("iata"),
        "runways_dep": runways.get("departures") or [],
        "runways_arr": runways.get("arrivals") or [],
        "frequencies": freqs,
        "airport_db": bool(airport),
        **summary,
    }
