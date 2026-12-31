"""Pydantic v2 request/response models. Mirrored by hand in frontend/src/lib/types.ts."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, model_validator, Field

Role = Literal["pilote", "atc", "instructeur", "formation_pilote", "admin", "aucun"]  # "aucun" = logged in, mode not chosen yet


# ---------- auth / users ----------
# one clicked point on the map: exactly [latitude, longitude]
LatLonPoint = Annotated[list[Annotated[float, Field(ge=-180, le=180)]], Field(min_length=2, max_length=2)]


class Access(BaseModel):
    """Rights computed server-side from the Discord roles (lib/discord_roles)."""
    pilote: bool = False
    atc: bool = False
    atc_lead: bool = False
    pilot_lead: bool = False
    admin: bool = False
    creator: bool = False
    ceo: bool = False  # CEO of a virtual company (lib/companies)
    instructor_atc: bool = False  # Formation ATC (fictif : lib/training)
    instructor_pilot: bool = False  # Formation Pilote (fictif : lib/training)


class InactivityStatus(BaseModel):
    """lib/activity.status_from — state: non_concerne · actif · bientot · dispense · suspendu."""
    kind: Literal["pilote", "atc"]
    state: Literal["non_concerne", "actif", "bientot", "dispense", "suspendu"]
    last_activity: datetime | None = None
    days_inactive: int | None = None
    deadline: datetime | None = None
    exempt_until: datetime | None = None
    manual: bool = False
    reason: str | None = None
    request_at: datetime | None = None


class UserOut(BaseModel):
    id: str
    email: str | None = None
    display_name: str
    discord_id: str | None = None
    avatar_url: str | None = None
    role: Role
    access: Access
    roles: list[str] = []  # roles to display (lib/discord_roles.held_roles)
    atc_allowed: bool = False
    simbrief_id: str | None = None
    disabled: bool = False
    banned_until: datetime | None = None
    ban_reason: str | None = None
    roles_synced_at: datetime | None = None
    created_at: datetime
    inactivity: dict[str, InactivityStatus] | None = None


class NudgeIn(BaseModel):
    version: int
    delta_nm: float | None = Field(default=None, ge=-200, le=200)
    waypoint: Literal["prev", "next"] | None = None
    # recalage sur un point de la route : l'avion est placé à `from_nm` NM du point `from_index`
    # (négatif = avant le point, positif = après le point)
    from_index: int | None = Field(default=None, ge=0)
    from_nm: float | None = Field(default=None, ge=-500, le=500)


class ModeIn(BaseModel):
    mode: Literal["pilote", "atc", "instructeur", "formation_pilote"]


class NavIn(BaseModel):
    """Route changes asked by the controller in charge, or by the pilot when the flight is not controlled."""
    op: Literal["direct", "hold", "hold_exit", "hold_continue", "hold_cancel", "vector"]
    version: int
    waypoint_index: int | None = Field(default=None, ge=0)
    turns: int | None = Field(default=None, ge=1, le=20)  # None = jusqu'à nouvel ordre
    # radar vector (controllers only): heading, side of the turn (None = shortest), level and speed (None = unchanged)
    heading: int | None = Field(default=None, ge=1, le=360)
    turn: Literal["left", "right"] | None = None  # vector: side of the turn · hold: side of the racetrack turns (None = right, standard)
    altitude_ft: int | None = Field(default=None, ge=1000, le=45000)
    speed_kt: int | None = Field(default=None, ge=140, le=450)


class ProfileIn(BaseModel):
    display_name: str = Field(min_length=2, max_length=40, pattern=r"^[^<>]+$")
    simbrief_id: str | None = Field(default=None, max_length=12, pattern=r"^\d*$")


class AdminUserPatch(BaseModel):
    disabled: bool | None = None  # permanent block
    ban_hours: int | None = Field(default=None, ge=0, le=24 * 365)  # temporary block; 0 = lift
    ban_reason: str | None = Field(default=None, max_length=200)


# ---------- airports (OpenStreetMap ground data) ----------
class Gate(BaseModel):
    ref: str
    lat: float
    lon: float
    kind: Literal["stand", "gate"] = "stand"
    hdg: float | None = None  # aircraft heading when parked (from the OSM stand lead-in line)
    auto: bool = False  # spot placed on a real apron, the airport having no stand in OpenStreetMap


class Holding(BaseModel):
    ref: str
    lat: float
    lon: float
    rwy: list[str] = []  # runways it leads to, as written on the map (« 13L/31R »)
    auto: bool = False  # name of its taxiway: none on the map


class GroundLine(BaseModel):
    name: str
    kind: str
    path: list[list[float]]


class GroundArea(BaseModel):
    kind: str
    path: list[list[float]]


class Ground(BaseModel):
    icao: str
    name: str
    lat: float
    lon: float
    fetched_at: datetime
    source: str
    gates: list[Gate]
    holdings: list[Holding]
    lines: list[GroundLine]
    areas: list[GroundArea] = []


class GroundSummary(BaseModel):
    icao: str
    name: str
    lat: float
    lon: float
    gates: int
    fetched_at: datetime


class TaxiPreviewIn(BaseModel):
    kind: Literal["taxi_out", "taxi_in"]
    points: list[LatLonPoint] = Field(default_factory=list, max_length=30)
    holding_lat: float | None = Field(default=None, ge=-90, le=90)  # destination of a departure taxi
    holding_lon: float | None = Field(default=None, ge=-180, le=180)


class TaxiPreview(BaseModel):
    airport: str
    path: list[list[float]]
    names: list[str]
    length_nm: float


# ---------- flights ----------
class Waypoint(BaseModel):
    ident: str
    name: str | None = None
    lat: float
    lon: float
    alt_ft: int | None = None
    ias_kt: int | None = None
    kind: str | None = None
    via: str | None = None
    sid_star: bool = False
    hidden: bool = False  # only draws a turn (lib/runways)
    cum_nm: float
    cum_s: float


class TaxiRoute(BaseModel):
    airport: str
    names: list[str]
    path: list[list[float]]
    length_nm: float
    points: list[list[float]]
    set_by_name: str
    set_at: datetime


class GateRef(BaseModel):
    ref: str
    lat: float
    lon: float
    hdg: float | None = None


class Position(BaseModel):
    lat: float
    lon: float
    heading: float
    on_ground: bool
    track: str | None
    distance_nm: float
    total_nm: float
    progress_pct: float
    elapsed_s: int = 0  # time already flown / taxied on this track
    total_s: int = 0  # time of the whole track
    prev_wp: str | None
    next_wp: str | None
    wp_index: int
    alt_ft: int | None
    kind: Literal["estimee", "manuelle"]
    paused: bool


class ActionInfo(BaseModel):
    code: str
    label: str
    confirm: bool
    blocked: str | None = None  # why the action cannot be used yet (e.g. taxi route not entered)
    wait_until: datetime | None = None  # controller: the pilot confirms first, the controller may do it from then on
    for_pilot: bool = False  # controller: this confirms the step in the pilot's place


class FlightSummary(BaseModel):
    returned_to_stand: bool = False  # back at its departure stand after an interrupted take-off
    control: str | None = None  # "oui" / "non" / "court" once finished (lib/hours.control_mark)
    id: str
    callsign: str
    pilot_id: str
    pilot_name: str
    aircraft_type: str
    departure: str
    arrival: str
    phase: str
    prev_phase: str | None = None
    source: Literal["simbrief"]
    version: int
    hold: bool
    dep_gate: GateRef | None = None
    arr_gate: GateRef | None = None
    arr_gate_by: Literal["pilote", "atc"] | None = None  # "pilote" = souhaitée, "atc" = assignée
    position: Position
    created_at: datetime
    updated_at: datetime
    controller_callsign: str | None = None  # position responsible right now (None = non contrôlé)
    flight_time_s: int = 0  # planned flight time (SimBrief, take-off to landing)
    dep_rwy: str | None = None
    arr_rwy: str | None = None
    vector: dict | None = None  # radar vector in progress (engine.vector_info)
    ground_kt: int = 0  # ground speed in flight, 0 on the ground
    pilot_fixed: dict | None = None  # for the responsible controller only: last move made by the pilot {at, nm}
    atc_move: dict | None = None  # aircraft moved by its controller: {id, at, by, answer: None | ok | wrong | refused, pending: place proposed, not done yet, mine (seen by the pilot), ask (still to answer)}
    handoff: dict | None = None  # for the controller in charge: limit reached on the radar {to, frequency, auto_at} (lib/transfer)
    ceiling_ask: dict | None = None  # controllers concerned: the pilot was asked if under the ceiling {to, fl, above, mine}
    call: dict | None = None  # controller in charge: their call to the pilot {id, at, seen, silent, ack} (lib/pilot_notice)
    atc_call: dict | None = None  # for the pilot: their call to the controller {id, at, seen, silent, ack, to}
    transferred: dict | None = None  # for the pilot and the new controller, during one minute: {id, from, to, frequency, mine}


class FlightDetail(FlightSummary):
    transfer_to: list[dict] = []  # controller in charge, in flight: who may take it next {callsign, type, frequency}; callsign None = UNICOM
    direct_max: int | None = None  # controller: last point a direct may go to, the TOD is never skipped (None: no limit)
    can_call: bool = False
    can_call_atc: bool = False  # pilot: somebody controls the flight, and can be called with a sound
    pilot_notices: list[dict] = []  # controller in charge: instructions given and answered or not {id, code, args, ack}
    ceiling_join: list[dict] = []  # pilot: approaches they may join by saying they are under the ceiling {to, frequency, fl}
    can_take_back: bool = False  # released by mistake a moment ago
    company: dict | None = None  # flight made for a company: name, colour, aircraft
    route: list[Waypoint]
    route_string: str | None
    full_route: str | None = None  # « LSGG/04 SID ... STAR LFPG/27R »
    can_delete: bool = False  # administrator / creator
    abandon_at: datetime | None = None  # not moving, landed or still at its departure: cancelled at that time (pilot only, in the last 15 minutes)
    can_stop_taxi: bool = False  # « Stop / Reprendre » while taxiing (ATC if controlled, pilot otherwise)
    can_edit_dep_rwy: bool = False  # the controller may correct the runway (route re-planned)
    can_edit_arr_rwy: bool = False
    dep_runways: list[str] = []
    arr_runways: list[str] = []
    cruise_alt_ft: int | None
    plan_meta: dict[str, str | int | float | None]
    taxi_out: TaxiRoute | None
    taxi_in: TaxiRoute | None
    taxi_back: TaxiRoute | None = None  # interrupted take-off: way back to the stand
    allowed_actions: list[ActionInfo]
    step_prev: str | None = None  # phase « Étape précédente » leads to (None: no button)
    step_next: str | None = None
    pilot_moves_left: int | None = None   # pilote propriétaire seulement : déplacements restants (fenêtre glissante)
    pilot_moves_wait_min: int = 0         # minutes avant le prochain déplacement si la limite est atteinte
    skipped: bool = False  # at the stand of arrival after less than half of the planned time: will not count (lib/hours)
    uncontrolled: bool = False  # same, for a flight nobody controlled
    controller_name: str | None = None
    controller_callsign: str | None = None
    is_controller: bool = False
    sid: str | None = None
    star: str | None = None
    approach_note: str | None = None
    pushback_dir: str | None = None
    pushback_to: dict | None = None
    push_plan: dict | None = None  # pushback given by the controller, started by the pilot
    can_give_push: bool = False
    can_give_taxi: bool = False
    taxi_ok: bool = False  # start of the taxi authorised by the controller, started by the pilot
    runway_plan: dict | None = None  # line-up / take-off chosen by the controller, started by the pilot
    can_give_runway: bool = False
    can_backtrack: bool = False
    can_nudge: bool = False
    pilot_fix: dict | None = None  # controlled pilot: limits of their own moves (engine.pilot_fix_info)
    can_control: bool
    can_edit_taxi: bool
    can_edit_gates: bool
    is_owner: bool
    # server-computed responsibility (lib/control.py)
    controlled: bool = False
    can_edit_taxi_out: bool = False
    can_edit_taxi_in: bool = False
    can_edit_dep_gate: bool = False
    can_edit_arr_gate: bool = False
    can_pick_holding: bool = False
    can_edit_profile: bool = False
    resume_index: int | None = None  # placed by hand away from its route: point it goes to, direct, when it continues
    can_nav: bool = False  # direct / attente (controller in charge, or the pilot when uncontrolled)
    can_vector: bool = False  # radar vectors: the controller in charge only (and administrators), never the pilot
    holding: dict | None = None  # attente en cours / demandée (engine.holding_info)
    reject_until: datetime | None = None  # take-off can be interrupted until then (1 min)
    takeoff_cleared: bool = False  # lining up, then take-off by itself
    lineup_backtrack: bool = False  # « Remonter la piste » : backtrack to the runway end before lining up
    lineup: list[list[float]] | None = None  # move TOC / TOD (the pilot of the flight, or whoever is in charge of it)
    toc_nm: float | None = None
    tod_nm: float | None = None
    can_edit_strip: bool = False
    holding_point: dict | None = None
    # plan de vol SimBrief: airports and runways used (lib/runways)
    dep_name: str | None = None
    arr_name: str | None = None
    dep_rwy: str | None = None
    arr_rwy: str | None = None
    has_pdf: bool = False


class FlightsResponse(BaseModel):
    server_time: datetime
    flights: list[FlightSummary]


class FlightEvent(BaseModel):
    id: str
    flight_id: str | None
    callsign: str | None
    at: datetime
    type: str
    label: str
    actor_name: str
    actor_role: str
    details: str | None = None


class LatLon(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class ProfileMarkerIn(BaseModel):
    """TOC / TOD moved along the route: to the aircraft's current position, or by a number of NM (+ later, - earlier)."""
    marker: Literal["TOC", "TOD"]
    version: int
    here: bool = False
    shift_nm: float | None = Field(default=None, ge=-500, le=500)


