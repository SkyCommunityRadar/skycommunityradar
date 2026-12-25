"""Aircraft models as SimBrief names them: one ICAO code per real model, whatever the add-on or the version.

Every version of one aircraft carries the same code in a SimBrief plan (Fenix, iniBuilds, FlyByWire, PMDG, engines,
cabin, winglets…), while two real models never do: A320 = « A320 », A320neo = « A20N ». Comparing codes is therefore
enough to know whether a pilot flies the aircraft they chose. Freighters share the code of their passenger model.
Source: SimBrief public lists (api/inputs.airframes.json), most used first."""

MODELS: dict[str, str] = {
    "A320": "A320", "A20N": "A320neo", "B738": "B737-800", "A359": "A350-900", "A321": "A321", "B789": "B787-9",
    "A388": "A380-800", "B38M": "B737 MAX 8", "B77W": "B777-300ER", "A21N": "A321neo", "A319": "A319",
    "A35K": "A350-1000", "GLEX": "Global 6000", "A333": "A330-300", "B752": "B757-200", "A339": "A330-900neo",
    "BCS3": "A220-300", "B77L": "B777-200LR / 777F", "A332": "A330-200", "B737": "B737-700", "B772": "B777-200ER",
    "B739": "B737-900", "A343": "A340-300", "C172": "Cessna 172", "C750": "Citation X", "AT76": "ATR-72-600",
    "MD11": "MD-11", "E75L": "Embraer E175", "B736": "B737-600", "B78X": "B787-10", "A346": "A340-600",
    "E190": "Embraer E190", "B748": "B747-8", "SF50": "Vision Jet", "E55P": "Phenom 300", "E550": "Praetor 600",
    "FA8X": "Falcon 8X", "C700": "Longitude", "C25C": "Citation CJ4", "TBM9": "TBM 900", "C208": "Cessna 208B",
    "PC12": "Pilatus PC12", "E195": "Embraer E195", "B753": "B757-300", "B742": "B747-200B", "B788": "B787-8",
    "CRJ9": "CRJ-900", "B744": "B747-400", "BE58": "Baron 58", "C680": "Sovereign+", "DH8D": "DHC8-402",
    "B350": "King Air 350", "TBM8": "TBM 850", "B39M": "B737 MAX 9", "CL35": "Challenger 350", "MD82": "DC-9-82",
    "T154": "Tu-154B2", "A306": "A300-600", "B763": "B767-300", "B722": "B727-200", "CL60": "Challenger 650",
    "BE36": "Bonanza A36", "E170": "Embraer E170", "H25B": "Hawker 800XP", "L101": "L1011-500", "B58T": "Baron 58P",
    "CRJ7": "CRJ-700", "DA62": "Diamond DA62", "F100": "Fokker 100", "A310": "A310", "HDJT": "Hondajet",
    "AT46": "ATR-42-600", "C25B": "Citation CJ3", "MD83": "DC-9-83", "PA24": "Piper Comanche", "B37M": "B737 MAX 7",
    "FA50": "Falcon 50", "MD88": "MD-88", "PC24": "Pilatus PC24", "SR22": "Cirrus SR22", "B732": "B737-200",
    "DA42": "Diamond DA42", "K100": "Kodiak 100", "LJ35": "Learjet 35A", "P46T": "Piper M500", "A338": "A330-800neo",
    "BE9L": "King Air C90B", "C414": "Cessna 414AW", "DC6": "Douglas DC-6", "E145": "Embraer ERJ-145",
    "E45X": "Embraer ERJ-145XR", "F70": "Fokker 70", "S22T": "Cirrus SR22T", "A318": "A318", "B703": "B707-320C",
    "B733": "B737-300", "BT36": "Bonanza B36TC", "B60T": "Turbine Duke", "C17": "C-17A Globemaster",
    "C182": "Cessna 182", "DHC6": "Twin Otter", "GLF4": "GLF.IV-SP", "GLF6": "GLF.VI G650", "P180": "P.180 Avanti II",
    "SF34": "Saab 340B", "B463": "BAe 146-300", "B712": "B717-200", "BE20": "King Air 200", "B36T": "Bonanza B36TP",
    "C30J": "C-130J Super Hercules", "C404": "C404 Titan", "C919": "C919-100", "DA40": "Diamond DA40",
    "DC3": "Douglas DC-3", "RJ1H": "Avro RJ100", "AEST": "Aerostar 600", "R722": "B727-200 Super 27",
    "B762": "B767-200ER", "B764": "B767-400ER", "BE60": "Duke B60", "CRJX": "CRJ-1000", "DC10": "DC-10-30",
    "E50P": "Phenom 100", "RJ85": "Avro RJ85", "STAR": "Starship 2000A", "A225": "Antonov An-225",
    "AC11": "Commander 114", "AT72": "ATR-72-201", "B461": "BAe 146-100", "B462": "BAe 146-200", "B721": "B727-100",
    "R721": "B727-100 Super 27", "B734": "B737-400", "C160": "Transall C-160", "C337": "Cessna 337H",
    "C25A": "Citation CJ2", "CRJ2": "CRJ-200", "DC93": "DC-9-32", "SH33": "Short 330", "BCS1": "A220-100",
    "A3ST": "A300 Beluga", "A30B": "A300B4", "A342": "A340-200", "A345": "A340-500", "AT43": "ATR-42-300",
    "AT45": "ATR-42-500", "AT75": "ATR-72-500", "B735": "B737-500", "BE24": "Beechcraft C24R", "C310": "Cessna 310R",
    "C510": "C510 Mustang", "C525": "Citation CJ1/M2", "C550": "Citation II", "C56X": "Citation 560 XLS+",
    "CL30": "Challenger 300", "DC91": "DC-9-15", "DH8A": "DHC8-102", "DH8C": "DHC8-311", "DHC2": "Beaver",
    "DHC7": "Dash 7", "E135": "Embraer ERJ-135", "E35L": "Embraer Legacy 600", "EA50": "Eclipse 550",
    "F50": "Fokker F50", "F406": "Cessna F406", "FA7X": "Falcon 7X", "IL18": "Ilyushin IL-18D", "JS41": "BAe JS-41",
    "LJ25": "Learjet 25", "LJ45": "Learjet 45", "P06T": "Tecnam P2006T", "P212": "Tecnam P2012", "M600": "Piper M600",
    "PA31": "Piper Chieftain", "PA34": "Piper Seneca", "PA44": "Piper Seminole", "PAY3": "Piper Cheyenne III",
    "RJ70": "Avro RJ70", "SW4": "Metroliner", "T134": "Tu-134A-3", "YS11": "NAMC YS-11", "A148": "Antonov An-148",
    "AT73": "ATR-72-211", "B190": "B1900D", "B741": "B747-100B", "C130": "C-130K Hercules", "BN2P": "BN-2 Islander",
    "C212": "C-212-200 Aviocar", "C408": "Cessna 408", "C46": "Curtiss C-46D", "C68A": "Latitude",
    "COMT": "DH.106 Comet 4", "CONI": "Constellation", "D328": "Dornier 328-100", "DC85": "DC-8-55",
    "DC86": "DC-8-63", "DH8B": "DHC8-200", "E110": "EMB-110", "E140": "ERJ-140LR", "F28": "Fokker F28",
    "GA8C": "GLF.VIII G800", "IL76": "Ilyushin IL-76", "L410": "Let L-410", "MD90": "MD-90-30", "MU2": "MU-2B-60",
    "PRM1": "Beech Premier IA", "SB20": "Saab 2000", "SH36": "Short 360", "SU95": "Superjet 100",
    "T204": "Tu-204-100B", "VC10": "Vickers VC-10", "YK40": "Yak-40", "YK42": "Yak-42",
}

