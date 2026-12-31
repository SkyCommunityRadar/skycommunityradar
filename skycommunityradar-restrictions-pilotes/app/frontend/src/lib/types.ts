import type { Look } from "@/components/Style";
// Hand-written mirrors of backend/models/schemas.py - keep in sync.
export type Role = "pilote" | "atc" | "instructeur" | "formation_pilote" | "admin" | "aucun"; // "aucun" = mode not chosen yet

export interface User {
  id: string;
  email: string | null;
  display_name: string;
  discord_id: string | null;
  avatar_url: string | null;
  role: Role;
  access: Access;
  roles?: string[]; // roles to display, highest first
  atc_allowed: boolean;
  simbrief_id: string | null;
  disabled: boolean;
  banned_until: string | null;
  ban_reason: string | null;
  roles_synced_at: string | null;
  created_at: string;
  inactivity?: Record<"pilote" | "atc", InactivityStatus> | null;
}

/** Inactivity rule (backend lib/activity) for one access. */
export interface InactivityStatus {
  kind: "pilote" | "atc";
  state: "non_concerne" | "actif" | "bientot" | "dispense" | "suspendu";
  last_activity: string | null;
  days_inactive: number | null;
  deadline: string | null;
  exempt_until: string | null;
  manual: boolean;
  reason: string | null;
  request_at: string | null;
}

export interface MemberActivity {
  id: string;
  display_name: string;
  avatar_url: string | null;
  badges: string[];
  status: InactivityStatus;
  flights_total: number;
  flights_30d: number;
  atc_hours: number;
  level?: AtcLevel | null;
  request_message: string | null;
  exempt_reason: string | null;
}

export interface ActivityRule {
  enabled: boolean;
  days: number;
  warn_days: number;
  by?: string;
  at?: string;
}

export interface ActivitySettings {
  since: string;
  pilote: ActivityRule;
  atc: ActivityRule;
  can_manage: { pilote: boolean; atc: boolean };
}

export interface Absence {
  id: string;
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  kinds: ("pilote" | "atc")[];
  start: string;
  end: string;
  days: number;
  reason: string;
  status: "en_attente" | "acceptee" | "refusee" | "annulee" | "ecourtee";
  auto: boolean;
  frequent: boolean;
  created_at: string;
  decided_by: string | null;
  decided_at: string | null;
  comment: string | null;
  ongoing: boolean;
  can_decide: boolean;
  can_end: boolean;
}

export interface Preopening {
  auto_error?: string | null; // why it could not open by itself at its time (tried again)
  id: string;
  user_id: string;
  controller: string;
  callsign: string;
  type: string;
  icao: string;
  name: string | null;
  frequency: string;
  start_at: string;
  created_at: string;
  status: "prevue" | "ouverte" | "annulee" | "expiree";
  cancel_request_at: string | null;
  cancel_reason: string | null;
  can_cancel: boolean;
  can_request_cancel: boolean;
  can_decide: boolean;
  languages?: string | null;
  /** The three positions of the airport at that time (empty for a centre). */
  staff?: { position: "APP" | "TWR" | "GND"; state: "self" | "open" | "announced" | "planned" | "none"; controller: string | null; at: string | null }[];
}

/** Rights computed server-side from the Discord roles - mirrors backend models/schemas.py Access. */
export interface Access {
  pilote: boolean;
  atc: boolean;
  atc_lead: boolean;
  pilot_lead: boolean;
  admin: boolean;
  creator: boolean;
  /** CEO of a virtual company */
  ceo?: boolean;
  /** Instructeur ATC : ouvre la Formation ATC */
  instructor_atc: boolean;
  /** Instructeur Pilote : ouvre la Formation Pilote */
  instructor_pilot: boolean;
}

export interface Gate {
  ref: string;
  lat: number;
  lon: number;
  kind: "stand" | "gate";
  auto?: boolean;
}

export interface Holding {
  ref: string;
  lat: number;
  lon: number;
  auto?: boolean; // name given by the site (its taxiway): none in OpenStreetMap
  rwy?: string[]; // runways it leads to, as written on the map: « 13L/31R »
}

export interface GroundLine {
  name: string;
  kind: string;
  path: number[][];
}

export interface GroundArea {
  kind: string;
  path: number[][];
}

export interface Ground {
  icao: string;
  name: string;
  lat: number;
  lon: number;
  fetched_at: string;
  source: string;
  gates: Gate[];
  holdings: Holding[];
  lines: GroundLine[];
  areas?: GroundArea[];
}

