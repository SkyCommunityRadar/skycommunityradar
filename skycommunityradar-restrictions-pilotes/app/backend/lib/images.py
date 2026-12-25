"""Pictures sent by the browser (logo of a company, banner of an event): already reduced there, checked again here."""

import base64
import binascii
import re

from fastapi import HTTPException

SIGNATURES = {"image/png": b"\x89PNG\r\n\x1a\n", "image/jpeg": b"\xff\xd8\xff", "image/webp": b"RIFF"}


def decode(data: str, limit: int) -> tuple[bytes, str]:
    """« data:image/png;base64,… » -> (bytes, type). The content must really be what the type says."""
    m = re.fullmatch(r"data:(image/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)", data)
    try:
        raw = base64.b64decode(m.group(2), validate=True) if m else b""
    except (binascii.Error, ValueError):
        raw = b""
    kind = m.group(1) if m else ""
    if not raw or not raw.startswith(SIGNATURES[kind]) or (kind == "image/webp" and raw[8:12] != b"WEBP"):
        raise HTTPException(422, "Image illisible : choisissez un fichier PNG, JPG ou WebP.")
    if len(raw) > limit:
        raise HTTPException(413, "Image trop lourde.")
    return raw, kind