# The same model written in another way (older plans, custom airframes).
ALIASES = {"E175": "E75L", "E75S": "E75L", "B77F": "B77L", "B74F": "B744", "B48F": "B748", "B75F": "B752",
           "B76F": "B763", "MD1F": "MD11", "A30F": "A306", "BBJ1": "B737", "BBJ2": "B738", "BBJ3": "B739"}


def model(code: str | None) -> str:
    c = (code or "").strip().upper()
    return ALIASES.get(c, c)


def model_name(code: str | None) -> str:
    c = model(code)
    return MODELS.get(c, c)


def same_model(a: str | None, b: str | None) -> bool:
    return bool(model(a)) and model(a) == model(b)


# Size of each model, from its maximum take-off weight (SimBrief): 12 t, 55 t, 130 t and 360 t are the limits.
# Every model that is not listed is a « moyen » (medium-haul).
_SIZES = {
    "leger": ("C172 SF50 E55P C25C TBM9 C208 PC12 BE58 B350 TBM8 BE36 B58T DA62 HDJT C25B PA24 PC24 SR22 DA42 K100 "
              "LJ35 P46T BE9L C414 S22T BT36 B60T C182 DHC6 P180 BE20 B36T C404 DA40 AEST BE60 E50P STAR AC11 C337 "
              "C25A SH33 BE24 C310 C510 C525 C550 C56X DHC2 EA50 F406 JS41 LJ25 LJ45 P06T P212 M600 PA31 PA34 PA44 "
              "PAY3 SW4 B190 BN2P C212 C408 E110 L410 MU2 PRM1").split(),
    "regional": ("GLEX C750 AT76 E75L E190 E550 FA8X C700 E195 CRJ9 C680 DH8D CL35 CL60 E170 H25B CRJ7 F100 AT46 FA50 "
              "B732 DC6 E145 E45X F70 GLF4 GLF6 SF34 B463 B712 DC3 RJ1H CRJX RJ85 AT72 B461 B462 C160 CRJ2 DC93 "
              "AT43 AT45 AT75 CL30 DC91 DH8A DH8C DHC7 E135 E35L F50 FA7X RJ70 T134 YS11 A148 AT73 C46 C68A CONI "
              "D328 DH8B E140 F28 GA8C SB20 SH36 SU95 YK40").split(),
    "long": ("A359 B789 B77W A35K A333 A339 B77L A332 B772 A343 MD11 B78X B788 A306 B763 L101 A310 A338 B703 C17 "
              "B762 B764 DC10 A3ST A30B A342 B741 DC85 DC86 IL76 VC10").split(),
    "geant": ("A388 A346 B748 B742 B744 A225 A345").split(),
}
SIZE: dict[str, str] = {code: size for size, codes in _SIZES.items() for code in codes}


def size(code: str | None) -> str:
    return SIZE.get(model(code), "moyen")
