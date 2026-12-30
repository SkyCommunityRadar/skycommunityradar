import { useState } from "react";
import { Download, X } from "lucide-react";
import { InstallSteps } from "@/components/InstallApp";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { askInstall, isIos, isMacSafari, useInstall } from "@/lib/install";
import { tr } from "@/lib/i18n";

const KEY = "sc.install.closed";
const DAYS = 30; // the cross hides it for a month on this device
const hidden = () => Date.now() - Number(localStorage.getItem(KEY) ?? 0) < DAYS * 86_400_000;

/** Strip « Installer l'application » of the radar, ours: the one of Safari never comes back once closed, and a site cannot
 * show it. Only where the application can be installed, and not inside the application itself. */
export default function InstallBar() {
  const { evt, installed } = useInstall();
  const [closed, setClosed] = useState(hidden);
  const [help, setHelp] = useState(false);
  if (closed || installed || !(evt || isIos || isMacSafari)) return null;
  const close = () => { localStorage.setItem(KEY, String(Date.now())); setClosed(true); };
  return (
    <div className="flex min-h-11 shrink-0 items-center gap-3 border-b border-border bg-[color:var(--sc-panel)] side:hidden pl-[max(0.75rem,env(safe-area-inset-left))] pr-[env(safe-area-inset-right)] sm:pl-[max(1rem,env(safe-area-inset-left))]" data-testid="install-bar">
      <img src="/logo.png" alt="" className="h-7 w-7 shrink-0 rounded-full" />
      <p className="min-w-0 flex-1 truncate text-sm font-semibold">
        {tr("L'application SkyRadar")}<span className="font-normal text-muted-foreground max-md:hidden"> · {tr("Le radar dans sa propre fenêtre, gratuit et sans store.")}</span>
      </p>
      <Button size="sm" onClick={async () => { if (!(await askInstall())) setHelp(true); }} data-testid="install-bar-button"><Download className="h-4 w-4" /> {tr("Installer")}</Button>
      <button type="button" onClick={close} className="flex h-11 w-10 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground" aria-label={tr("Fermer")} title={tr("Fermer")} data-testid="install-bar-close">
        <X className="h-4 w-4" />
      </button>
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent className="sm:max-w-md" data-testid="install-bar-help">
          <DialogTitle>{tr("Installer l'appli SkyRadar")}</DialogTitle>
          <DialogDescription className="sr-only">{tr("Où cliquer, selon votre appareil.")}</DialogDescription>
          <div className="space-y-3 text-sm leading-relaxed"><InstallSteps only /></div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
