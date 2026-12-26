"""Locking a frequency: the bot closes the voice channel to newcomers, for its controller only (emergency…).

Kept apart from lib/discord_bot_client, which opens and closes the channels and does not change. The address and the
secret are the same. One request more on the bot side, described in docs/BOT-VERROUILLAGE.md:
    POST /api/frequencies/<id>/lock   {"locked": true, "by_user_id": "…"}   ->   200 {"ok": true, "locked": true}
As long as the bot does not know it, nothing changes and the controller is told so: the site never shows « verrouillée »
unless the bot has confirmed it."""

import logging

import httpx

from lib import discord_bot_client as bot

log = logging.getLogger(__name__)


class LockRefused(Exception):
    """The channel was not changed; the message is for the controller."""


async def set_lock(freq_id: int | str | None, locked: bool, by_discord_id: str | None) -> None:
    if freq_id is None or not bot._enabled():
        raise LockRefused("Cette fréquence n'a pas de salon vocal relié au site : elle ne peut pas être verrouillée d'ici.")
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            r = await client.post(f"{bot.BOT_API_URL}/api/frequencies/{freq_id}/lock", headers=bot._headers(),
                                  json={"locked": locked, "by_user_id": str(by_discord_id or "")})
    except httpx.HTTPError as e:
        log.warning("Bot lock: %s", e)
        raise LockRefused("Le bot Discord ne répond pas : le salon n'a pas changé. Réessayez.")
    try:
        body = r.json()
    except ValueError:
        body = None
    if r.status_code == 200 and isinstance(body, dict) and body.get("locked") is locked:
        return
    log.warning("Bot lock HTTP %s: %s", r.status_code, r.text[:200])
    if r.status_code in (404, 405) and not isinstance(body, dict):  # the page itself does not exist on the bot
        raise LockRefused("Le bot Discord ne sait pas encore verrouiller un salon : il doit être mis à jour.")
    if r.status_code == 404:
        raise LockRefused("Le salon vocal n'existe plus sur Discord.")
    raise LockRefused("Le bot Discord n'a pas pu changer le salon. Réessayez.")
