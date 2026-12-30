import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { tr, useLang } from "@/lib/i18n";

/** Name of each page in the browser tab, by the start of its address. */
const PAGES: [string, string][] = [
  ["/flights/new", "Nouveau vol"], ["/history", "Historique des vols"], ["/evenements", "Événements"], ["/planning", "Planning ATC"],
  ["/classement", "Classement"], ["/compagnie", "Compagnies"], ["/boutique", "Boutique"], ["/signalements", "Signalements"],
  ["/profile", "Profil"], ["/pilotes/", "Profil"], ["/airports", "Aéroports"], ["/suivi", "Suivi des membres"], ["/admin", "Administration"],
  ["/mode", "Choix du mode"], ["/login", "Connexion"], ["/confidentialite", "Confidentialité"], ["/conditions-de-vente", "Conditions de vente"],
];

/** « Planning ATC · SkyRadar », « AFR12PA · SkyRadar » when a flight is open: several tabs can be told apart. */
export function usePageTitle(): void {
  const { pathname, search } = useLocation();
  const lang = useLang();
  const qc = useQueryClient();
  useEffect(() => {
    const id = pathname === "/" ? new URLSearchParams(search).get("f") : /^\/flights\/([^/]+)/.exec(pathname)?.[1];
    const flight = (): string | undefined => {
      const from = (key: unknown[]) => qc.getQueryData<{ callsign?: string }>(key)?.callsign;
      return id && id !== "new" ? from(["replay", id]) ?? from(["flight", id]) : undefined;
    };
    const show = () => {
      const page = PAGES.find(([p]) => pathname.startsWith(p))?.[1];
      const cs = flight();
      const name = cs ? (pathname.endsWith("/replay") ? tr("Replay {0}", [cs]) : cs) : page ? tr(page) : "";
      const title = name ? `${name} · SkyRadar` : "SkyRadar";
      if (document.title !== title) document.title = title;
    };
    show();
    return id ? qc.getQueryCache().subscribe(show) : undefined; // the callsign comes with the data of the flight
  }, [pathname, search, lang, qc]);
}
