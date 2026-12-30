import { Link } from "react-router-dom";
import LangSwitch from "@/components/LangSwitch";
import InstallApp from "@/components/InstallApp";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import AppShell, { ModeSwitch, useUiMode } from "@/components/AppShell";
import { FlightTable } from "@/pages/History";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiPatch } from "@/lib/api";
import { errMsg, useFlights } from "@/lib/hooks";
import type { User } from "@/lib/types";
import { ProfileCard, usePublicProfile } from "@/pages/PilotProfile";
import { ReviewPanel } from "@/components/Reviews";
import { MyAbsences } from "@/components/Absences";

import SoundSetting from "@/components/SoundSetting";
import { tr } from "@/lib/i18n";
import { APP_VERSION } from "@/lib/siteConfig";
function ProfileView({ user }: { user: User }) {
  const qc = useQueryClient();
  const mode = useUiMode(user);
  const mine = useFlights("mine");
  const pub = usePublicProfile(user.id);
  const [name, setName] = useState(user.display_name);
  const [sb, setSb] = useState(user.simbrief_id ?? "");
  const save = useMutation<User, unknown, void>({
    mutationFn: () => apiPatch<User>("/auth/me", { display_name: name, simbrief_id: sb.trim() || null }),
    onSuccess: (u) => {
      qc.setQueryData(["me"], u);
      toast.success(tr("Profil enregistré"));
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
      {pub.data && <ProfileCard p={pub.data} wallet={user.access.creator} />}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form
          className="space-y-4 rounded-xl border border-border bg-card p-5"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <h2 className="font-semibold">{tr("Mes informations")}</h2>
          <div className="space-y-1.5">
            <Label htmlFor="p-name">{tr("Nom affiché")}</Label>
            <Input id="p-name" value={name} onChange={(e) => setName(e.target.value)} data-testid="profile-name-input" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="p-sb">{tr("Pilot ID SimBrief")}</Label>
            <Input id="p-sb" value={sb} onChange={(e) => setSb(e.target.value.replace(/\D/g, "").slice(0, 12))} className="font-mono" data-testid="profile-simbrief-input" />
          </div>
          <Button type="submit" disabled={save.isPending} data-testid="profile-save-button">{tr("Enregistrer")}</Button>
        </form>
        <section className="space-y-5 rounded-xl border border-border bg-card p-5" data-testid="profile-preferences">
          <h2 className="font-semibold">{tr("Préférences")}</h2>
          <div className="space-y-2">
            <h3 className="text-sm text-muted-foreground">{tr("Rôle utilisé")}</h3>
            <ModeSwitch user={user} mode={mode} />
          </div>
          <div className="flex items-center justify-between gap-3 text-sm" data-testid="profile-language">
            <span className="text-muted-foreground">{tr("Langue de l'interface")}</span>
            <LangSwitch />
          </div>
          {(mode === "pilote" || user.access.pilote || user.access.atc) && <SoundSetting />}
        </section>
      </div>
      <MyAbsences user={user} />
      <ReviewPanel />
      <section className="space-y-3 overflow-x-auto rounded-xl border border-border bg-card p-5">
        <h2 className="font-semibold">{tr("Mes vols")}</h2>
        {mine.data?.flights.length ? <FlightTable flights={mine.data.flights} testId="my-flights-table" /> : <p className="text-sm text-muted-foreground" data-testid="my-flights-none">{mine.isLoading ? tr("Chargement…") : tr("Pas de vol")}</p>}
      </section>
      <div className="mx-auto max-w-sm">
        <InstallApp />
      </div>
      <p className="text-center text-xs text-muted-foreground">
        <Link to="/confidentialite" className="underline hover:text-foreground" data-testid="profile-privacy-link">{tr("Confidentialité et données personnelles")}</Link>{" · "}<Link to="/conditions-de-vente" className="underline hover:text-foreground">{tr("Mentions légales")}</Link>
        <span className="mt-1 block">SkyRadar · {tr("Version {0}", [APP_VERSION])}</span>
      </p>
    </div>
  );
}

export default function Profile() {
  return <AppShell>{(u) => <ProfileView user={u} />}</AppShell>;
}
