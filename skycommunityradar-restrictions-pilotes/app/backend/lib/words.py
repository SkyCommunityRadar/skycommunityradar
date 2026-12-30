"""Small French words for the texts written by the server: distances of a move, plurals."""


def count(n: int, one: str, many: str | None = None) -> str:
    """« 1 vol », « 3 vols »: never « vol(s) »."""
    return f"{n} {one if abs(n) < 2 else many or one + 's'}"


def fr(x: float, digits: int = 1) -> str:
    """12.0 -> « 12 », 0.35 -> « 0,4 »."""
    return f"{round(x, digits):g}".replace(".", ",")


def distance(nm: float, ground: bool = False) -> str:
    """« 5 NM », « 0,4 NM »; on the ground « 350 m »."""
    nm = abs(nm)
    if ground:
        m = nm * 1852
        return f"{round(m / 10) * 10 if m >= 10 else round(m)} m"
    return f"{fr(nm, 0 if nm >= 20 else 1)} NM" if nm >= 0.05 else f"{round(nm * 1852 / 10) * 10} m"


def shift(nm: float, ground: bool = False) -> str:
    """How far an aircraft was moved along its track: « 5 NM en avant », « 350 m en arrière »."""
    return "au même endroit" if abs(nm) < 0.003 else f"{distance(nm, ground)} {'en avant' if nm > 0 else 'en arrière'}"


def point(ident: str) -> str:
    """A point of the route as it is written for people: the runway threshold is « piste 09L », not « RW09L »."""
    return f"piste {ident[2:]}" if ident.startswith("RW") and ident[2:4].isdigit() else ident