class ActionIn(BaseModel):
    action: str
    version: int
    pushback_dir: Literal["N", "NE", "E", "SE", "S", "SW", "W", "NW"] | None = None
    pushback_to: LatLon | None = None  # where the tug leaves the aircraft (clicked on the map)
    backtrack: bool = False  # take-off chosen by the pilot (no controller): backtrack the runway first
    circuit: Literal["left", "right"] | None = None  # go-around: left- or right-hand circuit (None = side of the runway)
    # take-off interrupted: points clicked from the exit taxiway on, then the new holding point or the stand
    taxi_points: list[LatLonPoint] = Field(default_factory=list, max_length=30)
    holding_ref: str | None = Field(default=None, max_length=40)
    holding_lat: float | None = Field(default=None, ge=-90, le=90)
    holding_lon: float | None = Field(default=None, ge=-180, le=180)
    gate_ref: str | None = Field(default=None, max_length=40)


class PushPlanIn(BaseModel):
    version: int
    pushback_dir: Literal["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
    pushback_to: LatLon


class TaxiPlanIn(BaseModel):
    version: int
    ok: bool = True  # False: taken back


class RunwayPlanIn(BaseModel):
    version: int
    backtrack: bool = False  # backtrack the runway to its end first
    takeoff: bool = False  # then take off, instead of holding on the runway


class ControlIn(BaseModel):
    op: Literal["pause", "resume", "set_waypoint", "set_progress", "set_position", "clear_position", "direct_to"]
    version: int
    waypoint_index: int | None = None
    progress_nm: float | None = Field(default=None, ge=0)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lon: float | None = Field(default=None, ge=-180, le=180)
    mode: Literal["snap", "free"] = "snap"


class TaxiIn(BaseModel):
    kind: Literal["taxi_out", "taxi_in"]
    points: list[LatLonPoint] = Field(default_factory=list, max_length=30)
    version: int
    gate_ref: str | None = Field(default=None, max_length=40)  # arrival: the stand clicked as the last point
    # destination of a departure taxi, clicked on the map (omitted: the holding point already chosen)
    holding_ref: str | None = Field(default=None, max_length=30)
    holding_lat: float | None = Field(default=None, ge=-90, le=90)
    holding_lon: float | None = Field(default=None, ge=-180, le=180)


class HoldingIn(BaseModel):
    holding_ref: str = Field(min_length=1, max_length=30)
    holding_lat: float = Field(ge=-90, le=90)
    holding_lon: float = Field(ge=-180, le=180)
    version: int


class GatesIn(BaseModel):
    dep_gate: str | None = Field(default=None, max_length=20)
    arr_gate: str | None = Field(default=None, max_length=20)
    version: int


class PositionAnswerIn(BaseModel):
    id: str = Field(max_length=40)  # the move being answered: a newer one is never confirmed by mistake
    ok: bool


class PositionForceIn(BaseModel):
    id: str = Field(max_length=40)
    version: int
    cancel: bool = False  # True = the controller takes the proposal back


class TaxiStopIn(BaseModel):
    version: int
    stop: bool  # True = stop where it is, False = resume the taxi route


class RunwaysIn(BaseModel):
    version: int
    dep_rwy: str | None = Field(default=None, max_length=5, pattern=r"^[0-9]{2}[LRC]?$")
    arr_rwy: str | None = Field(default=None, max_length=5, pattern=r"^[0-9]{2}[LRC]?$")


class StepIn(BaseModel):
    direction: Literal["prev", "next"]
    version: int


class SimbriefConfirmIn(BaseModel):
    aircraft_id: str | None = Field(default=None, max_length=40)  # flight for the company, with this aircraft
    dep_gate: str = Field(min_length=1, max_length=20)  # mandatory: the aircraft starts at its stand
    arr_gate: str | None = Field(default=None, max_length=20)


class NoteIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)


