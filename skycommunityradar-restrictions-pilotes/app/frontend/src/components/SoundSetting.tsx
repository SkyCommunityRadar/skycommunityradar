import { useEffect, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { chime, DEFAULT_VOLUME, getVolume, setVolume } from "@/lib/alertSound";
import { tr } from "@/lib/i18n";

/** Volume of the alerts (kept on this device), with a test. */
export default function SoundSetting({ className }: { className?: string }) {
  const [v, setV] = useState(getVolume);
  useEffect(() => {
    const on = () => setV(getVolume());
    window.addEventListener("sc-alert-volume", on);
    return () => window.removeEventListener("sc-alert-volume", on);
  }, []);
  const test = async () => {
    if (!v) setVolume(DEFAULT_VOLUME);
    if (!(await chime())) toast.error(tr("Votre navigateur bloque le son : autorisez-le pour ce site."));
  };
  return (
    <div className={className} data-testid="sound-setting">
      <div className="flex items-center gap-3 text-sm">
        <button type="button" onClick={() => setVolume(v ? 0 : DEFAULT_VOLUME)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:text-foreground"
          title={v ? tr("Couper le son") : tr("Remettre le son")} aria-label={v ? tr("Couper le son") : tr("Remettre le son")} data-testid="sound-mute">
          {v ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
        </button>
        <input type="range" min={0} max={1} step={0.1} value={v} onChange={(e) => setVolume(Number(e.target.value))} aria-label={tr("Volume de l'alerte")} className="min-w-0 flex-1 accent-[color:var(--sc-accent)]" data-testid="sound-volume" />
        <Button type="button" size="sm" variant="outline" onClick={() => void test()} data-testid="sound-test">{tr("Tester le son")}</Button>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{tr("Un son vous prévient quand une étape attend votre confirmation, quand l'ATC vous donne une consigne ou vous appelle, quand un pilote que vous contrôlez vous appelle, et quand il faut changer de fréquence. Gardez cette page ouverte, même derrière le simulateur.")}</p>
    </div>
  );
}
