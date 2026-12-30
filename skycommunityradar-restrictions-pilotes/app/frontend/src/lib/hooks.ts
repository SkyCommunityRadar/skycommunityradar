import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { credits } from "@/components/Style";
import { ApiError, apiGet } from "@/lib/api";
import type { AirportRef, FlightDetail, FlightEvent, FlightsResponse, Ground, GroundSummary, User } from "@/lib/types";

import { tr, trServer } from "@/lib/i18n";
export function errMsg(e: unknown): string {
  if (e instanceof ApiError) {
    const d = (e.body as { detail?: unknown } | null)?.detail;
    if (typeof d === "string") return trServer(d);
    if (Array.isArray(d) && d[0]?.msg) return tr("Données invalides : {0}", [d[0].msg]);
    if (e.status >= 500) return tr("Erreur serveur. Réessayez.");
    return tr("Erreur {0}", [e.status]);
  }
  return tr("Serveur injoignable. Vérifiez votre connexion.");
}

export const useMe = () =>
  useQuery<User>({
    queryKey: ["me"],
    queryFn: () => apiGet<User>("/auth/me"),
    retry: (n, e) => !(e instanceof ApiError && [401, 403, 404].includes(e.status)) && n < 2,
    staleTime: 30_000,
  });

/** Formation Pilote / Formation ATC: everything on the site is fictive (components/TrainingBar). */
export function useIsTraining(): boolean {
  const r = useMe().data?.role;
  return r === "instructeur" || r === "formation_pilote";
}

/** Which training the member may enter (server: lib/discord_roles.can_enter_training). */
export const canTrain = (u: User, m: "instructeur" | "formation_pilote"): boolean =>
  u.access.admin || (m === "instructeur" ? u.access.instructor_atc : u.access.instructor_pilot);

export const useFlights = (scope: "active" | "all" | "mine" = "active") =>
  useQuery<FlightsResponse>({
    queryKey: ["flights", scope],
    queryFn: () => apiGet<FlightsResponse>(`/flights?scope=${scope}`),
    refetchInterval: 2000,
  });

export const useFlight = (id: string | null | undefined) =>
  useQuery<FlightDetail>({
    queryKey: ["flight", id],
    queryFn: () => apiGet<FlightDetail>(`/flights/${id}`),
    enabled: !!id,
    refetchInterval: 2000,
  });

export const useFlightEvents = (id: string | null | undefined) =>
  useQuery<FlightEvent[]>({
    queryKey: ["flight-events", id],
    queryFn: () => apiGet<FlightEvent[]>(`/flights/${id}/events`),
    enabled: !!id,
    refetchInterval: 4000,
  });

/** Ground plan of an airport. A refused or failed request is asked again until it works: before, one failure was enough
 * to leave the airport empty (only the rough lines of the base map) until the page was loaded again. */
const groundQuery = (icao: string) => ({
  queryKey: ["ground", icao],
  queryFn: () => apiGet<Ground>(`/airports/${icao}/ground`),
  staleTime: 10 * 60_000,
  gcTime: 60 * 60_000,
  retry: 1,
  refetchInterval: (q: { state: { status: string; error: unknown } }) =>
    q.state.status === "error" && !(q.state.error instanceof ApiError && [401, 403, 404].includes(q.state.error.status)) ? 8000 : (false as const),
});

/** Real ground data (OpenStreetMap). First load of an airport can take up to ~1 min (Overpass). */
export const useGround = (icao: string | null | undefined) =>
  useQuery<Ground>({ ...groundQuery(icao ?? ""), enabled: !!icao && /^[A-Z0-9]{4}$/.test(icao) });

/** Airports around the map centre (zoom >= 12): their ground plan loads automatically, for every airport. Those already
 * loaded stay drawn as long as they are on the screen, even when others are nearer to the centre. */
export function useNearbyGrounds(bbox: [number, number, number, number] | null, zoom: number) {
  const qc = useQueryClient();
  const on = !!bbox && zoom >= 12;
  const center = bbox && [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2];
  // ~1 km grid: small pans reuse the same answer
  const key = on ? `${center![0].toFixed(2)},${center![1].toFixed(2)}` : null;
  const near = useQuery<AirportRef[]>({
    queryKey: ["nearby", key],
    queryFn: () => apiGet<AirportRef[]>(`/airports/nearby?lat=${center![0]}&lon=${center![1]}&radius_nm=8&limit=2`),
    enabled: on,
    staleTime: 10 * 60_000,
    gcTime: 60 * 60_000,
    placeholderData: (prev) => prev,
    refetchInterval: (q) => (q.state.status === "error" ? 5000 : false),
  });
  const codes = on ? (near.data ?? []).map((a) => a.icao) : [];
  const M = 0.03; // degrees: an airport is wider than its reference point
  const kept = !on ? [] : qc.getQueriesData<Ground>({ queryKey: ["ground"] }).map(([, g]) => g)
    .filter((g): g is Ground => !!g && !codes.includes(g.icao) && g.lat > bbox![0] - M && g.lat < bbox![2] + M && g.lon > bbox![1] - M && g.lon < bbox![3] + M);
  const grounds = useQueries({ queries: codes.map(groundQuery) });
  return {
    grounds: [...grounds.map((g) => g.data).filter((g): g is Ground => !!g), ...kept.slice(0, 4)].sort((a, b) => a.icao.localeCompare(b.icao)), // same order: nothing is drawn again
    loading: codes.filter((_, i) => grounds[i]?.isLoading),
    failed: codes.filter((_, i) => grounds[i]?.isError && !grounds[i]?.data && !(grounds[i]?.error instanceof ApiError && (grounds[i].error as ApiError).status === 404)),
    lost: on && near.isError && !kept.length, // the list itself does not come
  };
}

export const useLoadedAirports = () =>
  useQuery<GroundSummary[]>({ queryKey: ["airports"], queryFn: () => apiGet<GroundSummary[]>("/airports"), staleTime: 30_000 });

/** Mutation on a flight: writes the server's answer to the cache and refreshes lists + history. */
/** Message after moving an aircraft: controlled, the move is only proposed to its pilot. */
export const movedText = (done: string) => (f: FlightDetail) => (f.atc_move?.pending ? tr("Position proposée au pilote") : done);

export function useFlightMutation(flightId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation<FlightDetail, unknown, { fn: () => Promise<FlightDetail>; success?: string | ((f: FlightDetail) => string) }>({
    mutationFn: ({ fn }) => fn(),
    onSuccess: (data, vars) => {
      qc.setQueryData(["flight", flightId], data);
      if (vars.success) toast.success(typeof vars.success === "string" ? vars.success : vars.success(data));
      // « Terminer le vol »: the end-of-flight opinions open immediately
      if (data?.phase === "termine") {
        qc.invalidateQueries({ queryKey: ["interactions"] });
        for (const k of ["shop", "company", "profile"]) qc.invalidateQueries({ queryKey: [k] });
        const pay = data.company?.pay; // company flight: what it earned, at once
        if (pay) toast.success(pay.salary ? tr("Salaire reçu : {0}", [credits(pay.salary)]) : pay.short ? tr("Vol trop court par rapport au plan : pas de crédits.") : tr("Vol sans contrôleur : pas de crédits cette fois"), { description: pay.promoted ? tr("Promotion : vous êtes maintenant {0} !", [trServer(pay.promoted)]) : undefined, duration: 10_000 });
      }
    },
    onError: (e) => toast.error(errMsg(e)),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["flight", flightId] });
      qc.invalidateQueries({ queryKey: ["flight-events", flightId] });
      qc.invalidateQueries({ queryKey: ["flights"] });
    },
  });
}