export interface GroundSummary {
  icao: string;
  name: string;
  lat: number;
  lon: number;
  gates: number;
  fetched_at: string;
}

export interface TaxiPreview {
  airport: string;
  path: number[][];
  names: string[];
  length_nm: number;
}

export interface GateRef {
  ref: string;
  lat: number;
  lon: number;
}

export interface AirportRef {
  icao: string;
  name: string;
  lat: number;
  lon: number;
  configured: boolean;
}

export interface Waypoint {
  ident: string;
  name: string | null;
  lat: number;
  lon: number;
  alt_ft: number | null;
  ias_kt: number | null;
  kind: string | null;
  via?: string | null;
  sid_star?: boolean;
  hidden?: boolean; // only draws a turn after take-off or before the final
  cum_nm: number;
  cum_s: number;
}

export interface TaxiRoute {
  airport: string;
  names: string[];
  path: number[][];
  length_nm: number;
  points: number[][];
  set_by_name: string;
  set_at: string;
}

export interface Position {
  lat: number;
  lon: number;
  heading: number;
  on_ground: boolean;
  track: string | null;
  distance_nm: number;
  total_nm: number;
  progress_pct: number;
  elapsed_s?: number;
  total_s?: number;
  prev_wp: string | null;
  next_wp: string | null;
  wp_index: number;
  alt_ft: number | null;
  kind: "estimee" | "manuelle";
  paused: boolean;
}

export interface ActionInfo {
  code: string;
  label: string;
  confirm: boolean;
  to?: string | null;
  blocked?: string | null; // why it cannot be used yet (taxi route not entered…)
  wait_until?: string | null; // controller: the pilot confirms first, the controller may from then on
  for_pilot?: boolean; // controller: confirms the step in the pilot's place
}

/** Place proposed by the controller, now: the aircraft only goes there once its pilot accepts. */
export interface PendingMove {
  lat: number; lon: number; heading: number;
  stops: boolean; // placed off its route: it waits there for « Continuer »
  nm: number | null; // along its track, from where the aircraft is (negative = back)
  force_at: string; // the controller may do without the answer from then on
}
/** Instruction of the controller, or change of frequency, the pilot has to answer (server: lib/pilot_notice). */
export interface PilotNoticeItem {
  id: string; group: string; code: string; by: string | null;
  args: { to?: string | null; frequency?: string | null; heading?: number; turn?: "left" | "right" | null; level?: string | null; kt?: number | null; ident?: string; notes?: string[]; dep?: string; arr?: string; names?: string[]; squawk?: string; text?: string };
}
export interface AtcMove {
  id: string; at: string; by: string; answer: "ok" | "wrong" | "refused" | null; mine: boolean; ask: boolean; pending: PendingMove | null;
}
export interface FlightSummary {
  control?: ControlMark;
  /** aircraft moved by its controller; `ask`: this pilot has not said yet whether the place is right */
  atc_move?: AtcMove | null;
  pilot_fixed?: { at: string; nm: number } | null; // responsible controller: last move made by the pilot
  returned_to_stand?: boolean;
  id: string;
  callsign: string;
  pilot_id: string;
  pilot_name: string;
  aircraft_type: string;
  departure: string;
  arrival: string;
  phase: string;
  prev_phase: string | null;
  source: "simbrief";
  version: number;
  hold: boolean;
  dep_gate: GateRef | null;
  arr_gate: GateRef | null;
  arr_gate_by: "pilote" | "atc" | null; // "pilote" = souhaitée, "atc" = assignée
  position: Position;
  created_at: string;
  updated_at: string;
  controller_callsign: string | null; // position responsible right now (null = non contrôlé)
  flight_time_s?: number; // planned flight time (SimBrief)
  dep_rwy?: string | null;
  arr_rwy?: string | null;
  vector?: VectorInfo | null; // radar vector in progress
  ground_kt?: number; // ground speed, 0 on the ground
  call?: { id: string; at: string; seen: boolean; silent: boolean; ack: boolean } | null; // controller in charge: their call to the pilot
  atc_call?: { id: string; at: string; seen: boolean; silent: boolean; ack: boolean; to: string } | null; // pilot: their call to the controller
  ceiling_ask?: { to: string; fl: number; above: boolean; mine: boolean } | null; // the pilot was asked whether they are under the ceiling
  handoff?: { to: string | null; frequency: string | null; auto_at: string } | null; // for the controller in charge: at the limit of their airspace
  transferred?: { id: string; from: string | null; to: string | null; frequency: string | null; mine: boolean; left: boolean } | null; // just changed controller
}