class ForcePhaseIn(BaseModel):
    phase: str
    reason: str = Field(min_length=3, max_length=300)
    version: int


# ---------- SimBrief ----------
class SimbriefFetchIn(BaseModel):
    # SimBrief "Pilot ID" (numeric, shown in SimBrief > Account Settings).
    pilot_id: str = Field(pattern=r"^\s*\d{1,10}\s*$")
    aircraft_id: str | None = Field(default=None, max_length=40)  # aircraft of the company: the plan must match it


class AirportRef(BaseModel):
    """Reference position from the OurAirports public dataset (no ground data)."""
    icao: str
    name: str
    lat: float
    lon: float
    configured: bool  # ground data already loaded from OpenStreetMap


class SimbriefPreview(BaseModel):
    draft_id: str
    callsign: str
    aircraft_type: str
    departure: str
    departure_name: str | None
    arrival: str
    arrival_name: str | None
    route_string: str | None
    cruise_alt_ft: int | None
    total_nm: float
    est_time_s: float
    times_from_plan: bool
    waypoints: list[Waypoint]
    warnings: list[str]
    plan_meta: dict[str, str | int | float | None]
    dep_rwy: str | None = None
    arr_rwy: str | None = None


# ---------- leaderboard ----------
class LeaderEntry(BaseModel):
    rank: int | None = None  # None = registered, but no hour yet: listed after the ranking
    roles: list[str] = []
    user_id: str | None = None
    name: str
    avatar_url: str | None = None
    hours: float
    flights: int = 0
    active_days_30: int = 0
    rating: float | None = None
    reviews: int = 0
    score: float = 0
    stars: int
    level: str | None = None
    style: dict[str, str] = {}  # look bought in the shop


