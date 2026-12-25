"""One request at a time for the same thing. Between « is it free? » and « it is mine » the server waits for the Discord
bot or for the map of an airport: during these seconds a second click, or another member, must not get through.
Kept in memory: the site runs as one instance (docs/DEPLOIEMENT.md)."""

from contextlib import contextmanager

from fastapi import HTTPException

_busy: set[str] = set()


@contextmanager
def once(message: str, *keys: str):
    if _busy.intersection(keys):
        raise HTTPException(409, message)
    _busy.update(keys)
    try:
        yield
    finally:
        _busy.difference_update(keys)
