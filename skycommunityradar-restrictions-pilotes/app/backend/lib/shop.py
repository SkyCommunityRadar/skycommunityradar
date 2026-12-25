"""Pilot shop: what a member buys with the credits earned in a company (lib/money). Looks only, no advantage on the radar.

Three kinds: the banner of the profile, the frame around the picture, the colour of the name. The drawing of each one is
in the site (components/Style.tsx), under the same key. An item is bought once and kept."""

from lib.db import db

KINDS = {"banner": "Bannière", "frame": "Cadre", "name": "Couleur du nom"}
# key, kind, name, price to begin with (the Créateur changes it: lib/economy)
ITEMS: list[tuple[str, str, str, int]] = [
    ("nom_ciel", "name", "Bleu ciel", 400),
    ("nom_emeraude", "name", "Émeraude", 400),
    ("nom_corail", "name", "Corail", 400),
    ("nom_violet", "name", "Violet", 600),
    ("nom_or", "name", "Or", 1_500),
    ("nom_aurore", "name", "Aurore", 2_500),
    ("cadre_bleu", "frame", "Cadre bleu", 600),
    ("cadre_argent", "frame", "Cadre argent", 1_000),
    ("cadre_neon", "frame", "Cadre néon", 1_500),
    ("cadre_or", "frame", "Cadre or", 2_500),
    ("cadre_aurore", "frame", "Cadre aurore", 4_000),
    ("fond_ciel", "banner", "Ciel du matin", 800),
    ("fond_couchant", "banner", "Coucher de soleil", 1_200),
    ("fond_radar", "banner", "Écran radar", 1_500),
    ("fond_nuit", "banner", "Nuit étoilée", 2_000),
    ("fond_piste", "banner", "Piste de nuit", 2_500),
    ("fond_aurore", "banner", "Aurore boréale", 4_000),
    ("fond_or", "banner", "Première classe", 6_000),
]
BY_KEY = {i[0]: i for i in ITEMS}


def style(u: dict | None) -> dict[str, str]:
    """What the member wears: {kind: key}. Only things that were bought."""
    own = set((u or {}).get("items") or [])
    return {k: v for k, v in ((u or {}).get("style") or {}).items() if k in KINDS and v in own and BY_KEY.get(v, ("", ""))[1] == k}


async def buy(user_id: str, key: str, price: int) -> bool:
    """Takes the money and gives the item in one single step: two clicks cannot buy it twice."""
    kind = BY_KEY[key][1]
    r = await db.users.update_one({"id": user_id, "wallet": {"$gte": price}, "items": {"$ne": key}},
                                  {"$inc": {"wallet": -price}, "$push": {"items": key}, "$set": {f"style.{kind}": key}})
    return bool(r.modified_count)
