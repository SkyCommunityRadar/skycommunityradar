import { Link, Navigate, useLocation } from "react-router-dom";
import LangSwitch from "@/components/LangSwitch";
import InstallApp from "@/components/InstallApp";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { SiPlaystation } from "@icons-pack/react-simple-icons";
import { GraduationCap, Heart, Plane, RadioTower } from "lucide-react";
import { DiscordIcon } from "@/components/AppShell";
import { apiGet } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { ThemeGarland, ThemeGreeting, ThemeHat, useLogoSrc } from "@/components/ThemeDecor";
import { DONATE_URL } from "@/lib/siteConfig";
import VersionBadge from "@/components/VersionBadge";

import { labels, tr } from "@/lib/i18n";
const D_ERR: Record<string, string> = labels({
  refus: "Connexion Discord annulée.",
  bloque: "Ce compte est suspendu. Contactez un administrateur.",
  etat: "La demande de connexion a expiré, réessayez.",
  expire: "La demande de connexion a expiré, réessayez.",
  hors_serveur: "Votre compte Discord n'est pas membre du serveur SkyCommunity. Rejoignez-le puis reconnectez-vous.",
  sans_role: "Accès refusé : il faut le rôle Pilote ou ATC sur le serveur Discord SkyCommunity.",
  anti_raid: "Les inscriptions sont temporairement fermées (protection anti-raid). Réessayez un peu plus tard.",
});

const FEATURES = [
  { icon: Plane, title: "Pilotes", text: "Importez votre plan SimBrief et suivez votre vol du départ à l'arrivée." },
  { icon: RadioTower, title: "Contrôleurs", text: "Guidez les avions du sol à la croisière, en GND, TWR, APP ou CTR." },
  { icon: GraduationCap, title: "Formations", text: "Apprenez à voler ou à contrôler sur un radar réservé à l'entraînement." },
];

const WindowsLogo = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden><path d="M1 1h10.4v10.4H1zM12.6 1H23v10.4H12.6zM1 12.6h10.4V23H1zM12.6 12.6H23V23H12.6z" /></svg>
);
const XboxLogo = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden><path d="M4.102 21.033C6.211 22.881 8.977 24 12 24c3.026 0 5.789-1.119 7.902-2.967 1.877-1.912-4.316-8.709-7.902-11.417-3.582 2.708-9.779 9.505-7.898 11.417zm11.16-14.406c2.5 2.961 7.484 10.313 6.076 12.912C23.002 17.48 24 14.861 24 12.004c0-3.34-1.365-6.362-3.57-8.536 0 0-.027-.022-.082-.042-.063-.022-.152-.045-.281-.045-.592 0-1.985.434-4.805 3.246zM3.654 3.426c-.057.02-.082.041-.086.042C1.365 5.642 0 8.664 0 12.004c0 2.854.998 5.473 2.661 7.533-1.401-2.605 3.579-9.951 6.08-12.91-2.82-2.813-4.216-3.245-4.806-3.245-.131 0-.223.021-.281.046v-.002zM12 3.551S9.055 1.828 6.755 1.746c-.903-.033-1.454.295-1.521.339C7.379.646 9.659 0 11.984 0H12c2.334 0 4.605.646 6.766 2.085-.068-.046-.615-.372-1.52-.339C14.946 1.828 12 3.545 12 3.545v.006z" /></svg>
);
const PLATFORMS = [
  { icon: WindowsLogo, name: "PC" },
  { icon: XboxLogo, name: "Xbox" },
  { icon: SiPlaystation, name: "PS5" },
];

/** Radar-scope backdrop: concentric range rings + a slow sweep (pure CSS/SVG, no image to load). Centred on the page;
 * on a phone, on the logo (its middle is 6rem from the top), so that the rings are not cut by the blocks below. */
function RadarBackdrop() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,var(--sc-glow)_0%,var(--sc-topbar)_55%,var(--sc-deep)_100%)] max-sm:bg-[radial-gradient(130vw_34rem_at_50%_6rem,var(--sc-glow)_0%,var(--sc-topbar)_70%,var(--sc-deep)_100%)]" />
      <svg className="absolute left-1/2 top-1/2 max-sm:top-[calc(6rem+var(--sc-safe-top))] h-[160vmax] w-[160vmax] -translate-x-1/2 -translate-y-1/2 opacity-[0.22]" viewBox="-100 -100 200 200">
        {[18, 36, 54, 72, 90].map((r) => (
          <circle key={r} r={r} fill="none" stroke="#4AA8F0" strokeWidth="0.15" />
        ))}
        <line x1="-100" y1="0" x2="100" y2="0" stroke="#4AA8F0" strokeWidth="0.1" />
        <line x1="0" y1="-100" x2="0" y2="100" stroke="#4AA8F0" strokeWidth="0.1" />
      </svg>
      <div className="radar-sweep absolute left-1/2 top-1/2 max-sm:top-[calc(6rem+var(--sc-safe-top))] h-[160vmax] w-[160vmax] -translate-x-1/2 -translate-y-1/2" />
    </div>
  );
}