/** Frequency numbers of an airport or a centre, for the administrators. */
export interface FrequencyRow { position: "APP" | "TWR" | "GND" | "CTR"; frequency: string | null; original: string | null; source: "admin" | "ourairports" | "communaute" | null; by: string | null; open: string | null }
export interface FrequencyPlace { icao: string; name: string; positions: FrequencyRow[] }

/** Highest level of an approach (server: lib/ceilings). */
export interface Ceiling {
  key: string;
  icao: string;
  name: string;
  fl: number;
  published: number | null;
  source: "admin" | "publie" | "defaut";
  open: boolean;
  by: string | null;
}
export interface CeilingPage { default: number; min: number; max: number; items: Ceiling[] }

/** Radar vector given by the controller in charge (server: engine.vector_info). */
export interface VectorInfo {
  heading: number;
  turn: "left" | "right" | null;
  turning: boolean;
  turning_side: "left" | "right" | null;
  alt_ft: number | null;
  speed_kt: number;
  speed_set: boolean;
  by: string | null;
  by_callsign: string | null;
  since: string | null;
  label: string; // « CAP 270 · FL080 · 250 KT »
  path: number[][]; // next 3 minutes
  current_heading: number;
  current_alt_ft: number | null;
}

export interface FlightDetail extends FlightSummary {
  company?: { id: string; name: string; code: string; color: string; aircraft_id: string; reg: string; model: string; controlled_min?: number; pay?: { income: number; salary: number; grade: string; hours: number; minutes?: number; short?: boolean; extra?: boolean; promoted: string | null } } | null;
  route: Waypoint[];
  route_string: string | null;
  full_route?: string | null; // « LSGG/04 SIRO1N … TINI9W LFPG/27R »
  can_delete?: boolean; // administrator / creator: delete the flight for good
  can_edit_dep_rwy?: boolean; // controller: correct the runway (the route is re-planned)
  push_plan?: { dir: string; to: { lat: number; lon: number } } | null; // given by the controller, started by the pilot
  can_give_push?: boolean;
  can_give_taxi?: boolean;
  taxi_ok?: boolean; // start of the taxi authorised by the controller, started by the pilot
  runway_plan?: { backtrack: boolean; takeoff: boolean } | null; // line-up / take-off chosen by the controller, started by the pilot
  can_give_runway?: boolean;
  can_backtrack?: boolean;
  can_nudge?: boolean;
  pilot_fix?: { max_nm: number; forward_left: number; wait_until: string | null; blocked: string | null } | null; // controlled pilot: own moves, within limits
  can_stop_taxi?: boolean; // « Stop / Reprendre » while taxiing (ATC if controlled, pilot otherwise)
  can_edit_arr_rwy?: boolean;
  dep_runways?: string[];
  arr_runways?: string[];
  cruise_alt_ft: number | null;
  plan_meta: Record<string, string | number | null>;
  taxi_out: TaxiRoute | null;
  taxi_in: TaxiRoute | null;
  taxi_back?: TaxiRoute | null;
  allowed_actions: ActionInfo[];
  /** phase the « previous / next step » buttons lead to (null: no button) */
  step_prev?: string | null;
  step_next?: string | null;
  pilot_moves_left?: number | null;
  skipped?: boolean; // moved along its route to arrive at once: will not count
  uncontrolled?: boolean; // arrived without ever having a controller: will not count
  pilot_moves_wait_min?: number;
  controller_name: string | null;
  is_controller: boolean;
  sid: string | null;
  star: string | null;
  approach_note: string | null;
  pushback_dir: string | null;
  pushback_to?: { lat: number; lon: number } | null;
  can_control: boolean;
  can_edit_taxi: boolean;
  can_edit_gates: boolean;
  is_owner: boolean;
  // server-computed responsibility (backend lib/control.py)
  controlled: boolean;
  can_edit_taxi_out: boolean;
  can_edit_taxi_in: boolean;
  abandon_at?: string | null; // not moving, landed or still at its departure: cancelled at that time
  can_edit_dep_gate: boolean;
  can_edit_arr_gate: boolean;
  can_pick_holding: boolean;
  can_edit_profile?: boolean;
  /** placed by hand away from its route: point it goes to, direct, when it continues */
  resume_index?: number | null;
  can_nav?: boolean;
  can_vector?: boolean; // controller in charge (or administrator) only
  holding?: Holding_ | null;
  takeoff_cleared?: boolean;
  reject_until?: string | null;
  lineup?: number[][] | null;
  lineup_backtrack?: boolean;
  transfer_to?: { callsign: string | null; type: string | null; frequency: string | null }[]; // who may take the flight next, null = UNICOM
  can_take_back?: boolean;
  can_call?: boolean;
  can_call_atc?: boolean;
  pilot_notices?: (Pick<PilotNoticeItem, "id" | "code" | "args"> & { ack: boolean })[]; // controller in charge: instructions given, answered or not
  ceiling_join?: { to: string; frequency: string; fl: number }[]; // pilot: approaches they may join by saying they are under the ceiling
  direct_max?: number | null; // controller: last point a direct may go to (the TOD is never skipped)
  toc_nm?: number | null;
  tod_nm?: number | null;
  can_edit_strip: boolean;
  holding_point: { ref: string | null; lat: number; lon: number } | null;
  dep_name: string | null;
  arr_name: string | null;
  dep_rwy: string | null;
  arr_rwy: string | null;
  has_pdf: boolean;
}