class Leaderboard(BaseModel):
    pilots: list[LeaderEntry]
    atc: list[LeaderEntry]


class StripIn(BaseModel):
    """ATC strip fields (shared between all controllers). Empty = not set."""
    squawk: str | None = Field(default=None, pattern=r"^[0-7]{4}$")
    initial_alt: int | None = Field(default=None, ge=0, le=60000)
    initial_alt_unit: Literal["FT", "FL"] = "FT"
    cruise_fl: int | None = Field(default=None, ge=0, le=600)
    approach_alt: int | None = Field(default=None, ge=0, le=60000)
    approach_alt_unit: Literal["FT", "FL"] = "FT"
    remarks: str | None = Field(default=None, max_length=120)
    sid: str | None = Field(default=None, max_length=12)
    star: str | None = Field(default=None, max_length=12)
    dep_rwy: str | None = Field(default=None, max_length=5)
    arr_rwy: str | None = Field(default=None, max_length=5)

    @model_validator(mode="after")
    def _fl_range(self):
        for v, u, label in ((self.initial_alt, self.initial_alt_unit, "Montée initiale"),
                            (self.approach_alt, self.approach_alt_unit, "Approche")):
            if v is not None and u == "FL" and v > 600:
                raise ValueError(f"{label} : un niveau de vol va de FL000 à FL600 (ex. FL060), pas {v}.")
        return self