/** Who is there right now: the numbers only. Nothing at all when the sky is empty. */
function LiveNow() {
  const q = useQuery<{ flights: number; controllers: number }>({ queryKey: ["site-live"], queryFn: () => apiGet("/site/live"), refetchInterval: 30_000, retry: false });
  const { flights = 0, controllers = 0 } = q.data ?? {};
  const items = [
    flights > 0 && (flights > 1 ? tr("{0} vols en cours", [flights]) : tr("1 vol en cours")),
    controllers > 0 && (controllers > 1 ? tr("{0} contrôleurs en ligne", [controllers]) : tr("1 contrôleur en ligne")),
  ].filter(Boolean);
  if (!items.length) return null;
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-4 flex items-center gap-3 text-sm font-medium" data-testid="login-live">
      <span className="relative flex h-2 w-2" aria-hidden>
        <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400 opacity-60 motion-reduce:animate-none" />
        <span className="relative h-2 w-2 rounded-full bg-emerald-400" />
      </span>
      {items.map((t, i) => (
        <span key={i} className={i ? "border-l border-white/20 pl-3" : ""}>{t}</span>
      ))}
    </motion.div>
  );
}

export default function Login() {
  const logo = useLogoSrc();
  const me = useMe();
  const loc = useLocation();
  const from = (loc.state as { from?: string } | null)?.from ?? "/";
  const discord = useQuery<{ enabled: boolean }>({ queryKey: ["discord-status"], queryFn: () => apiGet("/auth/discord/status"), retry: false });
  const dErr = new URLSearchParams(loc.search).get("discord_error");

  // Only a *currently valid* session redirects; stale cached data after a 401 must not (redirect loop).
  if (me.isSuccess) return <Navigate to={from === "/login" ? "/" : from} replace />;

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-[color:var(--sc-deep)] px-4 pb-10 pt-[calc(3.5rem+var(--sc-safe-top))] max-sm:justify-start max-sm:pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pt-[calc(2.5rem+var(--sc-safe-top))]">
      <RadarBackdrop />
      <div className="absolute right-4 top-[calc(0.5rem+var(--sc-safe-top))] z-20 flex items-center gap-2 max-sm:left-4 max-sm:justify-between sm:top-[calc(1rem+var(--sc-safe-top))]">
        <a
          href={DONATE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="sc-press sc-shine inline-flex h-[30px] items-center gap-1.5 rounded-md bg-gradient-to-r from-pink-600 to-rose-500 px-3 text-xs font-semibold text-white"
          title={tr("Soutenir le projet")}
          data-testid="donate-home-button"
        >
          <Heart className="h-3.5 w-3.5 fill-white/90" />{tr("Soutenir")}
        </a>
        <LangSwitch />
      </div>
      <motion.main
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 flex w-full max-w-3xl flex-col items-center text-center"
      >
        <span className="relative inline-flex"><ThemeHat size="lg" /><img src={logo} alt={tr("SkyCommunity")} className="relative z-[1] h-20 w-20 rounded-full bg-white sm:h-24 sm:w-24 shadow-[0_0_60px_-10px_var(--sc-accent)] ring-4 ring-[color:var(--sc-accent)]/30" data-testid="login-logo-slot" /></span>
        <h1 className="mt-4 text-4xl font-bold sm:mt-6 tracking-tight sm:text-5xl">Sky<span className="text-[color:var(--sc-accent)]">Radar</span>
        </h1>
        <p className="mt-1.5 max-w-xl text-balance text-sm text-muted-foreground sm:mt-3 sm:text-base">{tr("Le ciel de SkyCommunity, sous vos yeux.")}</p>
        <VersionBadge className="mt-3" testId="login-version" />
        <LiveNow />
        <ThemeGreeting className="mt-2 text-sm font-semibold text-[color:var(--sc-accent-soft)]" />

        <div className="relative mt-5 w-full max-w-sm space-y-3 overflow-hidden rounded-2xl border border-white/10 bg-[color:var(--sc-sidebar)]/80 p-5 shadow-2xl backdrop-blur-md max-sm:max-w-none sm:mt-8 sm:p-6">
          <ThemeGarland className="absolute inset-x-0 top-0 h-[22px]" />
          <h2 className="text-lg font-semibold">{tr("Connexion")}</h2>
          <p className="text-balance text-xs text-muted-foreground">{tr("Vos accès suivent vos rôles sur le Discord SkyCommunity.")}</p>
          <button
            onClick={() => window.location.assign("/api/auth/discord/login")}
            disabled={discord.data?.enabled === false}
            className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-[#5865F2] px-4 py-3.5 text-base max-[349px]:px-2 max-[349px]:text-[15px] font-semibold text-white shadow-lg shadow-[#5865F2]/30 transition-[background-color,transform] duration-150 hover:-translate-y-0.5 hover:bg-[#4752C4] disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="discord-login-button"
          >
            <DiscordIcon className="h-5 w-5" />{" "}{tr("Se connecter avec Discord")}</button>
          {discord.data?.enabled === false && (
            <p className="text-xs text-amber-300" data-testid="discord-disabled">{tr("La connexion Discord est en cours de configuration par l'équipe.")}</p>
          )}
          {dErr && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300" data-testid="discord-error">
              {D_ERR[dErr] ?? tr("Échec de la connexion Discord, réessayez.")}
            </p>
          )}
          <a
            href="https://discord.gg/xjhTqW3N7d"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block text-xs text-[color:var(--sc-accent-soft)] underline-offset-4 hover:underline"
            data-testid="discord-button"
          ><span className="sm:hidden">{tr("Pas encore membre ? Rejoindre le Discord")}</span><span className="max-sm:hidden">{tr("Pas encore membre ? Rejoindre le Discord SkyCommunity")}</span></a>
        </div>
        <div className="mt-3 w-full max-w-sm sm:mt-4">
          <InstallApp link />
        </div>

        <div className="mt-5 grid w-full grid-cols-1 gap-3 sm:mt-8 sm:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, text }, i) => (
            <motion.div
              key={tr(title)}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15 + i * 0.08, duration: 0.35 }}
              className="rounded-xl border border-white/8 bg-white/[0.03] p-4 backdrop-blur-sm"
            >
              <Icon className="mx-auto h-6 w-6 text-[color:var(--sc-accent)]" />
              <div className="mt-2 text-sm font-semibold">{tr(title)}</div>
              <p className="mt-1 text-balance text-xs text-muted-foreground">{tr(text)}</p>
            </motion.div>
          ))}
        </div>
      </motion.main>
      {/* bottom of the page: one strip, as wide as the three cards above; on a phone, two lines of two boxes */}
      <footer
        className="relative z-10 mt-3 grid w-full max-w-3xl grid-cols-[auto_1fr] overflow-hidden rounded-xl border border-white/8 bg-[color:var(--sc-sidebar)]/80 text-left backdrop-blur-sm sm:grid-cols-[auto_1fr_auto_auto]"
        data-testid="login-footer"
      >
        <div className="flex items-center gap-2.5 px-4 py-3">
          <img src={logo} alt="" className="h-8 w-8 rounded-full bg-white max-[349px]:hidden" />
          <div>
            <div className="text-[11px] text-muted-foreground">{tr("Communauté")}</div>
            <div className="text-sm font-semibold">SkyCommunity</div>
          </div>
        </div>
        <div className="order-3 border-t border-white/8 px-4 py-3 sm:order-none sm:border-l sm:border-t-0">
          <div className="text-[11px] text-muted-foreground">{tr("Simulateur")}</div>
          <div className="text-[13px] font-semibold min-[350px]:whitespace-nowrap sm:text-sm">Microsoft Flight Simulator</div>
        </div>
        <div className="order-4 border-l border-t border-white/8 px-4 py-3 sm:order-none sm:border-t-0">
          <div className="text-[11px] text-muted-foreground">{tr("Plateformes")}</div>
          <ul className="flex gap-4 text-sm font-semibold">
            {PLATFORMS.map(({ icon: Icon, name }) => (
              <li key={name} title={name} className="inline-flex items-center gap-1.5"><Icon className="h-3.5 w-3.5 text-[color:var(--sc-accent)] max-sm:my-0.5 max-sm:h-4 max-sm:w-4" /><span className="max-sm:sr-only">{name}</span></li>
            ))}
          </ul>
        </div>
        <Link to="/confidentialite" className="group border-l border-white/8 px-4 py-3 transition-colors hover:bg-white/[0.05]" data-testid="privacy-link">
          <div className="text-[11px] text-muted-foreground">{tr("Vos données")}</div>
          <div className="text-sm font-semibold text-[color:var(--sc-accent-soft)] underline-offset-4 group-hover:underline">{tr("Confidentialité")}</div>
        </Link>
      </footer>
    </div>
  );
}