export interface FlightsResponse {
  server_time: string;
  flights: FlightSummary[];
}

export interface FlightEvent {
  id: string;
  flight_id: string | null;
  callsign: string | null;
  at: string;
  type: string;
  label: string;
  actor_name: string;
  actor_role: string;
  details: string | null;
}

export type ControlOp =
  | "pause"
  | "resume"
  | "set_waypoint"
  | "set_progress"
  | "set_position"
  | "clear_position"
  | "direct_to";

export interface ControlIn {
  op: ControlOp;
  version: number;
  waypoint_index?: number;
  progress_nm?: number;
  lat?: number;
  lon?: number;
  mode?: "snap" | "free";
}

export interface SimbriefPreview {
  draft_id: string;
  callsign: string;
  aircraft_type: string;
  departure: string;
  departure_name: string | null;
  arrival: string;
  arrival_name: string | null;
  route_string: string | null;
  cruise_alt_ft: number | null;
  total_nm: number;
  est_time_s: number;
  times_from_plan: boolean;
  waypoints: Waypoint[];
  warnings: string[];
  plan_meta: Record<string, string | number | null>;
  dep_rwy: string | null;
  arr_rwy: string | null;
}

export type AltUnit = "FT" | "FL";

export interface StripIn {
  squawk: string | null;
  initial_alt: number | null;
  initial_alt_unit: AltUnit;
  cruise_fl: number | null;
  approach_alt: number | null;
  approach_alt_unit: AltUnit;
  remarks: string | null;
  // pre-filled from SimBrief, the ATC can change them (empty = back to the plan)
  sid: string | null;
  star: string | null;
  dep_rwy: string | null;
  arr_rwy: string | null;
}

export interface Strip extends StripIn {
  /** Lettre ATIS (A-Z) calculée comme le bot Discord pour l'aéroport de départ */
  atis_letter?: string | null;
  prefilled: string[];
  flight_id: string;
  callsign: string;
  aircraft_type: string;
  pilot_name: string;
  departure: string;
  arrival: string;
  phase: string;
  dep_gate: string | null;
  arr_gate: string | null;
  updated_by: string | null;
  updated_at: string | null;
  can_edit: boolean; // server-side: the flight concerns one of my positions
  side: "dep" | "arr" | "transit" | null; // section of the board for the airport / sector asked
  controller_callsign: string | null;
}

/** Option 1: airport position (APP → TWR → GND order). Option 2: centre (CTR implied). */
export interface AtcPositionIn {
  kind: "airport" | "center";
  icao: string;
  position?: "APP" | "TWR" | "GND";
  frequency?: string;
  /** Same labels as Discord: "🇫🇷 FR" | "🇬🇧 EN" | "🇫🇷🇬🇧 FR / EN" */
  languages?: string;
}

export interface FrequencyInfo {
  icao: string;
  position: string;
  frequency: string | null;
  source: "admin" | "ourairports" | "communaute" | null;
  name: string | null;
  open_positions: string[];
  missing_before: string[];
  big?: boolean;
  level_block?: string | null;
}

/** Level of a controller: what it may open (lib/atc_levels on the server). */
export interface AtcLevel {
  level: 1 | 2 | 3;
  name: string;
  auto: 1 | 2 | 3;
  manual: 1 | 2 | 3 | null;
  free: boolean;
  controlled: number;
  sessions: number;
  lost: number; // levels lost for lack of practice
  drop_at: string | null; // when the next one goes
  rating: number | null;
  next: { name: string; missing: number; missing_sessions: number; rating: number | null } | null;
}

