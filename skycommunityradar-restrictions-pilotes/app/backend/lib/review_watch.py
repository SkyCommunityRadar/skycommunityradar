"""A review that complains about something the community reports (HRP, phraseology, clearances not followed…): once it is
sent, its author is offered to make a report too, with the reason already chosen. Nothing is ever sent without their click,
and nothing is offered for simple advice (« pensez à… »), which every review must contain."""

import re
import unicodedata

# said to be fine: taken out first, they contain the same words as a complaint
_FINE = re.compile(r"\b(?:pas|aucun|aucune|sans|zero|0|no|not a single|without)\s+(?:de |d |le |la |les |moindre |any |a )*"
                   r"(?:probleme|souci|erreur|faute|hrp|hors rp|hors sujet|hors[- ]sujet|insulte|communications? inutile|reproche|remarque|defaut|hesitation|accroc|problem|issue|mistake|error|fault|complaint)\w*"
                   r"|\b(?:rien a (?:dire|redire|signaler|reprocher)|pas mal|pas mauvais\w*|nothing to (?:say|report)|not bad|no hrp)\b")
_CUT = re.compile(r"[.;!?\n]+|,|\b(?:mais|par contre|en revanche|cependant|toutefois|neanmoins|sinon|but|however|although)\b")
_BAD = re.compile(r"\b(?:pas|jamais|aucune?|manqu\w+|mauvais\w*|incorrect\w*|null?e?s?|nul|absent\w*|inexistant\w*|oubli\w*|erreurs?|errone\w*|faux|fausses?|fautes?|sans|"
                  r"approximati\w+|catastroph\w+|horribl\w+|mediocre\w*|insuffisant\w*|problemes?|soucis?|laiss\w* a desirer|n importe quoi|limite|bof|lamentabl\w+|desastreu\w+|"
                  r"non[- ]respect\w*|ignor\w+|refus\w+|not|never|no|bad|wrong|poor|terrible|awful|missing|missed|forgot\w*|incorrectly|lack\w*|didn t|doesn t|don t|wasn t|isn t|ignored)\b")
_ADVICE = re.compile(r"\b(?:pense[zr]?|penser|n hesite[zr]?|essaye[zr]?|evite[zr]?|conseil\w*|la prochaine fois|un peu|quelques|petite?s?|legere?s?|try to|remember|next time|a bit|small|minor)\b")

_HRP = (r"\bhrp\b|\bhors[- ](?:rp|role|sujet|contexte)\b|\bhors roleplay\b|\bcommunications? (?:inutiles?|personnelles?|privees?|qui n ont rien a voir)|\bparl\w+ de tout et de rien\b"
        r"|\brien a voir avec (?:le vol|l aviation|la frequence)|\bbla ?bla\b|\binsult\w+|\binjur\w+|\bvulgair\w+|\bgrossi\w+|\birrespectueu\w+|\bmanque de respect\b|\bpas (?:tres |du tout )?serieu\w+"
        r"|\btroll\w*|\bmoqu\w+|\bcri(?:e|ait|er|ent)\b|\bhurl\w+|\bmusique (?:en|sur la) (?:vocal|frequence|fond)|\boff[- ]?topic\b|\bout of character\b|\binsult\w*|\brude\b|\bswear\w*|\btrolling\b")
_PHRASEO = r"\bphraseo\w*|\bcollation\w*|\bread ?back\w*|\bphraseology\b"
_OBEY = (r"\b(?:non[- ]respect|ne respect\w+|n a (?:pas|jamais) respect\w+|n ont pas respect\w+|pas respect\w+|jamais respect\w+|non respect\w+|n a (?:pas|jamais) (?:suivi|ecoute|obei|applique)\w*|n ecout\w+|n obei\w+"
         r"|(?:a|avait) (?:ignore|desobei)\w*|didn t (?:follow|respect|comply)|did not (?:follow|respect|comply)|not (?:follow\w*|respect\w*)|ignored|refus\w+ (?:de|d))\b")
_RULES = r"\b(?:procedures?|regles?|reglements?|separations?|charte|procedure|rules?)\b"
_ORDERS = r"\b(?:clairances?|clearances?|instructions?|consignes?|autorisations?|altitudes?|niveaux?|caps?|vitesses?|headings?|directs?|squawk|transpondeur|point d arret|point d attente|procedures?|regles?)\b"
_ALONE = r"\b(?:sans (?:autorisation|clairance|clearance|permission|prevenir)|without (?:clearance|permission))\b"
_DANGER = r"\b(?:dangereu\w+|collision\w*|dangerous\w*|mis en danger|contradictoires?|incoherent\w*)\b"
_FAST = r"\b(?:trop vite|trop rapide\w*|vitesse (?:excessive|trop|au roulage)|excessive|too fast|a fond|exces de vitesse)\b"
_TAXI = r"\b(?:roul\w+|taxi\w*|tarmac|parking|sol)\b"
_RUDE = r"\b(?:desagreable\w*|impoli\w*|agressi\w+|arrogan\w+|meprisan\w+|comportement\w* (?:inaccept\w+|inappropri\w+|deplac\w+)|enerv\w+|aggressive|unpleasant|impolite)\b"


def _flat(text: str) -> str:
    t = "".join(c for c in unicodedata.normalize("NFD", text.lower()) if unicodedata.category(c) != "Mn")
    return re.sub(r"[’'`]", " ", t)


def detect(comment: str, rating: int, target: str) -> list[str]:
    """Categories of routers/reports.CATEGORIES[target] the review complains about, the most serious first."""
    if rating >= 5:
        return []
    out: list[str] = []

    def add(pilote: str | None, atc: str | None) -> None:
        c = pilote if target == "pilote" else atc
        if c and c not in out:
            out.append(c)

    for part in _CUT.split(_FINE.sub(" ", _flat(comment))):
        part = f" {re.sub(r'[^a-z0-9-]+', ' ', part).strip()} "
        has = lambda rx: re.search(rx, part) is not None  # noqa: E731
        advice = _ADVICE.search(part) is not None
        obey = has(_OBEY)
        if has(_HRP):
            add("hrp", "comportement")
        if has(_RUDE) and (rating <= 3 or not advice):
            add("hrp", "comportement")
        if has(_ALONE) or (obey and has(_ORDERS)):
            add("non_respect_clairance", "non_respect_procedures")
        elif obey and has(_RULES):
            add("non_respect_clairance", "non_respect_procedures")
        if has(_DANGER):
            add("non_respect_clairance", "instructions")
        if has(_FAST) and has(_TAXI):
            add("vitesse_roulage", None)
        if rating <= 3 and not advice or obey:  # below: 4 stars and more, a weakness is only an advice
            if has(_PHRASEO) and (_BAD.search(part) or obey):
                add("phraseologie", "phraseologie")
        if rating <= 3 and not advice and _BAD.search(part):
            if has(r"\b(?:instructions?|clairances?|guidage|vecteurs?|clearances?|vectors?)\b"):
                add(None, "instructions")
            if has(_RULES):
                add("non_respect_clairance", "non_respect_procedures")
    order = ["hrp", "comportement", "non_respect_clairance", "non_respect_procedures", "instructions", "vitesse_roulage", "phraseologie"]
    return sorted(out, key=order.index)
