import { useState } from "react";
import { ArrowUpRight, Server, X } from "lucide-react";
import { tr } from "@/lib/i18n";
import { PARTNER } from "@/lib/siteConfig";

const KEY = "sc.partner.closed";

/** Thin strip for the partner who hosts the site and the bot, on the radar only. The whole strip is the link.
 * The cross hides it until the browser tab is closed: the map needs the room. */
export default function PartnerBar() {
  const [closed, setClosed] = useState(() => sessionStorage.getItem(KEY) === "1");
  if (closed) return null;
  return (
    <div className="flex shrink-0 items-stretch border-b border-[#2F6BFF]/35 bg-gradient-to-r from-[#07132B] via-[#0E2F5C] to-[#07132B] text-xs" data-testid="partner-bar">
      <a href={PARTNER.url} target="_blank" rel="noopener sponsored" className="group flex min-h-8 min-w-0 flex-1 items-center justify-center gap-2 px-3 text-slate-200 hover:text-white" data-testid="partner-link">
        <Server className="h-3.5 w-3.5 shrink-0 text-[#6EA8FF]" />
        <span className="hidden rounded border border-[#6EA8FF]/40 px-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#A9CBFF] sm:inline">{tr("Partenaire")}</span>
        <span className="truncate">{tr("SkyRadar est hébergé par")} <b className="text-white">{PARTNER.name}</b></span>
        <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-[#8FBCFF] group-hover:underline"><span className="max-sm:sr-only">{tr("Découvrir")}</span><ArrowUpRight className="h-3.5 w-3.5" /></span>
      </a>
      <button type="button" onClick={() => { sessionStorage.setItem(KEY, "1"); setClosed(true); }} className="flex w-10 shrink-0 items-center justify-center text-slate-400 hover:text-white" aria-label={tr("Fermer")} title={tr("Fermer")} data-testid="partner-close">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