export interface AtcLevelSettings {
  confirme: number;
  sessions_confirme: number;
  rating_confirme: number;
  expert: number;
  sessions_expert: number;
  rating: number; // Expert
  drop_days: number;
  drop_all_days: number;
  by: string | null;
  at: string | null;
  big: { icao: string; name: string }[];
}

export interface Handover {
  id: string;
  airport: string;
  position: string;
  callsign: string;
  frequency: string;
  from_controller: string;
  reason: string;
  created_at: string;
  deadline: string;
}

export interface AtcPosition {
  id: string;
  /** Position fictive d'instructeur (jamais envoyée à Discord) */
  training?: boolean;
  callsign: string;
  type: string;
  locked?: boolean; // voice channel closed to newcomers
  languages?: string | null; // « 🇫🇷 FR », « 🇬🇧 EN », « 🇫🇷🇬🇧 FR / EN »
  frequency: string;
  controller: string;
  user_id?: string | null;
  avatar_url?: string | null;
  airport: string | null;
  lat: number | null;
  lon: number | null;
  radius_nm: number;
  fir_id: string | null;
  tracon_id: string | null;
  ceiling_fl?: number | null; // approach: highest level it controls
  opened_at: string;
  last_seen: string;
}

export interface AirspaceFeature {
  type: "Feature";
  geometry: { type: string; coordinates: unknown };
  properties: { id: string; name: string; kind: "fir" | "tracon"; prefixes: string[] };
}

export interface AirspaceResponse {
  attribution: string;
  features: AirspaceFeature[];
}

export interface ReviewIn {
  flight_id: string;
  target_id: string;
  rating: number;
  comment: string;
}

export interface Review {
  id: string;
  flight_id: string;
  callsign: string;
  author_id: string;
  author_name: string;
  target_id: string;
  target_name: string;
  target_role: "pilote" | "atc";
  rating: number;
  comment: string;
  status: "pending" | "accepted" | "rejected";
  created_at: string;
  decided_at: string | null;
  decided_by: string | null;
}

export interface PublicReview {
  id: string;
  author_name: string;
  callsign: string;
  target_role: "pilote" | "atc";
  rating: number;
  comment: string;
  created_at: string;
}

export interface Interaction {
  flight_id: string;
  callsign: string;
  departure: string;
  arrival: string;
  target_id: string;
  target_name: string;
  target_role: "pilote" | "atc";
  at: string;
  snoozed?: boolean;
  deadline?: string | null;
  in_flight?: boolean; // the controller closed the frequency, the flight goes on
}

/** Answer to a review: categories of a report to offer, when it complains about something (server: lib/review_watch). */
export interface ReviewSent extends Review { report: string[] }

/** Badge of a member (server: lib/badges). */
export interface Badge {
  key: string;
  side: "pilote" | "atc" | "tous" | "compagnie";
  name: string;
  what: string;
  goal: number;
  value: number;
  at: string | null; // won on
  reward?: number; // credits it brings, once
}

/** One line of the bell. */
export interface Notif {
  id: string;
  kind: string;
  title: string;
  body: string;
  unread?: boolean;
  href?: string | null;
  flight_id?: string;
  target_id?: string;
  badges?: Pick<Badge, "key" | "side" | "name" | "what" | "reward">[];
  fresh?: boolean; // badge not shown yet on any device
}