class Strip(BaseModel):
    flight_id: str
    callsign: str
    aircraft_type: str
    pilot_name: str
    departure: str
    arrival: str
    phase: str
    dep_gate: str | None
    arr_gate: str | None
    squawk: str | None
    initial_alt: int | None
    initial_alt_unit: Literal["FT", "FL"]
    cruise_fl: int | None
    approach_alt: int | None
    approach_alt_unit: Literal["FT", "FL"]
    prefilled: list[str]
    remarks: str | None
    sid: str | None = None
    star: str | None = None
    dep_rwy: str | None = None
    arr_rwy: str | None = None
    updated_by: str | None
    updated_at: datetime | None
    can_edit: bool = False
    controller_callsign: str | None = None
    side: Literal["dep", "arr", "transit"] | None = None  # for the filter asked (airport or my sector); None = not concerned


FREQ_PATTERN = r"^1(1[89]|2\d|3[0-6])\.\d{2,3}$"


class AtcPositionIn(BaseModel):
    """Option 1: an airport position (kind=airport, icao, position APP/TWR/GND). Option 2: a centre (kind=center, CTR
    implied). The frequency is optional when a pre-recorded one exists."""
    kind: Literal["airport", "center"]
    icao: str = Field(min_length=3, max_length=4, pattern=r"^[A-Za-z0-9]{3,4}$")
    position: Literal["APP", "TWR", "GND"] | None = None
    frequency: str | None = Field(default=None, pattern=FREQ_PATTERN)
    languages: str | None = Field(default=None, max_length=80)  # sent to the Discord bot when the position opens


