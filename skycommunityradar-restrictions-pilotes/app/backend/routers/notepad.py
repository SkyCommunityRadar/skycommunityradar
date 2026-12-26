"""Bloc-notes personnel : des pages de texte libre, enregistrées sur le compte. Personne d'autre ne peut les lire.
En formation, le bloc-notes est celui de l'espace fictif (lib/db.SANDBOXED) : il est vide en arrivant."""

from fastapi import APIRouter, Depends, HTTPException, Path
from pydantic import BaseModel, Field

from lib.auth import require
from lib.db import db, world
from lib.engine import utcnow

router = APIRouter(prefix="/notepad", tags=["notepad"])
MAX_PAGES = 20
PAGE_ID = Path(pattern=r"^[A-Za-z0-9-]{8,40}$")


class PageIn(BaseModel):
    title: str = Field(default="", max_length=40)
    text: str = Field(default="", max_length=10_000)


class SaveIn(PageIn):
    training: bool = False  # written in the training space or on the real site?


class Page(PageIn):
    id: str


@router.get("", response_model=list[Page])
async def my_pages(user: dict = Depends(require("flight:read"))):
    return await db.notepad_pages.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", 1).to_list(MAX_PAGES)


@router.put("/{page_id}", response_model=Page)
async def save_page(body: SaveIn, page_id: str = PAGE_ID, user: dict = Depends(require("flight:read"))):
    """Creates the page or replaces its text (the page writes it again a moment after the last key)."""
    if body.training != bool(world()):  # last words typed just before entering or leaving the training space
        raise HTTPException(409, "Ce bloc-notes n'est plus ouvert.")
    mine, page = {"user_id": user["id"]}, body.model_dump(exclude={"training"})
    if not await db.notepad_pages.count_documents({**mine, "id": page_id}, limit=1) \
            and await db.notepad_pages.count_documents(mine) >= MAX_PAGES:
        raise HTTPException(409, f"{MAX_PAGES} pages au maximum : supprimez-en une d'abord.")
    now = utcnow()
    await db.notepad_pages.update_one({**mine, "id": page_id}, {"$set": {**page, "updated_at": now},
                                                                "$setOnInsert": {"created_at": now}}, upsert=True)
    return Page(id=page_id, **page)


@router.delete("/{page_id}")
async def delete_page(page_id: str = PAGE_ID, user: dict = Depends(require("flight:read"))):
    await db.notepad_pages.delete_one({"user_id": user["id"], "id": page_id})
    return {"ok": True}