/** Virtual companies - mirrors backend routers/companies.py. */
export interface CompanyCard {
  id: string;
  name: string;
  code: string;
  color: string;
  logo_url: string | null;
}
export interface MyCompany {
  available: boolean; // false while training
  can_create: boolean;
  company: CompanyCard | null;
  ceo: boolean;
  ceo_role: boolean;
}
/** A real airline, to fill the creation form. */
export interface RealAirline {
  code: string;
  name: string;
  color: string;
  models: string[];
}
/** Member with the CEO role on Discord. */
export interface CompanyCeo {
  user_id: string;
  name: string;
  avatar_url: string | null;
  discord_username?: string | null;
  company_id: string | null;
  company_name: string | null;
  leads: boolean;
}
export interface CompanyListed extends CompanyCard {
  admin?: { cash: number; hours_30d: number; flights_30d: number; models: number; ceo_avatar: string | null; ceo_role: boolean }; // administrators only
  ceo_name: string | null;
  pilots: number;
  aircraft: number;
}
export interface CompanyTotals {
  flights: number;
  hours: number;
  flights_30d: number;
  hours_30d: number;
  last_flight_at: string | null;
}
export interface CompanyPilot extends CompanyTotals {
  grade: string;
  style?: Look;
  bonus_left: number | null; // only for the CEO, and never for oneself
  user_id: string;
  name: string;
  avatar_url: string | null;
  discord_username?: string | null;
  ceo: boolean;
  joined_at: string;
}
export interface CompanyAircraft {
  id: string;
  type: string;
  model: string;
  reg: string;
  hours: number;
  flights: number;
  resale: number | null;
  busy: { flight_id: string; callsign: string; pilot_name: string } | null;
}
export interface Company extends CompanyCard {
  created_at: string;
  can_manage: boolean; // CEO or administrator: pilots
  can_spend: boolean; // CEO or Créateur: aircraft, salaries, bonuses (the other administrators only look)
  can_admin: boolean; // administrator: identity, logo, CEO, aircraft allowed
  models: string[]; // what the company may buy
  ceo_id: string | null;
  is_member: boolean;
  is_ceo: boolean;
  ceo_name: string | null;
  stats: CompanyTotals;
  pilots: CompanyPilot[];
  fleet: CompanyAircraft[];
  badges: Badge[];
  mine: { wallet: number; earned: number; grade: string; next_grade: { name: string; hours: number } | null; salary: number } | null;
  finances: CompanyFinances | null;
  recent: { id: string; callsign: string; pilot_id: string; pilot_name: string; departure: string; arrival: string; phase: string; reg: string; model: string; at: string; hours: number }[];
}
type Grade = "eleve" | "copilote" | "commandant";
export interface CompanyFinances {
  cash: number;
  month: { income: number; salaries: number; bonuses: number; aircraft: number; badges: number; packs: number };
  rates: Record<"leger" | "regional" | "moyen" | "long" | "geant", number>; // credits per hour under control
  salaries: Record<Grade, number>;
  limits: { min: number; max: number; share: number }; // share: % of what the flight brings, at most
  grades: { copilote: number; commandant: number }; // hours in the company
  rows: { id: string; kind: "vol" | "prime" | "achat" | "vente" | "badge" | "pack"; at: string; cash: number; pay: number | null; income: number | null; minutes: number | null; short: boolean; user_name: string | null; detail: string | null; flight_id: string | null }[];
}
/** Every figure of the credits, for the Créateur (server: lib/economy). */
export type EconomyPart = "income" | "price" | "grades" | "pay" | "atc" | "rank" | "rules" | "badges" | "company_badges" | "shop" | "shop_level";
type EconomyValues = Record<EconomyPart, Record<string, number>>;
export interface Economy {
  values: EconomyValues;
  defaults: EconomyValues;
  by: string | null;
  at: string | null;
  badges: Pick<Badge, "key" | "side" | "name" | "what">[];
  company_badges: Pick<Badge, "key" | "side" | "name" | "what">[];
  shop: Pick<ShopItem, "key" | "kind" | "name" | "collection">[];
  collections: Pick<ShopCollection, "key" | "group" | "name">[];
  levels: (ShopLevel | null)[]; // what each level of the shop asks, in order; null: everyone
}
export interface ShopItem {
  key: string;
  kind: "crest" | "name" | "frame" | "banner";
  name: string;
  price: number;
  owned: boolean;
  collection: string;
  left: number | null; // copies left; null: as many as wanted
}
/** Level asked to buy: one side is enough, the pilot or the controller. */
export interface ShopLevel {
  step: number;
  pilot: string; // title of the pilot
  hours: number; // flown, for that title
  atc: string; // level of the controller
}
/** Four pieces that match (server: lib/shop). */
export interface ShopCollection {
  key: string;
  group: "fixe" | "saison" | "limite" | "prestige"; // prestige: in euros only
  shelf: "aviation" | "paysages" | null; // of the permanent ones
  name: string;
  text: string;
  open: boolean; // false: has left the shop, shown because the member has a piece of it
  until: string | null; // last day
  needs: ShopLevel | null;
  locked?: boolean; // the member does not have that level yet
}
/** A seasonal or limited collection, for the Créateur. */
export interface ShopRelease extends ShopCollection {
  stock: number | null; // of each piece; the members only know what is left
  period: [string, string] | null; // usual first and last day, « 12-01 »
  sold: number; // since it was last put in the shop
  opened_at: string | null;
  price: number; // the four pieces
  owners: number;
  items: Pick<ShopItem, "key" | "kind" | "name">[];
}
export interface ShopPage {
  wallet: number;
  style: Look;
  items: ShopItem[];
  collections: ShopCollection[];
  level: { step: number; hours: number; atc: string | null }; // of the member
  euro: Euros;
}
/** Purchases in euros (server: lib/premium). */
export interface EuroProduct {
  key: string;
  kind: "set" | "credits" | "company";
  name: string;
  cents: number;
  credits: number;
}
export interface EuroOrder {
  id: string;
  number: string;
  product: string;
  kind: EuroProduct["kind"];
  name: string;
  credits: number;
  cents: number;
  status: "pending" | "paid" | "refunding" | "refunded" | "disputed";
  at: string;
  refunded_at: string | null;
  test: boolean;
  until: string | null; // last moment to change one's mind
  can_withdraw: boolean;
}
export interface Euros {
  open: boolean;
  test: boolean; // test key: the Créateur only, no real money
  products: EuroProduct[];
  orders: EuroOrder[];
  company: string | null; // the one the member runs
  cap: number; // cents, over 30 days
  left: number;
}
/** A session of control that has just been paid (server: lib/atc_pay). */
export interface AtcPaid {
  callsign: string;
  minutes: number;
  flights: number;
  amount: number;
}
/** One movement of the credits of a member (server: lib/ledger). */
export interface CreditMove {
  id: string;
  kind: "vol" | "controle" | "classement" | "badge" | "prime" | "achat" | "pack";
  amount: number; // negative: spent
  detail: string | null;
  company: string | null;
  minutes: number | null;
  flights: number | null;
  days: number | null;
  at: string;
  user_id?: string | null; // for the administrators; null: the member is gone
  user_name?: string;
}
export interface CreditPage {
  rows: CreditMove[];
  next: number | null;
  totals: { wallet: number; won: number; spent: number; unlisted: number } | null;
}
/** Bonus of the ranking (server: lib/rank_bonus). */
export interface RankBonus {
  values: Record<"first" | "second" | "third", number>; // per day at that place
  places: number;
  week: Record<"pilots" | "atc", { days: number; amount: number }>;
  active: Record<"pilots" | "atc", boolean>;
}
export interface AtcPay {
  level: 1 | 2 | 3;
  rate: number; // per hour with traffic, at this level
  rates: [number, number, number];
  flight: number; // for each flight controlled
  full_hours: number; // paid in full each week, then `extra_pay` %
  extra_pay: number;
  week_hours: number; // already paid this week, flown and controlled
  session: Omit<AtcPaid, "callsign"> | null; // the one going on
}
export interface CompanyCandidate {
  user_id: string;
  name: string;
  avatar_url: string | null;
  discord_username?: string | null;
  company_name?: string | null;
}
export interface AircraftModel {
  type: string;
  model: string;
  price: number;
}