class PreopeningIn(AtcPositionIn):
    """Announced opening of a position later (at least 1 h ahead, one at a time per controller). start_at in UTC."""
    start_at: datetime


class PreopeningStaff(BaseModel):
    """Who holds, or will hold, one position of the airport around the time of a pre-opening."""
    position: Literal["APP", "TWR", "GND"]
    state: Literal["self", "open", "announced", "planned", "none"]
    controller: str | None = None
    user_id: str | None = None
    at: str | None = None  # HH:MM UTC, when it starts later than the pre-opening


class Preopening(BaseModel):
    id: str
    user_id: str
    controller: str
    callsign: str
    type: str
    icao: str
    name: str | None = None
    frequency: str
    start_at: datetime
    created_at: datetime
    status: Literal["prevue", "ouverte", "annulee", "expiree"]
    auto_error: str | None = None  # why it could not open by itself at its time (tried again)
    cancel_request_at: datetime | None = None  # the controller asked the Responsable ATC to cancel it
    cancel_reason: str | None = None
    can_cancel: bool = False  # direct cancellation (Responsable ATC, administrators)
    can_request_cancel: bool = False  # the controller himself: request with a mandatory reason
    can_decide: bool = False  # accept / refuse a pending request
    languages: str | None = None
    staff: list[PreopeningStaff] = []  # list only; empty for a centre


