import { useState } from "react";
import { Download, Share, SquarePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";

import { tr } from "@/lib/i18n";
import { askInstall, isIos, isMacSafari, useInstall } from "@/lib/install";

/** Where to click, the device being used first; `only`: this device alone. */
export function InstallSteps({ only = false }: { only?: boolean }) {
  const mine = isIos ? "ios" : isMacSafari ? "mac" : /Android/.test(navigator.userAgent) ? "android" : "pc";
  return (
    <>
          {(only ? [mine] : [mine, ...["android", "ios", "pc", "mac"].filter((x) => x !== mine)]).map((k) =>
            k === "ios" ? (
              <div key={k} className="space-y-1" data-testid="install-help-ios">
                <p className="font-semibold">{tr("Sur iPhone / iPad :")}</p>
                <p>{tr("1. Ouvrez le site dans")}{" "}<b>{tr("Safari")}</b>{" "}{tr("(ou Chrome / Edge sur iOS 16.4 et plus).")}</p>
                <p>{tr("2. Appuyez sur")}{" "}<Share className="inline h-3.5 w-3.5" /> <b>{tr("Partager")}</b>{" "}{tr("en bas de l'écran.")}</p>
                <p>{tr("3. Choisissez")}{" "}<SquarePlus className="inline h-3.5 w-3.5" /> <b>{tr("« Sur l'écran d'accueil »")}</b>{tr(", puis")}{" "}<b>{tr("Ajouter")}</b>.</p>
              </div>
            ) : k === "mac" ? (
              <div key={k} className="space-y-1" data-testid="install-help-mac">
                <p className="font-semibold">{tr("Sur Mac (Safari) :")}</p>
                <p>{tr("En haut de l'écran, menu")}{" "}<b>{tr("Fichier")}</b>{tr(", puis")}{" "}<b>{tr("« Ajouter au Dock »")}</b>.</p>
              </div>
            ) : k === "android" ? (
              <div key={k} className="space-y-1" data-testid="install-help-android">
                <p className="font-semibold">{tr("Sur Android (Chrome) :")}</p>
                <p>{tr("Menu")}{" "}<b>⋮</b>{" "}{tr("en haut à droite →")}{" "}<b>{tr("« Installer l'application »")}</b>{" "}{tr("(ou « Ajouter à l'écran d'accueil »).")}</p>
              </div>
            ) : (
              <div key={k} className="space-y-1" data-testid="install-help-pc">
                <p className="font-semibold">{tr("Sur ordinateur (Chrome / Edge) :")}</p>
                <p>{tr("Icône d'installation à droite de la barre d'adresse.")}</p>
              </div>
            ),
          )}
          {!only && <p className="text-muted-foreground">{tr("L'icône SkyCommunity reste ensuite sur l'écran d'accueil et le radar s'ouvre en plein écran. Gratuit, sans store.")}</p>}
    </>
  );
}

/** « Installer l'appli »: Android / Chrome use the browser's own install prompt; on iPhone the user is shown the
 * two taps to do in Safari. `link`: a small text link instead of the wide button (login page). Hidden once the radar is already running as an installed app. */
export default function InstallApp({ link = false }: { link?: boolean }) {
  const [help, setHelp] = useState(false);
  const { installed } = useInstall();
  if (installed) return null;
  const install = async () => { if (!(await askInstall())) setHelp(true); };
  return (
    <div className="space-y-2" data-testid="install-app">
      {link ? (
        <button onClick={install} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" data-testid="install-app-button">
          <Download className="h-3.5 w-3.5" />{tr("Installer l'appli SkyRadar")}
        </button>
      ) : (
        <Button variant="outline" onClick={install} className="w-full" data-testid="install-app-button">
          <Download className="h-4 w-4" />{" "}{tr("Installer l'appli SkyRadar")}</Button>
      )}
      {help && (
        <div className="relative space-y-2 rounded-lg border border-[color:var(--sc-accent)]/40 bg-[color:var(--sc-accent)]/5 p-3 text-left text-xs leading-relaxed" data-testid="install-app-help">
          <button onClick={() => setHelp(false)} className="absolute right-2 top-2 text-muted-foreground" aria-label={tr("Fermer")}>
            <X className="h-4 w-4" />
          </button>
          <InstallSteps />
        </div>
      )}
    </div>
  );
}