export interface PublicProfile {
  id: string;
  display_name: string;
  avatar_url: string | null;
  discord_username: string | null;
  atc_allowed: boolean;
  level: string | null;
  stars: number;
  pilot_hours: number;
  atc_hours: number;
  atc_flights: number; // « vols contrôlés »
  atc_sessions: number; // closed, with at least one flight of another member
  atc_sessions_empty: number;
  flights: number; // controlled
  flights_uncontrolled: number;
  flights_cancelled: number;
  rating: number | null;
  reviews_count: number;
  reviews: PublicReview[];
  member_since: string;
  is_creator?: boolean;
  is_admin?: boolean;
  is_atc_lead?: boolean;
  is_pilot?: boolean;
  roles?: string[];
  level_atc?: string | null;
  atc_grade?: AtcLevel | null;
  next_level?: [number, number, string] | null; // hours of the current title, of the next one, its name
  next_level_atc?: [number, number, string] | null;
  can_delete?: boolean;
  badges?: Badge[];
  style?: Look;
  wallet?: number | null; // for the member and the Créateur only
  company?: (CompanyCard & { ceo: boolean; joined_at: string; hours: number; flights: number }) | null;
}

/** Finished flight: controlled, not controlled, or controlled but too short to count (null: cancelled, or not finished). */
export type ControlMark = "oui" | "non" | "court" | null;

export interface HistoryEntry {
  id: string;
  callsign: string;
  pilot_id: string;
  pilot_name: string;
  aircraft_type: string;
  departure: string;
  arrival: string;
  phase: string;
  departed_at: string | null;
  arrived_at: string | null;
  duration_min: number | null;
  created_at: string;
  control: ControlMark; // once finished
}

export interface LeaderEntry {
  rank: number | null; // null = registered, no hour yet
  roles: string[];
  user_id: string | null;
  name: string;
  avatar_url: string | null;
  hours: number;
  flights: number;
  active_days_30: number;
  rating: number | null;
  reviews: number;
  score: number;
  stars: number;
  level: string | null;
  style?: Look;
}