class FrequencyInfo(BaseModel):
    icao: str
    position: str
    frequency: str | None
    source: Literal["admin", "ourairports", "communaute"] | None
    name: str | None = None
    open_positions: list[str] = []
    missing_before: list[str] = []  # positions that must be open first (APP -> TWR -> GND)
    big: bool = False  # big airport (lib/atc_levels)
    level_block: str | None = None  # why the level of this controller does not allow it


class Handover(BaseModel):
    id: str
    airport: str
    position: str
    callsign: str
    frequency: str
    from_controller: str
    reason: str
    created_at: datetime
    deadline: datetime


class AtcPosition(BaseModel):
    id: str
    callsign: str
    type: str
    languages: str | None = None
    frequency: str
    controller: str
    user_id: str | None = None  # the controller's profile (/pilotes/{user_id})
    avatar_url: str | None = None
    airport: str | None
    lat: float | None
    lon: float | None
    radius_nm: float
    fir_id: str | None
    tracon_id: str | None
    ceiling_fl: int | None = None  # approach only: highest level it controls (lib/ceilings)
    opened_at: datetime
    last_seen: datetime
    locked: bool = False  # voice channel closed to newcomers (lib/frequency_lock)
    training: bool = False  # position fictive d'instructeur (formation) : invisible des autres, aucun envoi à Discord


class AirspaceResponse(BaseModel):
    attribution: str
    features: list[dict]


class ReviewIn(BaseModel):
    flight_id: str = Field(min_length=1, max_length=64)
    target_id: str = Field(min_length=1, max_length=64)
    rating: int = Field(ge=1, le=5)
    comment: str = Field(default="", max_length=500)


class Review(BaseModel):
    id: str
    flight_id: str
    callsign: str
    author_id: str
    author_name: str
    target_id: str
    target_name: str
    target_role: Literal["pilote", "atc"]
    rating: int
    comment: str
    status: Literal["pending", "accepted", "rejected"]
    created_at: datetime
    decided_at: datetime | None = None
    decided_by: str | None = None


class ReviewSent(Review):
    report: list[str] = []  # what the review complains about: categories of a report to offer (lib/review_watch)


class PublicReview(BaseModel):
    id: str
    author_name: str
    callsign: str
    target_role: Literal["pilote", "atc"]
    rating: int
    comment: str
    created_at: datetime


class Interaction(BaseModel):
    flight_id: str
    callsign: str
    departure: str
    arrival: str
    target_id: str
    target_name: str
    target_role: Literal["pilote", "atc"]
    at: datetime
    snoozed: bool = False  # reminder paused (« plus tard »): the opinion can still be given
    deadline: datetime | None = None  # last moment to give it
    in_flight: bool = False  # the controller closed the frequency, the flight goes on (both sides)


class ReviewDecisionIn(BaseModel):
    decision: Literal["accept", "reject"]


class Badge(BaseModel):
    key: str
    side: Literal["pilote", "atc", "tous", "compagnie"]
    name: str
    what: str  # what to do to win it
    goal: int
    value: int  # how far the member is
    at: datetime | None = None  # won on
    reward: int = 0  # credits it brings, once
    credit: int = 0  # how far the member is for these credits (flights with a controller)


class PublicProfile(BaseModel):
    id: str
    display_name: str
    avatar_url: str | None
    discord_username: str | None
    atc_allowed: bool
    atc_flights: int = 0  # « vols contrôlés »
    atc_sessions: int = 0  # closed sessions with at least one flight of another member
    atc_sessions_empty: int = 0  # and without any
    level: str | None
    stars: int
    pilot_hours: float
    atc_hours: float
    flights: int  # controlled: those that count
    flights_uncontrolled: int = 0
    flights_cancelled: int
    rating: float | None
    reviews_count: int
    reviews: list[PublicReview]
    member_since: datetime
    # roles held on the SkyCommunity Discord, shown as badges on the profile
    is_creator: bool = False
    is_admin: bool = False
    is_atc_lead: bool = False
    is_pilot: bool = True
    roles: list[str] = []  # same list as in the administration
    level_atc: str | None = None
    atc_grade: dict | None = None  # level that opens the positions (lib/atc_levels)
    # next title and the hours it takes (None = last one reached)
    next_level: tuple[float, float, str] | None = None  # hours of the current title, hours of the next one, its name
    next_level_atc: tuple[float, float, str] | None = None
    badges: list[Badge] = []
    company: dict | None = None  # company of the member right now
    style: dict[str, str] = {}  # look bought in the shop (lib/shop)
    wallet: int | None = None  # credits: only for the member and the Créateur
    can_delete: bool = False  # the viewer (administrator / creator) may delete this profile


class HistoryEntry(BaseModel):
    id: str
    callsign: str
    pilot_id: str
    pilot_name: str
    aircraft_type: str
    departure: str
    arrival: str
    phase: str
    departed_at: datetime | None
    arrived_at: datetime | None
    duration_min: int | None
    created_at: datetime
    control: str | None = None  # "oui" / "non" / "court" once finished (lib/hours.control_mark)


# ---------- ATC planning ----------
HHMM = r"^([01]\d|2[0-3]):[0-5]\d$"
DATE = r"^\d{4}-\d{2}-\d{2}$"


class PlanningIn(BaseModel):
    """An availability announced by a controller (times in UTC)."""
    date: str = Field(pattern=DATE)
    kind: Literal["airport", "center"]
    icao: str = Field(min_length=3, max_length=4, pattern=r"^[A-Za-z0-9]{3,4}$")
    position: Literal["APP", "TWR", "GND", "CTR"]
    frequency: str | None = Field(default=None, pattern=FREQ_PATTERN)
    start: str = Field(pattern=HHMM)
    end: str = Field(pattern=HHMM)


class PlanningChangeIn(PlanningIn):
    reason: str | None = Field(default=None, max_length=200)


class WeekDeadlineIn(BaseModel):
    """Deadline of the weekly announcements (Paris time); without a day, back to the usual Sunday."""
    monday: str = Field(pattern=DATE)
    day: str | None = Field(default=None, pattern=DATE)
    time: str | None = Field(default=None, pattern=HHMM)


class PlanningDecisionIn(BaseModel):
    decision: Literal["accept", "refuse"]
    comment: str | None = Field(default=None, max_length=200)


class PlanningRequest(BaseModel):
    id: str
    slot_id: str
    callsign: str
    requested_by: str
    requested_by_id: str
    requested_at: datetime
    reason: str | None = None
    before: dict
    changes: dict
    status: Literal["pending", "accepted", "refused"]
    decided_by: str | None = None
    decided_at: datetime | None = None
    comment: str | None = None


class PlanningSlot(BaseModel):
    id: str
    user_id: str
    controller: str
    date: str
    kind: Literal["airport", "center"]
    icao: str
    position: str
    callsign: str
    frequency: str
    start: str
    end: str
    name: str | None = None
    created_at: datetime
    updated_at: datetime
    last_change_by: str | None = None  # who validated the last modification
    pending_request: PlanningRequest | None = None
    can_request_change: bool = False
    can_delete: bool = False