// ---------- ATC planning (backend routers/planning.py) ----------
export interface PlanningIn {
  date: string; // YYYY-MM-DD (UTC)
  kind: "airport" | "center";
  icao: string;
  position: "APP" | "TWR" | "GND" | "CTR";
  frequency?: string | null;
  start: string; // HH:MM UTC
  end: string;
}

export interface PlanningWeek {
  monday: string;
  deadline: string;
  /** deadline as a day and an hour in Paris */
  day: string;
  time: string;
  counted: boolean;
  moved: boolean;
  closed: boolean;
  mine: "a_inscrire" | "annoncee" | "tenue" | "absence" | "attente" | "manquee" | null;
  missing: string[] | null;
}
export interface PlanningRule {
  weeks: PlanningWeek[];
  can_edit: boolean;
}

/** An availability as it is, or as it is asked. */
export type PlanningAsked = Pick<PlanningSlot, "date" | "icao" | "position" | "callsign" | "frequency" | "start" | "end" | "name">;
export interface PlanningRequest {
  id: string;
  slot_id: string;
  callsign: string;
  requested_by: string;
  requested_by_id: string;
  requested_at: string;
  reason: string | null;
  before: PlanningAsked;
  changes: PlanningAsked;
  status: "pending" | "accepted" | "refused";
  decided_by: string | null;
  decided_at: string | null;
  comment: string | null;
}

export interface PlanningSlot {
  id: string;
  user_id: string;
  controller: string;
  date: string;
  kind: "airport" | "center";
  icao: string;
  position: string;
  callsign: string;
  frequency: string;
  start: string;
  end: string;
  name: string | null;
  created_at: string;
  updated_at: string;
  last_change_by: string | null;
  pending_request: PlanningRequest | null;
  can_request_change: boolean;
  can_delete: boolean;
}

/** Holding pattern (attente) on a fix of the route - backend engine.holding_info. */
export interface Holding_ {
  ident: string;
  turns: number | null;
  turn?: "left" | "right"; // side of the racetrack turns (right = standard)
  laps_done: number;
  entered: boolean;
  exit: boolean;
  inbound: number;
  leg_s: number;
  speed_kt: number;
  lap_s: number;
  path: number[][];
  turns_done: boolean;
}


export interface AtisInfo {
  icao: string;
  letter?: string | null;
  name?: string | null;
  wind_deg?: number;
  wind_speed_kt?: number;
  qnh?: number;
  visibility_m?: number;
  temp_c?: number | null;
  text?: string;
  raw?: string | null;
  runways_dep?: string[];
  runways_arr?: string[];
  frequencies?: Record<string, string>;
  airport_db?: boolean;
  metar_ok?: boolean;
  metar_source?: string | null;
  elevation_ft?: number | null;
  iata?: string | null;
}
/** Community events (« Événements »). */
export interface EventCard {
  id: string;
  title: string;
  start: string;
  end: string;
  airports: string[];
  state: "soon" | "live" | "past" | "cancelled";
  image_url: string | null;
  pilots: number;
  controllers: number;
  posts: number; // positions to fill
  mine: { side: "pilote" | "atc"; post: string | null } | null;
}
export interface EventMember { user_id: string; name: string; avatar_url: string | null; style?: { banner?: string; frame?: string; name?: string } }
export interface EventPage extends EventCard {
  description: string;
  places: { icao: string; name: string }[];
  author: string | null;
  pilot_list: EventMember[];
  post_list: { post: string; icao: string; type: "APP" | "TWR" | "GND"; by: EventMember | null }[];
  can_manage: boolean;
  can_pilot: boolean;
  can_atc: boolean;
}
/** Replay of a flight (GET /flights/{id}/replay). samples: [time ms, lat, lon, alt ft, heading, phase, on ground,
 * moved there by hand (the aircraft did not fly from the point before)] */
export type ReplaySample = [number, number, number, number, number, string, boolean, boolean];
export interface ReplayEvent {
  at: string;
  type: string;
  label: string;
  details: string | null;
  actor_name: string | null;
  actor_role: string | null;
}
export interface FlightReplay {
  control: ControlMark;
  id: string;
  callsign: string;
  pilot_id: string;
  pilot_name: string | null;
  aircraft_type: string | null;
  departure: string;
  arrival: string;
  phase: string;
  route: [number, number, string | null][];
  samples: ReplaySample[];
  events: ReplayEvent[];
}
